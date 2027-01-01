/** A title examination as the employee reads it. The packet for the review keeps every value as it was calculated. */
import type { TitlePacketService } from "./title-service.js";

type Examined = Awaited<ReturnType<TitlePacketService["examine"]>>;
type Title = Examined["title"];
type Band = Examined["examination"]["depthBands"][number];

const MOST_ROWS = 20;
/** A longer section is read with its own tool. Five reads before each packet were too many for a small model. */
const MOST_LETTERS = 600;

const HOLDS_FOR = "Only the instruments that the operator supplied";
const EXCEPTIONS_MEAN =
	"An instrument with an exception may not be counted, so the shares can still change. Only the operator can correct it";
const WHAT_NOBODY_CHECKED =
	"The operator supplied the opening shares and the instruments. Nobody has examined whether they are valid, and nobody has searched the public records for others";

const EXCEPTIONS: Record<string, string> = {
	missing_instrument: "A required document was not supplied, or it does not count because of another exception",
	missing_predecessor: "The document builds on an earlier one that is not there or does not count",
	duplicate_instrument: "The same document was supplied twice",
	duplicate_recording: "The same recording was supplied twice",
	ambiguous_instrument_order: "Two documents have the same place in the order",
	wrong_tract: "The document is about another tract or jurisdiction",
	future_instrument: "It took effect or was recorded after the day of the examination",
	unverified_instrument: "The operator has not confirmed the document",
	declared_conflict: "The operator says that documents disagree. The reviewer decides",
	incomplete_opening: "The opening shares are less than the whole. The rest has an unknown holder",
	overallocated_opening: "The opening shares are more than the whole",
	conflicting_opening: "The opening shares contradict each other",
	duplicate_opening_position: "An opening share is there twice",
	ambiguous_opening: "The opening shares do not stand at the start of the chain",
	unknown_party: "It names somebody who is not in the list of parties",
	self_transfer: "Seller and buyer are the same",
	duplicate_transfer: "A transfer appears twice",
	missing_grantor_interest: "Somebody conveys what they did not hold",
	over_conveyance: "Somebody conveys more than they held",
	unknown_share_basis: "The instrument does not say what the share is a share of",
	unknown_burden_basis: "The instrument does not say what the burden is a share of",
	ambiguous_depth_bands: "The depths overlap or have different units",
	depth_unit: "The depth has another unit than the examination",
	wrong_depth: "The depth lies outside the examination",
	partial_depth_scope: "The depth covers only a part of a band",
	unknown_burden_coverage: "Nobody has said whether the list of burdens is complete",
	missing_burden: "A required burden is not there",
	omitted_burden: "There is a burden that the operator did not list",
	duplicate_burden: "A burden appears twice",
	missing_working_interest: "This holder has no operating rights in this depth, so nothing is left to calculate",
	over_burdened: "The burdens are more than the working interest",
	nri_scope: "The holder or the depth is not part of the examination",
	missing_lease: "A required lease is not there",
	duplicate_lease: "A lease is there twice",
	unknown_lease_holding: "The primary term has ended, and nobody has said whether something holds the lease",
	lease_holding_not_satisfied: "The primary term has ended, and the operator reports that nothing holds the lease",
};

/** Words for the identities of one examination. With `party.b` alone, a model gave the share of one company to another. */
function wordsOf({ examination }: Pick<Examined, "examination">) {
	const { parties, depthBands } = examination;
	const namesakes = (name: string) => parties.filter((party) => party.name === name).length;
	const nameOf = (id: string) => {
		const name = parties.find((party) => party.id === id)?.name;
		return name === undefined ? id : namesakes(name) > 1 ? `${name} (${id})` : name;
	};
	/** "Who may drill below 9,000 feet?" was answered with the depth that ends there. */
	const depthOf = ({ top, bottom, unit }: Pick<Band, "top" | "bottom" | "unit">) =>
		top === 0
			? `from the surface down to ${bottom.toLocaleString("en-US")} ${unit}`
			: `below ${top.toLocaleString("en-US")} ${unit}, down to ${bottom.toLocaleString("en-US")} ${unit}`;
	const bandOf = (id: string) => {
		const band = depthBands.find((item) => item.id === id);
		return band ? depthOf(band) : id;
	};
	return { nameOf, depthOf, bandOf };
}
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const listed = <Item>(items: Item[]) => (items.length ? items : "none");

function shownExceptions(examined: Examined) {
	const { nameOf, bandOf } = wordsOf(examined);
	const { exceptions } = examined.title;
	if (!exceptions.length) return { exceptions: "none" };
	return {
		exceptions: exceptions.map(({ code, instrumentRefs, partyId, bandId }) => {
			const about = [
				...instrumentRefs.map(({ id }) => id),
				...(partyId === undefined ? [] : [nameOf(partyId)]),
				...(bandId === undefined ? [] : [bandOf(bandId)]),
			];
			return [`${EXCEPTIONS[code] ?? code} (${code})`, ...(about.length ? [about.join(", ")] : [])].join(". ");
		}),
		exceptionsMean: EXCEPTIONS_MEAN,
	};
}

const heading = (examined: Examined) => ({
	taskRef: examined.taskRef,
	tract: examined.title.tractRef.id,
	asOf: examined.title.asOfDate,
	...shownExceptions(examined),
});
const ending = ({ sourceArtifacts }: Examined) => ({
	holdsFor: HOLDS_FOR,
	whatNobodyChecked: WHAT_NOBODY_CHECKED,
	sourceArtifacts,
});

function shownNetRevenue(examined: Examined) {
	const { nameOf, bandOf } = wordsOf(examined);
	const { netRevenue, exceptions } = examined.title;
	if (!netRevenue.length)
		return exceptions.length ? "none. The exceptions say why" : "none. The operator asked for no net revenue interest";
	// Without the way it was calculated. A model used that for a royalty that nobody supplied. The packet holds each part.
	return netRevenue.map(
		({ partyId, bandId, netRevenueInterest }) =>
			`${nameOf(partyId)}, ${bandOf(bandId)}: ${netRevenueInterest} of the whole is left after the supplied royalties`,
	);
}
const FOR_ANOTHER_ROYALTY =
	"It is unknown what another royalty would leave, and nobody calculates it. The operator has to supply an instrument that states it";
const NET_REVENUE_OF_OTHERS = "The operator asked for the net revenue interest of these holders and depths only";

/** Who holds one kind of interest at each depth. "Only" stands there because answers added a second company to a depth. */
function holdersOf(examined: Examined, kind: Title["holdings"][number]["interestKind"]) {
	const { nameOf, depthOf } = wordsOf(examined);
	const held = examined.title.holdings.filter(({ interestKind, share }) => interestKind === kind && share !== "0/1");
	return examined.examination.depthBands.map((band) => {
		const holders = held
			.filter(({ bandId }) => bandId === band.id)
			.map(({ partyId, share }) => `${nameOf(partyId)} ${share}`);
		// Only the holder of the whole is the only one. With a smaller share, the rest has an unknown holder.
		const whole = held.some(({ bandId, share }) => bandId === band.id && share === "1/1");
		const who = `${whole ? "only " : ""}${holders.join(" and ") || "no holder is known"}`;
		return `${capital(depthOf(band))}: ${who}`;
	});
}

const lettersOf = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** What a published name holds here. It is found by the name alone, without points and commas. */
function heldBy(examined: Examined, fields: string[]) {
	const { bandOf } = wordsOf(examined);
	const party = examined.examination.parties.find(({ name }) =>
		fields.some((text) => lettersOf(text) === lettersOf(name)),
	);
	if (!party) return "nobody here has this name";
	const held = examined.title.holdings.filter(({ partyId, share }) => partyId === party.id && share !== "0/1");
	const words = held.map(
		({ interestKind, share, bandId }) => `${interestKind.replace("-", " ")} ${share} ${bandOf(bandId)}`,
	);
	return words.join("; ") || "no share";
}

/** The rows beside the shares, because nobody looked for them in another result. */
function shownPublished(examined: Examined) {
	return listed(
		examined.publicRecords.map(({ sourceRef, columns, units, rows, rowCount }) => {
			const unitOf = (field: string) => units.find((item) => item.field === field)?.unit;
			const shown = rows.slice(0, MOST_ROWS);
			const more = rowCount - shown.length;
			return {
				source: sourceRef.id,
				rows: shown.map((row) => ({
					published: columns.map((field) => [field, row[field], unitOf(field)].filter(Boolean).join(" ")).join("; "),
					theSameNameHere: heldBy(
						examined,
						columns.map((field) => row[field]),
					),
				})),
				...(more > 0 ? { moreRows: `${more} more in ${sourceRef.id}` } : {}),
				whichOneIsRight:
					"It is unknown which one is right, because nobody has examined why they differ. A published table proves no share and changes none",
			};
		}),
	);
}

export function shownOwnership(examined: Examined) {
	return {
		...heading(examined),
		recordTitle: holdersOf(examined, "record-title"),
		operatingRightsToDrill: holdersOf(examined, "operating-rights"),
		whatTheyAre:
			"Operating rights are the right to drill and produce, and their share is the working interest. Record title is the interest of the lessee of record. They are two interests, and nobody adds them",
		netRevenue: shownNetRevenue(examined),
		forAnotherRoyalty: FOR_ANOTHER_ROYALTY,
		netRevenueOfOthers: NET_REVENUE_OF_OTHERS,
		published: shownPublished(examined),
		...ending(examined),
	};
}

export function shownBurdens(examined: Examined) {
	const { nameOf, depthOf } = wordsOf(examined);
	return {
		...heading(examined),
		burdens: listed(
			examined.burdens.map(({ kind, share, basis, partyId, depth, instrumentRef, sectionId }) => {
				const part = {
					"working-interest": "of the working interest",
					whole: "of the whole",
					unknown: "and the instrument does not say of what",
				}[basis ?? "unknown"];
				const name = kind === "royalty" ? "Royalty" : "Overriding royalty";
				// "Out of the share of Cobalt" became "1/16 of the share of Cobalt".
				return `${name} of ${share}${basis ? "" : ","} ${part}, ${depthOf(depth)} (${instrumentRef.id}, section ${sectionId}). ${nameOf(partyId)} bears it`;
			}),
		),
		netRevenue: shownNetRevenue(examined),
		forAnotherRoyalty: FOR_ANOTHER_ROYALTY,
		netRevenueOfOthers: NET_REVENUE_OF_OTHERS,
		...ending(examined),
	};
}

export function shownChain(examined: Examined) {
	const { nameOf, depthOf } = wordsOf(examined);
	const { chain, coverage } = examined.title;
	const missing = coverage.missingInstrumentRefs.map(({ id }) => id);
	const basis = { "fraction-of-grantor": "of what the grantor held", "fraction-of-whole": "of the whole", unknown: "" };
	return {
		...heading(examined),
		isItComplete: missing.length
			? `No. The operator requires these instruments, and they are missing or do not count: ${missing.join(", ")}`
			: "It is unknown whether the chain of title is complete. Every instrument that the operator requires is here, and nobody has searched the public records for others",
		instruments: listed(
			chain.map(({ instrumentRef, recordingId, effectiveDate, recordedDate, predecessorRefs }) => {
				const before = predecessorRefs.map(({ id }) => id).join(" and ");
				return `${instrumentRef.id}, recording ${recordingId}, effective ${effectiveDate}, recorded ${recordedDate}. It ${before ? `follows ${before}` : "is the first one"}`;
			}),
		),
		transfers: listed(
			examined.transfers.map((item) => {
				const what = `${item.share} ${basis[item.basis ?? "unknown"]}`.trim();
				const kind = item.interestKind === "record-title" ? "record title" : "operating rights";
				return `${nameOf(item.grantorId)} to ${nameOf(item.granteeId)}: ${what}, ${kind}, ${depthOf(item.depth)} (${item.instrumentRef.id}, section ${item.sectionId})`;
			}),
		),
		...ending(examined),
	};
}

const HOLDING = {
	unknown: "Unknown. The operator has reported nothing about production or anything else that holds the lease",
	"operator-reports-holding": "The operator reports that something holds the lease. Nobody has checked it",
	"operator-reports-no-holding": "The operator reports that nothing holds the lease",
};

export function shownLease(examined: Examined) {
	const { leaseTerms, asOfDate } = examined.title;
	return {
		...heading(examined),
		leases: listed(
			leaseTerms.map(({ leaseRef, primaryTermEnd, holdingStatus, instrumentRef, sectionId }) => ({
				lease: leaseRef.id,
				doesItStillRun: `It is unknown whether the lease still runs. Its primary term ${
					asOfDate < primaryTermEnd
						? `ends on ${primaryTermEnd}. On ${asOfDate}, the day of the examination, it had not ended`
						: `ended on ${primaryTermEnd}. The day of the examination is ${asOfDate}`
				}. Nobody has examined whether the lease is valid or in force, or what happened after that day`,
				holding: HOLDING[holdingStatus],
				from: `${instrumentRef.id}, section ${sectionId}`,
			})),
		),
		...ending(examined),
	};
}

export function shownInputs(inputs: Awaited<ReturnType<TitlePacketService["inspect"]>>) {
	const { taskRef, examination, policy, instruments, publicRecords, sourceArtifacts } = inputs;
	const { nameOf, depthOf, bandOf } = wordsOf(inputs);
	const isRequired = ({ id, revision }: { id: string; revision: string }) =>
		examination.requiredInstrumentRefs.some((ref) => ref.id === id && ref.revision === revision);
	return {
		taskRef,
		tract: examination.tractRef.id,
		jurisdiction: examination.jurisdictionId,
		asOf: examination.asOfDate,
		questions: examination.questions.map(({ id, prompt }) => ({ questionId: id, asks: prompt })),
		instruments: instruments.map(({ instrumentRef, recordingId, sourceStatus, sections }) => ({
			instrumentId: instrumentRef.id,
			revision: instrumentRef.revision,
			recording: recordingId,
			required: isRequired(instrumentRef) ? "yes" : "no",
			...(sourceStatus === "unverified" ? { status: "The operator has not confirmed it" } : {}),
			sections: sections.map(({ sectionId, text }) => ({
				sectionId,
				text: text.length > MOST_LETTERS ? `${text.length} characters. Read them with read_title_instrument` : text,
			})),
		})),
		aPacketNeeds:
			"For each questionId one observation, with words copied from a section above, and words from each required instrument. Title adds the shares, the chain and the exceptions itself",
		parties: examination.parties.map(({ id }) => nameOf(id)),
		depths: examination.depthBands.map((band) => `${band.id}: ${depthOf(band)}`),
		netRevenueAskedFor: listed(
			policy.nriRequests.map(({ partyId, bandId }) => `${nameOf(partyId)}, ${bandOf(bandId)}`),
		),
		publishedTables: listed(
			publicRecords.map(
				({ sourceRef, rowCount }) => `${sourceRef.id}, ${rowCount} rows. examine_ownership has them beside the shares`,
			),
		),
		howToGetShares:
			"examine_ownership has the shares, check_burdens the royalties, trace_chain_of_title the order, and analyze_lease the term. They calculate at once, and nobody has to do anything before",
		whatNobodyChecked: WHAT_NOBODY_CHECKED,
		sourceArtifacts,
	};
}
