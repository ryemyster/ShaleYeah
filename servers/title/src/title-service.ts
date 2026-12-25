import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import { validateContract } from "@shaleyeah/contracts";
import {
	locateQuote,
	quoteFields,
	reviewJson,
	sameRef,
	type TaskPacket,
	type TaskSourceOptions,
	TaskSourceService,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { describePublicRecords } from "./public-records.js";
import {
	buildTitlePacket,
	parseTitleInputs,
	reconcileTitle,
	titleDraftSchema,
	titleRefSchema,
} from "./title-packet.js";

const selectionSchema = z.object({ instrumentRef: titleRefSchema, sectionId: titleRefSchema.shape.id }).strict();
const quotationSchema = selectionSchema.extend(quoteFields);
type Quotation = z.infer<typeof quotationSchema>;
export type TitleServiceOptions = TaskSourceOptions;
/** The settings that name the examination, the policy and the instruments. */
export const references = ["examinationSourceRef", "policySourceRef", "corpusSourceRef"] as const;
/** Stands next to the chain, because a list without gaps looks like a complete chain of title. */
const CHAIN_MEANING =
	"Whether the chain of title is complete is not known. These are the instruments that the operator supplied, in the operator's order. Nobody searched the public records for others.";
type Packet = TaskPacket<(typeof references)[number]>;
/** The examination, the policy and the instruments, and up to 13 tables of public records. */
const MAX_SOURCES = 16;
export class TitleServiceError extends Error {
	constructor(
		public readonly code: string,
		/** Which part is meant. Only numbers that the caller gave, never a value or a path. */
		where = "",
	) {
		super(`Title source work blocked: ${code}${where && ` (${where})`}`);
	}
}
function deny(code: string): never {
	throw new TitleServiceError(code);
}

/** Current source bytes and read/export rights precede every useful Title result. */
export class TitlePacketService extends TaskSourceService<(typeof references)[number]> {
	constructor(options: TitleServiceOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			formats: ["json", "csv"],
			scopes: ["title:read", "source:read"],
			refuse: (code) => new TitleServiceError(code),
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
	private publicPacket(packet: Packet) {
		return {
			...this.sources.provenance(packet),
			sourceArtifact: this.sources.named(packet, "corpusSourceRef").source,
		};
	}
	private instrument(
		packet: Awaited<ReturnType<TitlePacketService["load"]>>,
		input: unknown,
		refuse = (code: string) => new TitleServiceError(code),
	) {
		const ref = selectionSchema.parse(input);
		const documents = packet.corpus.documents.filter((d) => sameRef(d.instrumentRef, ref.instrumentRef));
		const section =
			documents.length === 1 ? documents[0].sections.find((s) => s.sectionId === ref.sectionId) : undefined;
		if (!section) throw refuse("instrument_unavailable");
		return { document: documents[0], section };
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.sources.deliver(
			packet,
			{
				...this.publicPacket(packet),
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
					sections: d.sections.map((s) => ({ sectionId: s.sectionId, byteLength: Buffer.byteLength(s.text, "utf8") })),
				})),
				publicRecords: packet.publicRecords.map(describePublicRecords),
				reviewStatus: "unreviewed" as const,
				titleClearance: false as const,
			},
			signal,
		);
	}
	async calculate(reference: unknown, view: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = z.enum(["ownership", "chain", "burdens", "lease"]).parse(view);
		const packet = await this.load(reference, who, "read", signal);
		const title = reconcileTitle(packet.examination, packet.corpus, packet.policy);
		const common = {
			version: title.version,
			examinationRef: title.examinationRef,
			tractRef: title.tractRef,
			jurisdictionId: title.jurisdictionId,
			asOfDate: title.asOfDate,
			// The results use identities. People need the name and the depth that belong to them.
			parties: packet.examination.parties,
			depthBands: packet.examination.depthBands,
			basis: title.basis,
			status: title.status,
			reviewStatus: title.reviewStatus,
			titleClearance: title.titleClearance,
			professionalAcceptance: title.professionalAcceptance,
			coverage: title.coverage,
			exceptions: title.exceptions,
			/** Published tables of this task. They are read with the inputs, and no share comes from them. */
			publicRecordRefs: packet.publicRecords.map(({ source: { artifact } }) => ({
				id: artifact.id,
				revision: artifact.revision,
			})),
		};
		const fields =
			selected === "ownership"
				? { holdings: title.holdings, netRevenue: title.netRevenue }
				: selected === "chain"
					? { chainIsComplete: "unknown", chainMeaning: CHAIN_MEANING, chain: title.chain }
					: selected === "burdens"
						? {
								netRevenue: title.netRevenue,
								burdens: packet.corpus.documents
									.filter((doc) => title.chain.some((row) => sameRef(row.instrumentRef, doc.instrumentRef)))
									.flatMap((doc) => doc.burdens.map((value) => ({ ...value, instrumentRef: doc.instrumentRef }))),
							}
						: { leaseTerms: title.leaseTerms };
		return this.sources.deliver(
			packet,
			{ ...this.publicPacket(packet), view: selected, title: { ...common, ...fields } },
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
	private locate(packet: Awaited<ReturnType<TitlePacketService["load"]>>, selected: Quotation, where = "") {
		const { instrumentRef, sectionId } = selected;
		const refuse = (code: string) => new TitleServiceError(code, where);
		const { section } = this.instrument(packet, { instrumentRef, sectionId }, refuse);
		return { instrumentRef, sectionId, ...locateQuote(section.text, selected, refuse) };
	}
	async cite(reference: unknown, selection: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = quotationSchema.parse(selection);
		const packet = await this.load(reference, who, "read", signal);
		const citation = this.locate(packet, selected);
		return this.sources.deliver(packet, { ...this.publicPacket(packet), citation }, signal);
	}
	/** Draft from what the employee wrote. */
	async compose(reference: unknown, written: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const { title, observations } = titleDraftSchema.parse(written);
		const workRevision = titleRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal);
		const proposal = {
			version: "0.1.0",
			title,
			observations: observations.map((item, index) => ({
				observationRef: { id: `observation.${index + 1}`, revision: workRevision },
				questionId: item.questionId,
				kind: item.kind,
				statement: item.statement,
				citations: item.citations.map((citation, quote) =>
					this.locate(packet, citation, `observation ${index + 1}, citation ${quote + 1}`),
				),
			})),
		};
		return this.drafted(packet, proposal, workRevision, signal);
	}
	/** Draft from a complete proposal, such as the one that a reviewer sees. */
	async draft(reference: unknown, proposal: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const workRevision = titleRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal);
		return this.drafted(packet, proposal, workRevision, signal);
	}
	private drafted(
		packet: Awaited<ReturnType<TitlePacketService["load"]>>,
		proposal: unknown,
		workRevision: string,
		signal?: AbortSignal,
	) {
		const title = buildTitlePacket(packet.examination, packet.corpus, packet.policy, proposal);
		// The facts come from the three documents alone. A public record is shown beside them, and proves none.
		const evidenceIds = packet.snapshots
			.filter((s) => !packet.publicRecords.includes(s))
			.map((s) => s.source.evidence.id);
		const identity = createHash("sha256").update(reviewJson(packet.config.task.scope)).digest("hex");
		const assumptionId = `assumption.title.${identity}`;
		const finding = (key: unknown, value: string, unit: string, reason: string) => ({
			id: `finding.title.${createHash("sha256").update(reviewJson(key)).digest("hex")}`,
			basis: "assumed",
			value,
			unit,
			evidenceIds,
			assumptionIds: [assumptionId],
			reason,
		});
		const work = validateContract({
			contractVersion: "0.1.0",
			kind: "work-product",
			scope: packet.config.task.scope,
			taskRevision: packet.config.task.revision,
			artifact: {
				id: `work.title.${identity}`,
				revision: workRevision,
				uri: `urn:shaleyeah:title:${identity}:${encodeURIComponent(workRevision)}`,
			},
			status: title.status === "ready-for-review" ? "ready_for_review" : "blocked",
			inputs: packet.config.task.inputs,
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
			review: { status: "unreviewed", decisionRefs: [] },
		});
		if (work.kind !== "work-product") deny("invalid_work");
		return this.sources.deliver(packet, { ...this.publicPacket(packet), work, title }, signal);
	}
}
