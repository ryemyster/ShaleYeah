#!/usr/bin/env node
/**
 * Makes one private corpus of federal regulations: the exact text of each section from the official yearly edition,
 * and the dates between which the eCFR shows that text. The memo can then cite it like any supplied document.
 *
 * The files are fetched live through the connector runtime. Which jurisdiction, territory and activity a section
 * applies to, and whether somebody has checked it, are the operator's statements. Nothing here decides them.
 */
import { pathToFileURL } from "node:url";
import { cfrFormat, createConnectorRuntime, httpsTransport, jsonFormat, readCfrSection } from "@shaleyeah/connectors";
import {
	exactRefSchema,
	openSourceImport,
	runSourceImport,
	type SourceImportOptions,
	sameRef,
	sourceImportFields,
	stopImport,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { type LegalCorpus, legalCorpusSchema } from "./legal-memo.js";

const id = exactRefSchema.shape.id;
const { jurisdictionIds, territoryIds, activityIds, sourceStatus } =
	legalCorpusSchema.shape.documents.element.shape.sections.element.shape;
const schema = z
	.object({
		...sourceImportFields,
		outputId: id,
		outputFile: z.string().min(1).max(4096),
		regulations: z
			.array(
				z
					.object({ textSource: id, versionsSource: id, jurisdictionIds, territoryIds, activityIds, sourceStatus })
					.strict(),
			)
			.min(1)
			.max(64),
	})
	.strict();
const day = z.iso.date();
/** The answer of the eCFR versions service, as far as it is used here. */
const versionsSchema = z.object({
	content_versions: z
		.array(z.object({ date: day, identifier: z.string(), title: z.string(), type: z.string(), removed: z.boolean() }))
		.max(10_000),
});

/** From when until when the eCFR shows the text that stood in an edition. An unknown start stays unknown. */
export function effectiveDates(answer: unknown, { title, section, edition }: ReturnType<typeof readCfrSection>) {
	const parsed = versionsSchema.safeParse(answer);
	if (!parsed.success) return stopImport("invalid_versions");
	const versions = parsed.data.content_versions
		.filter((version) => version.type === "section" && version.title === title && version.identifier === section)
		.sort((a, b) => a.date.localeCompare(b.date));
	if (!versions.length) return stopImport("versions_mismatch");
	const shown = versions.filter(({ date }) => date <= edition).at(-1);
	if (shown?.removed) return stopImport("versions_mismatch");
	return {
		effectiveFrom: shown?.date ?? null,
		effectiveUntilExclusive: versions.find(({ date }) => date > edition)?.date ?? null,
	};
}

/** Returns the entry for `sources` in the connector configuration of `LEGAL_CONFIG_FILE`. */
export async function importRegulations(file: string, options: SourceImportOptions = {}) {
	const { settings, connector, fetch, save } = await openSourceImport(file, {
		...options,
		producer: "legal-import",
		schema,
		output: ({ outputId, outputFile }) => ({ id: outputId, file: outputFile }),
		createRuntime: (configuration, hooks) =>
			createConnectorRuntime(configuration, {
				...hooks,
				transports: [httpsTransport],
				formats: [cfrFormat, jsonFormat],
			}),
	});
	const formatOf = (source: string) => connector.sources.find(({ evidence }) => evidence.id === source)?.format;
	for (const { textSource, versionsSource } of settings.regulations)
		if (formatOf(textSource) !== "cfr" || formatOf(versionsSource) !== "json") stopImport("configuration");

	const documents: LegalCorpus["documents"] = [];
	for (const { textSource, versionsSource, sourceStatus, ...appliesTo } of settings.regulations) {
		const { bytes, artifact } = await fetch(textSource);
		const regulation = readCfrSection(bytes);
		const versions = JSON.parse(Buffer.from((await fetch(versionsSource)).bytes).toString("utf8"));
		const { title, section, subject, edition, text, notes } = regulation;
		const scope = { ...appliesTo, ...effectiveDates(versions, regulation) };
		const sections = [{ sectionId: section, text, ...scope, sourceStatus }];
		// The publisher's notes are not law, but may say that the text is about to change. They cannot support a
		// requirement, whatever the operator states for the section itself.
		if (notes) sections.push({ sectionId: "publisher-notes", text: notes, ...scope, sourceStatus: "unverified" });
		const documentRef = { id: `cfr.${title}.${section}`, revision: edition };
		if (documents.some((document) => sameRef(document.documentRef, documentRef))) stopImport("duplicate_section");
		documents.push({
			documentRef,
			title: `${title} CFR ${section}: ${subject}`,
			sourceKind: "primary-law",
			sourceUri: artifact.evidence.uri,
			sections,
		});
	}
	const corpus = legalCorpusSchema.safeParse({ version: "0.1.0", documents });
	if (!corpus.success) return stopImport("invalid_corpus");
	return save({ text: `${JSON.stringify(corpus.data, null, "\t")}\n`, format: "json", units: [] });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await runSourceImport("LEGAL", importRegulations);
