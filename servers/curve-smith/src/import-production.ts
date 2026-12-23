#!/usr/bin/env node
/**
 * Makes one private production history from files that a regulator or an operator publishes.
 *
 * The files are fetched live through the connector runtime. The history holds only the chosen wells,
 * and names every file by hash. A task then uses it as its history source, like any other export.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
	createConnectorRuntime,
	httpsTransport,
	oauth2ClientCredentials,
	operatorFileTransport,
	s3Transport,
	staticKeyAuth,
} from "@shaleyeah/connectors";
import { delimitedFormat, readTableRows } from "@shaleyeah/connectors/geology";
import { sftpTransport } from "@shaleyeah/connectors/sftp";
import { validateConnectorConfiguration } from "@shaleyeah/contracts";
import {
	type CredentialResolver,
	connectorCredentialResolver,
	credentialResolverFromConfig,
	localBindingFields,
	openLocalRecords,
	readPrivateJson,
	reviewJson,
	sourceAccessEvents,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { periodHistorySchema } from "./period-history.js";
import { deny, ProductionForecastError } from "./production-error.js";
import { collectProduction, parseLayout } from "./production-table.js";

const { formation, product, timeBasis, wells } = periodHistorySchema.shape;
const { wellRef, evidenceKind } = wells.element.shape;
const { qualification, directory, auditFile, correlation, connectorConfiguration, localOperator, sensitiveFiles } =
	localBindingFields;
const schema = z
	.object({
		...{ qualification, directory, auditFile, correlation, connectorConfiguration, localOperator, sensitiveFiles },
		...{ formation, product, timeBasis, evidenceKind },
		version: z.literal("0.1.0"),
		historyId: wellRef.shape.id,
		historyFile: z.string().min(1).max(4096),
		layout: z.unknown(),
		wells: z
			.array(z.object({ wellRef, key: z.record(z.string(), z.string().min(1).max(128)) }).strict())
			.min(1)
			.max(64),
	})
	.strict();

async function readSettings(file: string) {
	const settings = schema.parse(await readPrivateJson(file, 1_048_576));
	return { ...settings, connector: validateConnectorConfiguration(settings.connectorConfiguration) };
}
type Settings = Awaited<ReturnType<typeof readSettings>>;

/** Everything but the grant, which may be withdrawn while the files are read. */
function fixedSettings({
	connectorConfiguration: _raw,
	connector: { grant: _grant, ...connector },
	...rest
}: Settings) {
	return reviewJson({ ...rest, connector });
}

/** The history can state one classification only, so its files must agree on it. */
function commonTerms(sources: Settings["connector"]["sources"]) {
	const terms = sources.map(({ evidence }) => reviewJson([evidence.accessClassification, evidence.usagePolicy]));
	if (new Set(terms).size !== 1) deny("configuration");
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
		return deny(error.code === "EEXIST" ? "history_exists" : "storage_policy");
	});
	try {
		await handle.writeFile(text);
		await handle.sync();
	} finally {
		await handle.close();
	}
}

/** Returns the entry for `sources` in the connector configuration of `CURVE_SMITH_CONFIG_FILE`. */
export async function importProduction(
	file: string,
	options: { clock?: () => Date; credentials?: CredentialResolver } = {},
) {
	const settings = await readSettings(file);
	const { connector } = settings;
	const layout = parseLayout(settings.layout);
	const volume = layout.volumes[settings.product];
	const files = [file, settings.directory, settings.auditFile, settings.historyFile, ...settings.sensitiveFiles];
	if (!files.every(path.isAbsolute) || path.dirname(settings.auditFile) !== settings.directory) deny("configuration");
	if (process.getuid?.() !== settings.localOperator.uid) deny("access_denied");
	const declared = { field: volume.column, unit: volume.unit, origin: "operator-declared" };
	if (!connector.sources.every(({ units }) => units.some((unit) => reviewJson(unit) === reviewJson(declared))))
		deny("unit_mismatch");
	const terms = commonTerms(connector.sources);
	const table = collectProduction(layout, settings.product, settings.wells);

	const { emitter, contentGuard } = await openLocalRecords({
		directory: settings.directory,
		auditFile: settings.auditFile,
		producer: { id: "curve-smith-import", version: "0.1.0" },
		context: {
			...settings.correlation,
			scope: connector.scope,
			taskRevision: connector.taskRevision,
			qualification: settings.qualification,
		},
		sensitiveFiles: async () => settings.sensitiveFiles,
		clock: options.clock,
	});
	const fixed = fixedSettings(settings);
	const runtime = createConnectorRuntime(connector, {
		transports: [operatorFileTransport, httpsTransport, s3Transport, sftpTransport],
		authProviders: [staticKeyAuth, oauth2ClientCredentials],
		formats: [delimitedFormat],
		resolveCredential: options.credentials && connectorCredentialResolver(options.credentials),
		currentGrant: async () => {
			const current = await readSettings(file);
			return fixedSettings(current) === fixed ? current.connector.grant : deny("configuration_changed");
		},
		audit: sourceAccessEvents(emitter, connector.sources),
		clock: options.clock,
	});
	const { customerId, employeeId } = connector.scope;
	const scopes = [...connector.manifest.requiredScopes, ...connector.grant.requiredScopes];
	const principal = { subjectId: settings.localOperator.subjectId, customerId, employeeId, scopes };
	const derivedFrom = [];
	for (const { evidence } of connector.sources) {
		const { bytes, artifact } = await runtime.fetch(runtime.request(evidence.id), principal);
		readTableRows(bytes, table.take);
		const { id, revision, uri, asOf, hash } = artifact.evidence;
		const source = { id, revision, uri, asOf };
		derivedFrom.push({ source, sha256: hash.value, layout: { id: layout.id, revision: layout.revision } });
	}

	const history = periodHistorySchema.parse({
		version: "0.2.0",
		observationKind: "period-volume",
		formation: settings.formation,
		product: settings.product,
		rateUnit: `${volume.unit}/day`,
		volumeUnit: volume.unit,
		timeBasis: settings.timeBasis,
		timeConvention: "calendar-elapsed",
		sourceGrain: "well",
		derivedFrom,
		wells: table.finish().map((well) => ({ ...well, evidenceKind: settings.evidenceKind })),
	});
	const text = `${JSON.stringify(history, null, "\t")}\n`;
	if (!(await contentGuard(text))) deny("unsafe_content");
	await writeOnce(settings.historyFile, text);
	const hash = createHash("sha256").update(text).digest("hex");
	const newest = derivedFrom.map(({ source }) => source.asOf).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
	const { accessClassification, usagePolicy } = connector.sources[0].evidence;
	return {
		...terms,
		sourceKind: "operator-file",
		format: "json",
		locator: path.basename(settings.historyFile),
		units: [{ field: "wells.periods.volume", unit: volume.unit, origin: "operator-declared" }],
		evidence: {
			id: settings.historyId,
			uri: `urn:sha256:${hash}`,
			hash: { algorithm: "sha256", value: hash },
			revision: hash,
			asOf: newest,
			accessClassification,
			usagePolicy,
		},
	};
}

async function main(): Promise<void> {
	try {
		const { CURVE_SMITH_IMPORT_FILE: file, CURVE_SMITH_CREDENTIAL_CONFIG_FILE: credentialFile } = process.env;
		const credentials = credentialFile ? await credentialResolverFromConfig(credentialFile) : undefined;
		console.log(JSON.stringify(await importProduction(file ?? deny("configuration"), { credentials }), null, 2));
	} catch (error) {
		const code = (error as { code?: unknown }).code;
		const known = error instanceof ProductionForecastError || typeof code === "string";
		console.error(`Production import stopped: ${known ? code : "configuration"}`);
		process.exitCode = 1;
	}
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
