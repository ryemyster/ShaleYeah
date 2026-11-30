import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";
import {
	buildInfrastructurePacket,
	reconcileInfrastructure,
	validateInfrastructureCitation,
} from "../src/infrastructure-packet.js";

const oracle = JSON.parse(fs.readFileSync(new URL("./fixtures/source-oracles.json", import.meta.url), "utf8"));
const labels = JSON.parse(fs.readFileSync(new URL("./fixtures/case-labels.json", import.meta.url), "utf8"));
const base = () => structuredClone(oracle);

function changed(label: (typeof labels)[number]) {
	const value = base();
	for (const change of label.changes) {
		let target = value;
		for (const part of change.path.slice(0, -1)) target = target[part];
		target[change.path.at(-1)] = structuredClone(change.value);
	}
	return value;
}

function citation(doc: (typeof oracle.corpus.documents)[number]) {
	const section = doc.sections[0];
	const bytes = Buffer.from(section.text, "utf8");
	return {
		evidenceRef: doc.evidenceRef,
		sectionId: section.sectionId,
		startByte: 0,
		endByte: bytes.byteLength,
		quote: section.text,
		sha256: createHash("sha256").update(bytes).digest("hex"),
	};
}

function proposal(f: ReturnType<typeof base>) {
	return {
		version: "0.1.0",
		summary: "Compare the supplied infrastructure constraints and options for separate human review",
		observations: f.plan.questions.flatMap((question: (typeof f.plan.questions)[number]) =>
			question.requiredEvidenceRefs.map((reference: (typeof question.requiredEvidenceRefs)[number]) => {
				const doc = f.corpus.documents.find(
					(row: (typeof f.corpus.documents)[number]) => row.evidenceRef.id === reference.id,
				);
				return {
					observationRef: { id: `observation.${question.id}.${reference.id}`, revision: "r1" },
					questionId: question.id,
					kind: "source_reported",
					statement: doc.sections[0].text,
					citations: [citation(doc)],
				};
			}),
		),
	};
}

test("preserves source-bound available capacity, known shortfall and exact quoted costs", () => {
	const f = base();
	const packet = reconcileInfrastructure(f.plan, f.corpus, f.policy);
	assert.deepEqual(packet.exceptions, []);
	assert.equal(packet.status, "ready-for-review");
	assert.equal(packet.spatialBasis, "declared-planning-coverage-only");
	assert.equal(packet.options.length, 2);
	for (const [index, option] of packet.options.entries()) {
		assert.equal(option.capacities[0].headroomExact, f.independentExpected.oilHeadroom[index]);
		assert.equal(option.capacities[0].status, f.independentExpected.oilStatus[index]);
		assert.equal(option.capacities[1].headroomExact, f.independentExpected.waterHeadroom[index]);
		assert.deepEqual(
			option.costs.lines.map((row) => row.amount),
			f.independentExpected.lineAmounts,
		);
		assert.equal(option.costs.total, f.independentExpected.total);
		assert.equal(option.costs.totalCents, f.independentExpected.totalCents);
		assert.equal(option.costs.budgetExcess, f.independentExpected.budgetExcess);
	}
	assert.equal(packet.routeApproval, false);
	assert.equal(packet.capitalApproval, false);
	assert.equal(packet.operationalApproval, false);
	assert.equal(packet.professionalAcceptance, false);
	assert.equal(packet.memoryPromotionAllowed, false);
});

for (const label of labels.filter(
	(row: (typeof labels)[number]) => !row.packetChanges.length && !row.runtimeChanges.length && !row.workChanges.length,
)) {
	test(`frozen independent source case: ${label.id}`, () => {
		const f = changed(label);
		if (label.parseError) {
			assert.throws(() => reconcileInfrastructure(f.plan, f.corpus, f.policy), /invalid_inputs/);
			return;
		}
		const packet = reconcileInfrastructure(f.plan, f.corpus, f.policy);
		for (const code of label.exceptionCodes)
			assert.ok(
				packet.exceptions.some((row) => row.code === code),
				`${label.id}: missing ${code}`,
			);
		assert.equal(packet.status, label.exceptionCodes.length ? "needs-input" : "ready-for-review");
		if (label.expected.oilHeadroom)
			assert.deepEqual(
				packet.options.map((option) => option.capacities[0].headroomExact),
				label.expected.oilHeadroom,
			);
		if (label.expected.total) assert.ok(packet.options.every((option) => option.costs.total === label.expected.total));
		if (label.expected.permitStatus)
			assert.ok(
				packet.options.every(
					(option) => option.requirements.find((row) => row.kind === "permit")?.status === label.expected.permitStatus,
				),
			);
		assert.equal(packet.routeApproval, false);
		assert.equal(packet.capitalApproval, false);
		assert.equal(packet.professionalAcceptance, false);
	});
}

test("rated capacity and a missing quote cannot become available service or complete cost", () => {
	const f = base();
	f.corpus.capacities[0].availability = "unknown";
	f.corpus.capacities[0].available = null;
	f.corpus.quotes.shift();
	const packet = reconcileInfrastructure(f.plan, f.corpus, f.policy);
	assert.equal(packet.options[0].capacities[0].headroomExact, null);
	assert.equal(packet.options[0].capacities[0].status, "unknown");
	assert.equal(packet.options[0].costs.knownSubtotal, "250000.00");
	assert.equal(packet.options[0].costs.total, null);
	assert.equal(packet.status, "needs-input");
});

test("missing layer and unresolved conflicts survive the proposed packet", () => {
	const f = base();
	f.corpus.layers.shift();
	f.corpus.conflicts = [
		{
			id: "conflict.capacity",
			references: [{ id: "capacity.oil-A", revision: "r1" }],
			text: "Different availability claims",
			status: "unresolved",
			evidenceRef: { id: "evidence.capacity", revision: "r1" },
			sectionId: "capacity",
		},
	];
	const packet = buildInfrastructurePacket(f.plan, f.corpus, f.policy, proposal(f));
	assert.ok(packet.exceptions.some((row) => row.code === "missing_layer"));
	assert.deepEqual(packet.conflicts, f.corpus.conflicts);
	assert.equal(packet.status, "needs-input");
});

test("literal UTF-8 citations and every requested source are required for proposed observations", () => {
	const f = base();
	const candidate = proposal(f);
	const packet = buildInfrastructurePacket(f.plan, f.corpus, f.policy, candidate);
	assert.equal(packet.status, "ready-for-review");
	const c = citation(f.corpus.documents[0]);
	assert.ok(Buffer.byteLength(c.quote) > c.quote.length);
	assert.deepEqual(validateInfrastructureCitation(f.corpus, c), c);
	assert.throws(() => validateInfrastructureCitation(f.corpus, { ...c, startByte: 3 }), /invalid_citation/);
	assert.throws(
		() => validateInfrastructureCitation(f.corpus, { ...c, quote: "Construction approved" }),
		/invalid_citation/,
	);
	candidate.observations[0].statement = "A surveyed route and available service are certified";
	assert.throws(() => buildInfrastructurePacket(f.plan, f.corpus, f.policy, candidate), /invalid_observation/);
	candidate.observations = [];
	assert.ok(
		buildInfrastructurePacket(f.plan, f.corpus, f.policy, candidate).exceptions.some(
			(row) => row.code === "missing_question_coverage",
		),
	);
});

test("missing CRS and absent source inputs do not infer routing, equipment count or market rates", () => {
	const f = base();
	f.plan.site.crs = null;
	f.corpus.capacities = [];
	f.corpus.quotes = [];
	const packet = reconcileInfrastructure(f.plan, f.corpus, f.policy);
	assert.equal(packet.status, "needs-input");
	assert.ok(packet.options.every((option) => option.costs.total === null));
	assert.ok(packet.options.every((option) => option.capacities.every((row) => row.headroomExact === null)));
	assert.equal("gatheringMiles" in packet, false);
	assert.equal("pressureRequirementPsi" in packet, false);
});

test("the independent source and case bytes remain frozen before implementation", () => {
	const freeze = JSON.parse(fs.readFileSync(new URL("./fixtures/label-freeze.json", import.meta.url), "utf8"));
	for (const name of ["source-oracles.json", "case-labels.json"])
		assert.equal(
			createHash("sha256")
				.update(fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url)))
				.digest("hex"),
			freeze.sha256[`fixtures/${name}`],
		);
	assert.equal(freeze.authoredBeforeReplacementImplementation, true);
	assert.equal(freeze.professionalAcceptance, false);
	assert.equal(freeze.promotionAllowed, false);
	assert.equal(labels.length, freeze.caseCount);
});
