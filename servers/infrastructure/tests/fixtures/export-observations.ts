/** Actual backend captures. Independently frozen labels are read only as input changes. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import { infrastructureFixture, now, ref, who } from "./infrastructure.js";

const labels = JSON.parse(fs.readFileSync(new URL("./case-labels.json", import.meta.url), "utf8"));
async function capture(label: { id: string; changes: { path: (string | number)[]; value: unknown }[] }) {
	const f = infrastructureFixture();
	if (label.id === "control_public_record") f.addPublicRecord();
	const inputs = { plan: f.plan, corpus: f.corpus, policy: f.calculationPolicy };
	for (const change of label.changes) {
		let target: Record<string | number, unknown> = inputs;
		for (const part of change.path.slice(0, -1)) target = target[part] as Record<string | number, unknown>;
		target[change.path.at(-1)!] = structuredClone(change.value);
	}
	for (const key of ["plan", "corpus", "policy"] as const) f.texts.set(key, JSON.stringify(inputs[key]));
	f.bind();
	for (const observation of f.proposal.observations) {
		for (let index = 0; index < observation.citations.length; index++) {
			const selected = observation.citations[index];
			const document = f.corpus.documents.find(
				(d: { evidenceRef: { id: string } }) => d.evidenceRef.id === selected.evidenceRef.id,
			);
			const section = document.sections.find((s: { sectionId: string }) => s.sectionId === selected.sectionId);
			observation.citations[index] = (
				await f.service.cite(
					ref,
					{ evidenceRef: selected.evidenceRef, sectionId: selected.sectionId, quote: section.text },
					who,
				)
			).citation;
		}
		observation.statement = observation.citations[0].quote;
	}
	const result = await f.service.draft(ref, f.proposal, "r1", who);
	return {
		work: result.work,
		infrastructure: result.infrastructure,
		sourceArtifacts: result.sourceArtifacts,
		...inputs,
		evaluatedAt: now.toISOString(),
	};
}

const base = await capture(labels.find((v: { id: string }) => v.id === "control_base"));
const variants: Record<string, Awaited<ReturnType<typeof capture>>> = {};
for (const label of labels.filter(
	(v: { id: string; expectedStatus: string }) => v.id !== "control_base" && v.expectedStatus === "passed",
))
	variants[label.id] = await capture(label);
const directory = new URL("../../../../agents/infrastructure-planner/tests/eval/fixtures/", import.meta.url);
const observations = {
	"observed-packet.json": base,
	"observed-variants.json": variants,
	"provider-proposal.json": infrastructureFixture().proposal,
};
const hashes: Record<string, string> = {};
for (const [name, value] of Object.entries(observations)) {
	const bytes = Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
	fs.writeFileSync(new URL(name, directory), bytes, { flag: "wx" });
	hashes[name] = createHash("sha256").update(bytes).digest("hex");
}
fs.writeFileSync(
	new URL("observations-manifest.json", directory),
	`${JSON.stringify(
		{
			version: "0.1.0",
			capturedAt: new Date().toISOString(),
			authority: "actual-backend-capture-not-expected-truth",
			codeRevision: null,
			sourceSha256: createHash("sha256")
				.update(fs.readFileSync(new URL("../../src/infrastructure-packet.ts", import.meta.url)))
				.digest("hex"),
			sha256: hashes,
		},
		null,
		2,
	)}\n`,
	{ flag: "wx" },
);
console.log(JSON.stringify({ base: 1, variants: Object.keys(variants).length, hashes }));
