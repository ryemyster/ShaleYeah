/** Authoring only: what the real service assembles for the evaluation of the employee. No expected text is written by hand. */
import { writeFileSync } from "node:fs";
import {
	measured,
	now,
	type ReportFixture,
	ref,
	reportFixture,
	sharedForecast,
	sharedWork,
	unknown,
	who,
} from "./report.js";

const target = process.argv[2];
if (!target) throw new Error("Provide an output file");
const settings: Record<string, (f: ReportFixture) => object> = {
	current: () => ({}),
	conflict: (f) => {
		f.works.drilling = sharedWork("drilling-engineer", [measured("finding.net-pay", 14, "ft")]);
		return { summary: "The geologist and the drilling engineer state a different net pay." };
	},
	"unknown-value": (f) => {
		f.works.geology = sharedWork("geologist", [unknown("finding.net-pay", "The curve is absent")]);
		return { summary: "Net pay is not known. The return of 12% rests on one assumption." };
	},
	"shared-work": (f) => {
		for (const key of Object.keys(f.works)) delete f.works[key];
		f.works.reservoir = sharedForecast();
		f.requirements.maxEvidenceAgeDays = 730;
		f.requirements.disclosures = ["Public monthly volumes. No reserves are certified"];
		return {
			summary: "One well was modeled for 60 months. The volume is assumed and rests on a declared decline.",
			highlights: [{ sourceId: "evidence.reservoir", findingId: "base.modeled-volume" }],
		};
	},
};
const observed: Record<string, unknown> = {};
for (const [name, change] of Object.entries(settings)) {
	const f = reportFixture();
	const words = { ...f.proposal, ...change(f) };
	f.bind();
	const { work, publication, sourceArtifacts } = await f.service.compose(ref, words, "r1", who);
	observed[name] = { work, publication, sourceArtifacts, evaluatedAt: now.toISOString() };
}
writeFileSync(target, `${JSON.stringify(observed, null, 2)}\n`);
