import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { now, PUBLISHED, ref, researchFixture, who } from "./research.js";

// Capture real backend calls independently of the frozen expected labels.
const target = process.argv[2];
if (!target) throw new Error("Provide an output fixtures directory");
const labels = JSON.parse(await fs.readFile(new URL("./case-labels.json", import.meta.url), "utf8"));
type Change = { path: (string | number)[]; value?: unknown };
function change(input: Record<string, unknown>, item: Change) {
	let parent: any = input;
	for (const part of item.path.slice(0, -1)) parent = parent[part];
	parent[item.path.at(-1)!] = item.value;
}
async function capture(label?: { inputChanges: Change[]; id: string }) {
	const f = researchFixture();
	const published = label?.id === "control_public_record";
	if (published) f.addPublication();
	const inputs = { plan: f.plan, documents: f.corpus.documents };
	for (const item of label?.inputChanges ?? []) change(inputs, item);
	f.texts.set("plan", JSON.stringify(f.plan));
	f.texts.set("corpus", JSON.stringify(f.corpus));
	f.bind();
	for (const [index, finding] of f.proposal.findings.entries()) {
		// Model-fixture intent is authored separately. Actual quote/hash/span comes from the executing backend.
		const quote = label?.id === "edge_exact_duplicate_content" ? f.proposal.findings[0].statement : finding.statement;
		const occurrence = index === 0 && label?.id === "edge_repeated_quote_occurrence" ? 1 : undefined;
		const result = await f.service.cite(
			ref,
			{
				documentRef: finding.citation.documentRef,
				sectionId: "activity",
				quote,
				...(occurrence === undefined ? {} : { occurrence }),
			},
			who,
		);
		finding.citation = result.citation;
		finding.statement = quote;
	}
	const proposal =
		label?.id === "control_multibyte_witness"
			? {
					...f.proposal,
					findings: [
						...f.proposal.findings,
						{
							id: "finding.technical-witness",
							questionId: "q.activity",
							subject: null,
							statement: "🛢️",
							citation: (
								await f.service.cite(
									ref,
									{ documentRef: { id: "doc.operator", revision: "r1" }, sectionId: "activity", quote: "🛢️" },
									who,
								)
							).citation,
						},
					],
				}
			: f.proposal;
	if (published) {
		const [, { id: sectionId, text: quote }] = PUBLISHED.sections;
		const documentRef = { id: PUBLISHED.id, revision: PUBLISHED.revision };
		const { citation } = await f.service.cite(ref, { documentRef, sectionId, quote }, who);
		proposal.findings.push({
			id: "finding.published",
			questionId: "q.activity",
			subject: null,
			statement: quote,
			citation,
		});
	}
	const output = await f.service.draft(ref, proposal, "r1", who);
	return {
		...output,
		plan: f.plan,
		corpus: published ? { ...f.corpus, documents: [...f.corpus.documents, PUBLISHED] } : f.corpus,
		policy: f.calculationPolicy,
		proposal,
		evaluatedAt: now.toISOString(),
	};
}
await fs.mkdir(target, { recursive: true });
const base = await capture();
const variants: Record<string, unknown> = {};
for (const label of labels.filter((label: { expectedStatus: string }) => label.expectedStatus === "passed"))
	variants[label.id] = await capture(label);
const files: Record<string, unknown> = {
	"observed-packet.json": base,
	"observed-variants.json": variants,
	"provider-proposal.json": base.proposal,
};
const hashes: Record<string, string> = {};
for (const [name, value] of Object.entries(files)) {
	const bytes = `${JSON.stringify(value, null, 2)}\n`;
	await fs.writeFile(`${target}/${name}`, bytes);
	hashes[name] = createHash("sha256").update(bytes).digest("hex");
}
await fs.writeFile(
	`${target}/observations-manifest.json`,
	`${JSON.stringify({ version: "0.1.0", origin: "executed-research-service", sha256: hashes }, null, 2)}\n`,
);
console.log(JSON.stringify({ controls: Object.keys(variants).length, files: hashes }));
