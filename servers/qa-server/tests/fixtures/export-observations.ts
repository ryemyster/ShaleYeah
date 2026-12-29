/** Authoring only: what the real service observes for the evaluation of the employee. No verdict is written by hand. */
import { writeFileSync } from "node:fs";
import { depthRule, now, PUBLISHED, type QAFixture, qaFixture, ref, WELLS, who } from "./qa.js";

const target = process.argv[2];
if (!target) throw new Error("Provide an output file");
const settings: Record<string, (f: QAFixture) => void> = {
	pass: (f) => {
		f.profile.rules[1].expectedUnit = "ft";
	},
	failure: () => {},
	"missing-reference": (f) => {
		f.profile.rules = [{ ...f.profile.rules[2], referenceSourceId: "evidence.absent" }];
	},
	"public-record": (f) => {
		f.profile.rules = [depthRule];
		f.addTable(WELLS);
		f.addTable(PUBLISHED);
	},
};
const observed: Record<string, unknown> = {};
for (const [name, change] of Object.entries(settings)) {
	const f = qaFixture();
	try {
		change(f);
		f.settle();
		f.bind();
		await f.service.run(ref, who);
		observed[name] = { ...(await f.service.draft(ref, f.proposal, "r1", who)), evaluatedAt: now.toISOString() };
	} finally {
		f.close();
	}
}
writeFileSync(target, `${JSON.stringify(observed, null, 2)}\n`);
