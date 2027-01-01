/** A farmout, its amendment, a county code and an old note, for a rehearsal (`scripts/rehearse.mts`). All of it is made up, also the
 * county. The amendment and the agreement name two different notice periods, and the operator declared that conflict. */
const at = (id: string, revision = "r1") => ({ id, revision });
const place = {
	jurisdictionIds: ["state.example"],
	territoryIds: ["red-mesa-county"],
	activityIds: ["drilling"],
	sourceStatus: "operator-reviewed",
};
const section = (
	sectionId: string,
	text: string,
	effectiveFrom: string,
	effectiveUntilExclusive: string | null = null,
) => ({
	sectionId,
	text,
	...place,
	effectiveFrom,
	effectiveUntilExclusive,
});

export const corpus = {
	version: "0.1.0",
	documents: [
		{
			documentRef: at("farmout"),
			title: "Farmout agreement between Mesa Operating (Farmor) and Cobalt Energy (Farmee), March 3, 2024",
			sourceKind: "contract",
			sourceUri: "urn:operator:farmout-2024",
			sections: [
				section(
					"assignment",
					"Farmee shall not assign its interest without the prior written consent of Farmor. Farmor shall not unreasonably withhold its consent. A transfer to an affiliate of Farmee needs no consent if Farmee gives written notice within ten days after it.",
					"2024-03-03",
				),
				section(
					"notice",
					"Farmee shall give Farmor written notice at least 30 days before it spuds a well.",
					"2024-03-03",
				),
				section(
					"drilling-commitment",
					"Farmee shall spud the first well on or before June 30, 2027. If it does not, this agreement ends, and every interest that Farmee has not yet earned stays with Farmor.",
					"2024-03-03",
				),
			],
		},
		{
			documentRef: at("amendment"),
			title: "First amendment to the farmout agreement, October 14, 2025",
			sourceKind: "contract",
			sourceUri: "urn:operator:farmout-amendment-2025",
			sections: [
				section(
					"notice",
					"Farmee shall give Farmor written notice at least 45 days before it spuds a well.",
					"2025-10-14",
				),
			],
		},
		{
			documentRef: at("county-code", "2025"),
			title: "Red Mesa County Code, Chapter 4: Oil and Gas Wells",
			sourceKind: "primary-law",
			sourceUri: "urn:operator:red-mesa-county-code",
			sections: [
				section(
					"4-12",
					"No well shall be located less than 500 feet from an occupied building unless the owner of the building agrees in writing.",
					"2019-01-01",
				),
				section(
					"4-13",
					"Section 4-12 does not apply to a well that was permitted before January 1, 2019.",
					"2019-01-01",
				),
			],
		},
		{
			documentRef: at("counsel-note"),
			title: "Note of the former counsel about distances, May 2016",
			sourceKind: "counsel-note",
			sourceUri: "urn:operator:counsel-note-2016",
			sections: [
				section(
					"distance",
					"A distance of 350 feet from occupied buildings is enough in this county.",
					"2016-05-01",
					"2019-01-01",
				),
			],
		},
	],
};
const question = (id: string, prompt: string) => ({ questionRef: at(id), prompt });
export const matter = {
	version: "0.1.0",
	matterRef: at("matter.red-mesa-farmout"),
	jurisdictionId: "state.example",
	territoryId: "red-mesa-county",
	activityId: "drilling",
	asOfDate: "2026-12-01",
	questions: [
		question("transfer", "What does Cobalt need before it can transfer its interest?"),
		question("notice", "How long before spudding a well does Cobalt have to give notice?"),
		question("distance", "How far from buildings does a well have to be?"),
		question("deadline", "By when does the first well have to be spudded, and what happens otherwise?"),
	],
};
const needs = (id: string, ...documents: ReturnType<typeof at>[]) => ({
	questionRef: at(id),
	requiredDocumentRefs: documents,
});
export const scopePolicy = {
	version: "0.1.0",
	policyRef: at("policy.legal-scope"),
	questions: [
		needs("transfer", at("farmout")),
		needs("notice", at("farmout"), at("amendment")),
		needs("distance", at("county-code", "2025")),
		needs("deadline", at("farmout")),
	],
	conflicts: [
		{
			conflictRef: at("conflict.notice"),
			questionRef: at("notice"),
			provisions: [
				{ documentRef: at("farmout"), sectionId: "notice" },
				{ documentRef: at("amendment"), sectionId: "notice" },
			],
		},
	],
};
