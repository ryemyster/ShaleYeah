/** Capture an additional real backend regression without changing frozen research labels. */
import fs from "node:fs";
import { developmentFixture, now, ref, who } from "./development.js";

const fixture = developmentFixture();
fixture.plan.options[0].activityIds = ["D", "C", "B", "A"];
fixture.texts.set("plan", JSON.stringify(fixture.plan));
fixture.bind();
const result = await fixture.service.draft(ref, fixture.proposal, "r1", who);
const target = new URL(
	"../../../../evaluations/fixtures/development/observed-reordered-membership.json",
	import.meta.url,
);
fs.writeFileSync(
	target,
	`${JSON.stringify({ work: result.work, development: result.development, sourceArtifacts: result.sourceArtifacts, plan: fixture.plan, corpus: fixture.corpus, policy: fixture.calculationPolicy, evaluatedAt: now.toISOString() }, null, 2)}\n`,
	{ flag: "wx" },
);
