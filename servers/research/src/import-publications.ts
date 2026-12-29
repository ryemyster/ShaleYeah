#!/usr/bin/env node
/**
 * Makes one private file of documents that the Federal Register published: the title, the abstract, the action and the
 * dates of each rule or notice, word for word, with its day of publication. A packet can then quote them like any
 * supplied document.
 *
 * The documents are fetched live through the connector runtime. Whether one matters for a question is for the research
 * owner to judge.
 */
import { pathToFileURL } from "node:url";
import { createConnectorRuntime, httpsTransport, jsonFormat } from "@shaleyeah/connectors";
import {
	exactRefSchema,
	openSourceImport,
	runSourceImport,
	type SourceImportOptions,
	sourceImportFields,
	stopImport,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { type ResearchCorpus, researchCorpusSchema } from "./research-packet.js";

const schema = z
	.object({ ...sourceImportFields, outputId: exactRefSchema.shape.id, outputFile: z.string().min(1).max(4096) })
	.strict();
const words = z.string().max(65_536).nullable();
/** What the Federal Register's service answers for one document, as far as it is used here. */
const publicationSchema = z.object({
	document_number: z.string().regex(/^[A-Za-z0-9-]{1,32}$/),
	publication_date: z.iso.date(),
	html_url: z.url({ protocol: /^https$/ }).max(2048),
	agency_names: z.array(z.string().min(1)).min(1),
	title: z.string().min(1).max(65_536),
	abstract: words,
	action: words,
	dates: words,
});
const PARTS = ["title", "abstract", "action", "dates"] as const;
const LONGEST_NAME = 128;

function asDocument(bytes: Uint8Array, retrievedAt: string): ResearchCorpus["documents"][number] {
	const answer = publicationSchema.safeParse(JSON.parse(Buffer.from(bytes).toString("utf8")));
	if (!answer.success) return stopImport("invalid_publication");
	const { document_number, publication_date, html_url, agency_names, ...text } = answer.data;
	const agencies = agency_names.join("; ");
	return {
		version: "0.1.0",
		id: `federal-register.${document_number}`,
		revision: publication_date,
		publisher: agencies.length <= LONGEST_NAME ? agencies : "Federal Register",
		sourceClass: "public-reference",
		sourceUri: html_url,
		// The service gives the day only.
		publishedAt: `${publication_date}T00:00:00Z`,
		dataAsOf: null,
		retrievedAt,
		// A part that a document does not have is left out, and never written as an empty one.
		sections: PARTS.flatMap((id) => (text[id] ? [{ id, text: text[id] }] : [])),
	};
}

/** Returns the entry for `sources` in the connector configuration of `RESEARCH_CONFIG_FILE`. */
export async function importPublications(file: string, options: SourceImportOptions = {}) {
	const { connector, fetch, save } = await openSourceImport(file, {
		...options,
		producer: "research-import",
		schema,
		output: ({ outputId, outputFile }) => ({ id: outputId, file: outputFile }),
		createRuntime: (configuration, hooks) =>
			createConnectorRuntime(configuration, { ...hooks, transports: [httpsTransport], formats: [jsonFormat] }),
	});
	const documents: ResearchCorpus["documents"] = [];
	for (const { evidence } of connector.sources) {
		const { bytes, artifact } = await fetch(evidence.id);
		documents.push(asDocument(bytes, artifact.retrievedAt));
	}
	if (new Set(documents.map(({ id }) => id)).size !== documents.length) stopImport("duplicate_publication");
	const corpus = researchCorpusSchema.safeParse({ version: "0.1.0", documents });
	if (!corpus.success) return stopImport("invalid_corpus");
	return save({ text: `${JSON.stringify(corpus.data, null, "\t")}\n`, format: "json", units: [] });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("RESEARCH", importPublications);
