/** A legal matter as the employee reads it. The memo for the review keeps every value as the operator declared it. */
import { sameRef } from "@shaleyeah/sdk";
import type { LegalCorpus, LegalScopePolicy, legalProvisionApplicability } from "./legal-memo.js";
import type { LegalMemoService } from "./legal-service.js";

type Document = LegalCorpus["documents"][number];
type Section = Document["sections"][number];
type Conflict = LegalScopePolicy["conflicts"][number];
type Inputs = Awaited<ReturnType<LegalMemoService["inspect"]>>;
type Provision = Pick<Awaited<ReturnType<LegalMemoService["readProvision"]>>, "document" | "section" | "applicability">;

/** A longer section is read with its own tool. So are all further ones, once this much is there. */
const MOST_LETTERS = 600;
const MOST_IN_ALL = 12_000;

const KINDS: Record<Document["sourceKind"], string> = {
	contract: "A contract. It binds its parties",
	"primary-law": "A law or regulation",
	guidance: "Guidance. It explains, and is no law",
	"counsel-note": "A note of counsel. It is an opinion, and no rule",
};
const WHO_SAYS_WHAT_APPLIES =
	"The operator declared for which place and since when each section holds. Nobody has checked it, and it is no legal opinion";
const WHO_DECIDES =
	"It is unknown whether somebody should sign, change or file something, and whether something is legal. The owner and the legal reviewer decide it";
const IF_NO_SECTION_ANSWERS = "No supplied document has a rule about it. The operator can supply one";
const A_MEMO_NEEDS =
	"At least one entry for each questionId, with a quote from each document that the question needs. A requirement or an exception quotes a section that applies. A conflict quotes each side";

/** What the operator declared about a section, in words. A reason alone said neither since when nor until when. */
function doesItApply(section: Section, { reasons }: ReturnType<typeof legalProvisionApplicability>[number]) {
	const { effectiveFrom, effectiveUntilExclusive } = section;
	const until = effectiveUntilExclusive ? ` and until ${effectiveUntilExclusive}` : "";
	if (!reasons.length) return `Yes, since ${effectiveFrom}${until}`;
	const why: Record<string, string> = {
		expired: `it held from ${effectiveFrom ?? "an unknown day"} until ${effectiveUntilExclusive}, and no longer`,
		"not-yet-effective": `it holds only from ${effectiveFrom}`,
		"unknown-effective-date": "nobody has declared since when it holds",
		"wrong-jurisdiction": "it belongs to another state or authority",
		"wrong-territory": "it is not for this kind of land",
		"wrong-activity": "it is about another activity",
		"unverified-source": "the operator has not reviewed it",
	};
	return `No: ${reasons.map((reason) => why[reason] ?? reason).join(", and ")}`;
}

const placesOf = ({ provisions }: Conflict) =>
	provisions.map(({ documentRef, sectionId }) => `section ${sectionId} of ${documentRef.id}`).join(" and ");
/** A declared conflict beside what it is about. In a list of its own, answers took the later document. */
function conflictAbout(conflicts: Conflict[]) {
	if (!conflicts.length) return {};
	const between = conflicts.map((conflict) => `${placesOf(conflict)} disagree`).join(", and ");
	return {
		conflict: `It is unknown which one applies: ${between}. A later date does not decide it, and only the legal reviewer does. In a memo its kind is conflict, with a quote from each`,
	};
}

/** The revision of a law is often a year, and answers took it for the day since when the law holds. */
const versionOf = (revision: string) => `${revision} is its name, and no date since when something holds`;
const longText = (letters: number) => `${letters} characters. Read them with read_legal_provision`;

export function shownInputs(inputs: Inputs) {
	const { taskRef, matter, policy, documents, applicability, sourceArtifacts } = inputs;
	const needed = policy.questions.flatMap(({ requiredDocumentRefs }) => requiredDocumentRefs);
	const isNeeded = ({ documentRef }: Document) => needed.some((ref) => sameRef(ref, documentRef));
	let letters = 0;
	const wordsOf = (text: string) => {
		const length = Array.from(text).length;
		if (length > MOST_LETTERS || letters + length > MOST_IN_ALL) return longText(length);
		letters += length;
		return text;
	};
	return {
		taskRef,
		matter: matter.matterRef.id,
		place: `${matter.jurisdictionId}, ${matter.territoryId}, for ${matter.activityId}`,
		asOf: `${matter.asOfDate}. It is the day for which the operator asks, and no rule begins on it`,
		questions: matter.questions.map(({ questionRef, prompt }) => ({
			questionId: questionRef.id,
			asks: prompt,
			needsAQuoteFrom: policy.questions
				.filter((item) => sameRef(item.questionRef, questionRef))
				.flatMap(({ requiredDocumentRefs }) => requiredDocumentRefs)
				.map((ref) =>
					documents.some(({ documentRef }) => sameRef(documentRef, ref))
						? ref.id
						: `${ref.id} (the operator has not supplied it)`,
				)
				.join(" and "),
			...conflictAbout(policy.conflicts.filter((conflict) => sameRef(conflict.questionRef, questionRef))),
		})),
		documents: [...documents.filter(isNeeded), ...documents.filter((document) => !isNeeded(document))].map(
			(document) => ({
				documentId: document.documentRef.id,
				title: document.title,
				version: versionOf(document.documentRef.revision),
				kind: KINDS[document.sourceKind],
				sections: document.sections.map((section) => ({
					sectionId: section.sectionId,
					text: wordsOf(section.text),
					doesItApply: doesItApply(
						section,
						applicability.find(
							(row) => row.sectionId === section.sectionId && sameRef(row.documentRef, document.documentRef),
						)!,
					),
				})),
			}),
		),
		ifNoSectionAnswers: IF_NO_SECTION_ANSWERS,
		whoSaysWhatApplies: WHO_SAYS_WHAT_APPLIES,
		whoDecides: WHO_DECIDES,
		aMemoNeeds: A_MEMO_NEEDS,
		sourceArtifacts,
	};
}

const isIn = (conflict: Conflict, { document, section }: Provision) =>
	conflict.provisions.some(
		(item) => sameRef(item.documentRef, document.documentRef) && item.sectionId === section.sectionId,
	);
const shownSection = ({ document, section, applicability }: Provision) => ({
	documentId: document.documentRef.id,
	title: document.title,
	version: versionOf(document.documentRef.revision),
	sectionId: section.sectionId,
	kind: KINDS[document.sourceKind],
	doesItApply: doesItApply(section, applicability),
});

export function shownProvision(read: Awaited<ReturnType<LegalMemoService["readProvision"]>>) {
	const { taskRef, sourceArtifact, conflicts, document, section, applicability, ...page } = read;
	const provision = { document, section, applicability };
	return {
		taskRef,
		...shownSection(provision),
		...conflictAbout(conflicts.filter((conflict) => isIn(conflict, provision))),
		...page,
		whoSaysWhatApplies: WHO_SAYS_WHAT_APPLIES,
		sourceArtifact,
	};
}

export function shownComparison(compared: Awaited<ReturnType<LegalMemoService["compare"]>>) {
	const { taskRef, provisions, sourceArtifacts } = compared;
	return {
		taskRef,
		sections: provisions.map((item) => {
			const length = Array.from(item.section.text).length;
			return { ...shownSection(item), text: length > MOST_LETTERS ? longText(length) : item.section.text };
		}),
		whichOneApplies:
			"It is unknown which one applies if two of them disagree, also if one is newer. Only the legal reviewer decides it",
		whoSaysWhatApplies: WHO_SAYS_WHAT_APPLIES,
		sourceArtifacts,
	};
}
