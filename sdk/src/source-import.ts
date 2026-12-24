/**
 * The parts that every import command repeats: read published files live through the connector
 * runtime, and keep what a role needs from them as one private file. A task then uses that file as a
 * source, like any other export. The role says what it reads and what it keeps.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { validateConnectorConfiguration } from "@shaleyeah/contracts";
import { z } from "zod";
import { type CredentialResolver, connectorCredentialResolver, credentialResolverFromConfig } from "./credentials.js";
import { reviewJson } from "./employee-review.js";
import { sourceAccessEvents } from "./events.js";
import { localBindingFields, openLocalRecords } from "./local-binding.js";
import { readPrivateJson } from "./private-json.js";

const { qualification, directory, auditFile, correlation, connectorConfiguration, localOperator, sensitiveFiles } =
	localBindingFields;
/** What the private configuration of every import holds. A role adds what it selects. */
export const sourceImportFields = {
	version: z.literal("0.1.0"),
	...{ qualification, directory, auditFile, correlation, connectorConfiguration, localOperator, sensitiveFiles },
};
type ImportSettings = z.infer<z.ZodObject<typeof sourceImportFields>>;
type Connector = ReturnType<typeof validateConnectorConfiguration>;
type Unit = Connector["sources"][number]["units"][number];

/** A safe refusal: only the code leaves, never a path, a credential or a source value. */
export class SourceImportError extends Error {
	constructor(public readonly code: string) {
		super(`Source import stopped: ${code}`);
	}
}
function stop(code: string): never {
	throw new SourceImportError(code);
}

interface RuntimeHooks {
	currentGrant: () => Promise<Connector["grant"]>;
	audit: ReturnType<typeof sourceAccessEvents>;
	resolveCredential?: ReturnType<typeof connectorCredentialResolver>;
	clock?: () => Date;
}
interface Principal {
	subjectId: string;
	customerId: string;
	employeeId: string;
	scopes: string[];
}
/** The connector runtime, which the server installs together with its plug-ins. */
interface ImportRuntime<Request, Fetched> {
	request: (sourceId: string) => Request;
	fetch: (request: Request, who: Principal) => Promise<Fetched>;
}
export interface SourceImportOptions {
	clock?: () => Date;
	credentials?: CredentialResolver;
}
interface ImportRole<S extends ImportSettings, Request, Fetched> extends SourceImportOptions {
	producer: string;
	schema: z.ZodType<S>;
	/** Where the kept file goes, and its evidence ID. */
	output: (settings: S) => { id: string; file: string };
	createRuntime: (connector: Connector, hooks: RuntimeHooks) => ImportRuntime<Request, Fetched>;
}

async function readSettings<S extends ImportSettings>(file: string, schema: z.ZodType<S>) {
	const settings = schema.parse(await readPrivateJson(file, 1_048_576));
	return { settings, connector: validateConnectorConfiguration(settings.connectorConfiguration) };
}

/** Everything but the grant, which may be withdrawn while the files are read. */
function fixedPart({ settings, connector }: { settings: ImportSettings; connector: Connector }): string {
	const { grant: _grant, ...binding } = connector;
	return reviewJson({ ...settings, connectorConfiguration: null, binding });
}

/** The kept file can state one classification only, so its sources must agree on it. */
function commonTerms(sources: Connector["sources"]) {
	const terms = sources.map(({ evidence }) => reviewJson([evidence.accessClassification, evidence.usagePolicy]));
	if (new Set(terms).size !== 1) stop("configuration");
	const notes = (name: "accessNotes" | "licenseNotes" | "jurisdiction") =>
		[...new Set(sources.map((source) => source[name]))].join("; ");
	return {
		jurisdiction: notes("jurisdiction"),
		accessNotes: notes("accessNotes"),
		licenseNotes: notes("licenseNotes"),
	};
}

async function writeOnce(file: string, text: string): Promise<void> {
	const handle = await fs.open(file, "wx", 0o600).catch((error: NodeJS.ErrnoException) => {
		return stop(error.code === "EEXIST" ? "output_exists" : "storage_policy");
	});
	try {
		await handle.writeFile(text);
		await handle.sync();
	} finally {
		await handle.close();
	}
}

/** Checks the private configuration, and returns the two steps of an import: `fetch` and `save`. */
export async function openSourceImport<S extends ImportSettings, Request, Fetched>(
	file: string,
	role: ImportRole<S, Request, Fetched>,
) {
	const initial = await readSettings(file, role.schema);
	const { settings, connector } = initial;
	const output = role.output(settings);
	const files = [file, settings.directory, settings.auditFile, output.file, ...settings.sensitiveFiles];
	if (!files.every(path.isAbsolute) || path.dirname(settings.auditFile) !== settings.directory) stop("configuration");
	if (process.getuid?.() !== settings.localOperator.uid) stop("access_denied");
	const terms = commonTerms(connector.sources);
	const { emitter, contentGuard } = await openLocalRecords({
		directory: settings.directory,
		auditFile: settings.auditFile,
		producer: { id: role.producer, version: "0.1.0" },
		context: {
			...settings.correlation,
			scope: connector.scope,
			taskRevision: connector.taskRevision,
			qualification: settings.qualification,
		},
		sensitiveFiles: async () => settings.sensitiveFiles,
		clock: role.clock,
	});
	const fixed = fixedPart(initial);
	const runtime = role.createRuntime(connector, {
		resolveCredential: role.credentials && connectorCredentialResolver(role.credentials),
		currentGrant: async () => {
			const current = await readSettings(file, role.schema);
			return fixedPart(current) === fixed ? current.connector.grant : stop("configuration_changed");
		},
		audit: sourceAccessEvents(emitter, connector.sources),
		clock: role.clock,
	});
	const { customerId, employeeId } = connector.scope;
	const scopes = [...connector.manifest.requiredScopes, ...connector.grant.requiredScopes];
	const who = { subjectId: settings.localOperator.subjectId, customerId, employeeId, scopes };
	return {
		settings,
		connector,
		fetch: (sourceId: string) => runtime.fetch(runtime.request(sourceId), who),
		/** Writes the file once, and returns its entry for `sources` in the server's own configuration. */
		async save(kept: { text: string; format: "csv" | "json"; units: Unit[] }) {
			if (!(await contentGuard(kept.text))) stop("unsafe_content");
			await writeOnce(output.file, kept.text);
			const hash = createHash("sha256").update(kept.text).digest("hex");
			const dates = connector.sources.map(({ evidence }) => evidence.asOf);
			const { accessClassification, usagePolicy } = connector.sources[0].evidence;
			return {
				...terms,
				sourceKind: "operator-file" as const,
				format: kept.format,
				locator: path.basename(output.file),
				units: kept.units,
				evidence: {
					id: output.id,
					uri: `urn:sha256:${hash}`,
					hash: { algorithm: "sha256" as const, value: hash },
					revision: hash,
					asOf: dates.sort((a, b) => Date.parse(b) - Date.parse(a))[0],
					accessClassification,
					usagePolicy,
				},
			};
		},
	};
}

/** The command line of an import: prints the entry, or only the code of what stopped it. */
export async function runSourceImport(
	settingsPrefix: string,
	run: (file: string, options: SourceImportOptions) => Promise<unknown>,
): Promise<void> {
	try {
		const file = process.env[`${settingsPrefix}_IMPORT_FILE`] ?? stop("configuration");
		const credentialFile = process.env[`${settingsPrefix}_CREDENTIAL_CONFIG_FILE`];
		const credentials = credentialFile ? await credentialResolverFromConfig(credentialFile) : undefined;
		console.log(JSON.stringify(await run(file, { credentials }), null, 2));
	} catch (error) {
		const code = (error as { code?: unknown }).code;
		console.error(`Import stopped: ${typeof code === "string" ? code : "configuration"}`);
		process.exitCode = 1;
	}
}
