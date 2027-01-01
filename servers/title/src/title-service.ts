import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	describePublicRecords,
	draftedWork,
	exactRefSchema,
	locateQuote,
	quoteFields,
	reviewJson,
	sameRef,
	type TaskSourceOptions,
	TaskSourceService,
	workIdentity,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { buildTitlePacket, parseTitleInputs, reconcileTitle, titleDraftSchema } from "./title-packet.js";

/** The revision may be left out where only one was supplied. The packet holds the exact one all the same. */
export const instrumentSchema = exactRefSchema.partial({ revision: true });
const selectionSchema = z.object({ instrumentRef: instrumentSchema, sectionId: z.string().min(1).max(256) }).strict();
const quotationSchema = selectionSchema.extend(quoteFields);
type Quotation = z.infer<typeof quotationSchema>;

/** The settings that name the examination, the policy and the instruments. */
export const references = ["examinationSourceRef", "policySourceRef", "corpusSourceRef"] as const;
/** The examination, the policy and the instruments, and up to 13 tables of public records. */
const MAX_SOURCES = 16;
export class TitleServiceError extends Error {
	/** `help` says in words how to correct the call. It holds names, and never a path or the text of a source. */
	constructor(
		public readonly code: string,
		help?: string,
	) {
		super(help ?? `Title source work blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new TitleServiceError(code);
}
const MOST_LISTED = 24;
/** Which sections exist, for a caller who named another one. After a code alone, a model said that the document was not supplied. */
const existing = (documents: Packet["corpus"]["documents"]) =>
	documents
		.slice(0, MOST_LISTED)
		.map(({ instrumentRef: { id, revision }, sections }) => {
			const isOnly = documents.filter(({ instrumentRef }) => instrumentRef.id === id).length === 1;
			return `${isOnly ? id : `${id} ${revision}`} (${sections.map(({ sectionId }) => sectionId).join(", ")})`;
		})
		.join("; ");

type Packet = Awaited<ReturnType<TitlePacketService["load"]>>;

/** Current source bytes and read/export rights precede every useful Title result. */
export class TitlePacketService extends TaskSourceService<(typeof references)[number]> {
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			formats: ["json", "csv"],
			scopes: ["title:read", "source:read"],
			refuse: (code, help) => new TitleServiceError(code, help),
		});
	}
	private async load(reference: unknown, who: SourcePrincipal, operation: "read" | "export", signal?: AbortSignal) {
		const packet = await this.sources.load(reference, who, operation, signal);
		const content = (name: (typeof references)[number]) => this.sources.json(this.sources.named(packet, name));
		const inputs = parseTitleInputs(
			content("examinationSourceRef"),
			content("corpusSourceRef"),
			content("policySourceRef"),
		);
		const { config, snapshots } = packet;
		const publicRecords = snapshots.filter(
			({ source }) => !references.some((name) => sameRef(source.artifact, config[name])),
		);
		if (publicRecords.some(({ source }) => source.format !== "csv")) deny("source_binding_mismatch");
		return { ...packet, ...inputs, publicRecords };
	}
	private instrument({ corpus: { documents } }: Packet, input: unknown, where = "") {
		const { instrumentRef, sectionId } = selectionSchema.parse(input);
		const { id, revision } = instrumentRef;
		const named = documents.filter(
			({ instrumentRef: ref }) => ref.id === id && (revision === undefined || ref.revision === revision),
		);
		const section = named.length === 1 ? named[0].sections.find((item) => item.sectionId === sectionId) : undefined;
		if (!section)
			throw new TitleServiceError(
				"wrong_instrument_name",
				`${where}no section "${sectionId}" of "${[id, revision].filter(Boolean).join(" ")}" can be found. No document is missing: these instruments and sections exist: ${existing(documents)}`,
			);
		return { document: named[0], section };
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				examination: packet.examination,
				policy: packet.policy,
				instruments: packet.corpus.documents.map((d) => ({
					instrumentRef: d.instrumentRef,
					tractRef: d.tractRef,
					jurisdictionId: d.jurisdictionId,
					recordingId: d.recordingId,
					effectiveDate: d.effectiveDate,
					recordedDate: d.recordedDate,
					declaredSequence: d.sequence,
					sourceStatus: d.sourceStatus,
					sections: d.sections.map(({ sectionId, text }) => ({ sectionId, text })),
				})),
				publicRecords: packet.publicRecords.map(describePublicRecords),
			},
			signal,
		);
	}
	/** The shares, the chain and the terms, with the parts of the instruments that they follow from. */
	async examine(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const title = reconcileTitle(packet.examination, packet.corpus, packet.policy);
		// Only instruments that count. One of another tract, for example, burdens nothing here.
		const counted = packet.corpus.documents.filter((doc) =>
			title.chain.some(({ instrumentRef }) => sameRef(instrumentRef, doc.instrumentRef)),
		);
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				title,
				examination: packet.examination,
				transfers: counted.flatMap(({ transfers, instrumentRef }) =>
					transfers.map((value) => ({ ...value, instrumentRef })),
				),
				burdens: counted.flatMap(({ burdens, instrumentRef }) => burdens.map((value) => ({ ...value, instrumentRef }))),
				/** Published tables of this task. No share comes from them. */
				publicRecords: packet.publicRecords.map(describePublicRecords),
			},
			signal,
		);
	}
	async readInstrument(
		reference: unknown,
		selection: unknown,
		who: SourcePrincipal,
		offset = 0,
		maxChars = 16000,
		signal?: AbortSignal,
	) {
		this.sources.checkPage(offset, maxChars);
		const selected = selectionSchema.parse(selection),
			packet = await this.load(reference, who, "read", signal);
		const { document, section } = this.instrument(packet, selected);
		return this.sources.deliver(
			packet,
			{
				taskRef: { id: packet.config.task.id, revision: packet.config.task.revision },
				// One section comes from one source. The others would only fill the context of the employee.
				sourceArtifact: this.sources.named(packet, "corpusSourceRef").source,
				instrumentRef: document.instrumentRef,
				tractRef: document.tractRef,
				jurisdictionId: document.jurisdictionId,
				recordingId: document.recordingId,
				sectionId: section.sectionId,
				sourceStatus: document.sourceStatus,
				...this.sources.page(section.text, offset, maxChars),
			},
			signal,
		);
	}
	/** `where` names the quote that is meant, for a caller with several. */
	private locate(packet: Packet, selected: Quotation, where = "") {
		const { instrumentRef, sectionId } = selected;
		const { document, section } = this.instrument(packet, { instrumentRef, sectionId }, where);
		// Without the words themselves: a refusal does not pass the content guard.
		const help: Record<string, string> = {
			quote_unavailable: `the words in \`quote\` do not stand like this in section ${sectionId} of ${instrumentRef.id}. read_title_inputs has its words`,
		};
		const refuse = (code: string) =>
			new TitleServiceError(code, `${where}${help[code] ?? `Title source work blocked: ${code}`}`);
		return { instrumentRef: document.instrumentRef, sectionId, ...locateQuote(section.text, selected, refuse) };
	}
	async cite(reference: unknown, selection: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = quotationSchema.parse(selection);
		const packet = await this.load(reference, who, "read", signal);
		const citation = this.locate(packet, selected);
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), citation }, signal);
	}
	/** Draft from a complete proposal, such as the one that a reviewer sees. */
	async draft(reference: unknown, proposal: unknown, revision: string, who: SourcePrincipal, signal?: AbortSignal) {
		return this.drafted(await this.load(reference, who, "export", signal), proposal, revision, signal);
	}
	/** Draft from what the employee wrote. */
	async compose(reference: unknown, written: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const { title, observations } = titleDraftSchema.parse(written);
		const workRevision = exactRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal);
		const { questions } = packet.examination;
		observations.forEach(({ questionId }, index) => {
			if (!questions.some(({ id }) => id === questionId))
				throw new TitleServiceError(
					"wrong_question_name",
					`observation ${index + 1}: there is no question "${questionId}". These are the questions: ${questions.map(({ id }) => id).join(", ")}`,
				);
		});
		const proposal = {
			version: "0.1.0",
			title: title ?? `Title packet for ${packet.examination.tractRef.id}`,
			observations: observations.map((item, index) => ({
				observationRef: { id: `observation.${index + 1}`, revision: workRevision },
				questionId: item.questionId,
				kind: item.kind,
				statement: item.statement,
				citations: item.citations.map((citation, quote) =>
					this.locate(packet, citation, `observation ${index + 1}, citation ${quote + 1}: `),
				),
			})),
		};
		return this.drafted(packet, proposal, workRevision, signal);
	}
	private drafted(packet: Packet, proposal: unknown, revision: string, signal?: AbortSignal) {
		const title = buildTitlePacket(packet.examination, packet.corpus, packet.policy, proposal);
		// The facts come from the three documents alone. A public record is shown beside them, and proves none.
		const evidenceIds = packet.snapshots
			.filter((s) => !packet.publicRecords.includes(s))
			.map((s) => s.source.evidence.id);
		const assumptionId = `assumption.title.${workIdentity(packet.config.task)}`;
		const finding = (key: unknown, value: string, unit: string, reason: string) => ({
			id: `finding.title.${createHash("sha256").update(reviewJson(key)).digest("hex")}`,
			basis: "assumed",
			value,
			unit,
			evidenceIds,
			assumptionIds: [assumptionId],
			reason,
		});
		const work = draftedWork({
			subject: "title",
			task: packet.config.task,
			revision,
			evidence: packet.snapshots.map((s) => s.source.evidence),
			findings: [
				...title.holdings.map((row) =>
					finding(
						["holding", row.interestKind, row.bandId, row.partyId],
						row.share,
						"supplied-whole-interest-fraction",
						"Exact arithmetic under supplied opening/transfer claims; not verified legal ownership",
					),
				),
				...title.netRevenue.map((row) =>
					finding(
						["nri", row.bandId, row.partyId],
						row.netRevenueInterest,
						"supplied-whole-interest-fraction",
						"Exact arithmetic under supplied WI/whole burden bases; no regional default",
					),
				),
				...title.observations.map((row) =>
					finding(
						["observation", row.observationRef],
						row.statement,
						"proposed-title-observation",
						`${row.kind}: unreviewed proposed analysis with exact instrument citations`,
					),
				),
			],
			assumptions: [
				{
					id: assumptionId,
					statement:
						"Normalized instruments, opening holdings, order, scope and burden bases are operator-attested. Arithmetic and byte citations do not verify legal validity, complete record coverage or marketable title.",
					evidenceIds,
				},
			],
			uncertainty:
				"A private supplied-instrument ownership/exception packet. No title clearance, legal opinion, curative execution, filing, transfer, lease acceptance or capital authority.",
			blockers: title.exceptions.map((exception) => ({
				code: /conflict|duplicate|overallocated|over_conveyance|over_burdened/.test(exception.code)
					? "conflicting_evidence"
					: "missing_input",
				message: `Title input or proposed coverage requires fresh review: ${exception.code}`,
				references: [],
			})),
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, title }, signal);
	}
}
