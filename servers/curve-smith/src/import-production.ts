#!/usr/bin/env node
/**
 * Makes one private production history from files that a regulator or an operator publishes.
 *
 * The files are fetched live through the connector runtime. The history holds only the chosen wells,
 * and names every file by hash. A task then uses it as its history source, like any other export.
 */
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
import {
	openSourceImport,
	reviewJson,
	runSourceImport,
	type SourceImportOptions,
	sourceImportFields,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { periodHistorySchema } from "./period-history.js";
import { deny } from "./production-error.js";
import { collectProduction, parseLayout } from "./production-table.js";

const { formation, product, timeBasis, wells } = periodHistorySchema.shape;
const { wellRef, evidenceKind } = wells.element.shape;
const schema = z
	.object({
		...sourceImportFields,
		...{ formation, product, timeBasis, evidenceKind },
		historyId: wellRef.shape.id,
		historyFile: z.string().min(1).max(4096),
		layout: z.unknown(),
		wells: z
			.array(z.object({ wellRef, key: z.record(z.string(), z.string().min(1).max(128)) }).strict())
			.min(1)
			.max(64),
	})
	.strict();

/** Returns the entry for `sources` in the connector configuration of `CURVE_SMITH_CONFIG_FILE`. */
export async function importProduction(file: string, options: SourceImportOptions = {}) {
	const { settings, connector, fetch, save } = await openSourceImport(file, {
		...options,
		producer: "curve-smith-import",
		schema,
		output: ({ historyId, historyFile }) => ({ id: historyId, file: historyFile }),
		createRuntime: (configuration, hooks) =>
			createConnectorRuntime(configuration, {
				...hooks,
				transports: [operatorFileTransport, httpsTransport, s3Transport, sftpTransport],
				authProviders: [staticKeyAuth, oauth2ClientCredentials],
				formats: [delimitedFormat],
			}),
	});
	const layout = parseLayout(settings.layout);
	const volume = layout.volumes[settings.product];
	const declared = { field: volume.column, unit: volume.unit, origin: "operator-declared" };
	if (!connector.sources.every(({ units }) => units.some((unit) => reviewJson(unit) === reviewJson(declared))))
		deny("unit_mismatch");
	const table = collectProduction(layout, settings.product, settings.wells);
	const derivedFrom = [];
	for (const { evidence } of connector.sources) {
		const { bytes, artifact } = await fetch(evidence.id);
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
	return save({
		text: `${JSON.stringify(history, null, "\t")}\n`,
		format: "json",
		units: [{ field: "wells.periods.volume", unit: volume.unit, origin: "operator-declared" }],
	});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("CURVE_SMITH", importProduction);
