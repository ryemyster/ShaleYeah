import assert from "node:assert/strict";
import {
	closeSync,
	fstatSync,
	mkdtempSync,
	openSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { type EmployeeReviewWorkflow, recalledOwnFindings } from "../src/employee-review.js";
import { runReviewCommand } from "../src/review-command.js";

const reviewer = { subjectId: "human", customerId: "c", employeeId: "e", scopes: ["review"] };

function person(t: TestContext) {
	const root = realpathSync(mkdtempSync(path.join(tmpdir(), "employee-review-command-")));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const calls: unknown[][] = [];
	const printed: string[] = [];
	let closed = 0;
	const record =
		(name: string, result: unknown) =>
		async (...args: unknown[]) => {
			calls.push([name, ...args]);
			return result;
		};
	const packet = { reviewId: "r-1", packetDigest: "d", state: "awaiting-review", packet: { work: "private" } };
	const workflow = {
		inspect: record("inspect", packet),
		decide: record("decide", { reviewId: "r-1", state: "approved", grantId: "secret-grant" }),
		share: record("share", { approvedBy: "person", work: { artifact: { id: "work.one" } }, decision: "private" }),
		outcomes: record("outcomes", { reviews: [1, 2] }),
		setAutonomy: record("setAutonomy", { policies: 1 }),
		reviewLater: record("reviewLater", []),
		purgeExpired: record("purgeExpired", 3),
	} as unknown as EmployeeReviewWorkflow;
	const file = (name: string, content: string, mode = 0o600) => {
		writeFileSync(path.join(root, name), content, { mode });
		return path.join(root, name);
	};
	const run = (...argv: string[]) =>
		runReviewCommand(argv, {
			open: async () => ({ workflow, reviewer, close: () => void closed++ }),
			print: (text) => void printed.push(text),
		});
	return { root, calls, printed, file, run, closed: () => closed };
}

test("the packet goes to a new private file, and only its identity is shown", async (t) => {
	const p = person(t);
	const target = path.join(p.root, "packet.json");
	assert.equal(await p.run("inspect", "r-1", target), 0);
	const written = openSync(target, "r");
	assert.equal(fstatSync(written).mode & 0o777, 0o600);
	assert.match(readFileSync(written, "utf8"), /private/);
	closeSync(written);
	assert.ok(!p.printed.join().includes("private"));
	assert.equal(await p.run("inspect", "r-1", target), 1, "an existing file is never replaced");
	assert.equal(await p.run("outcomes", path.join(p.root, "outcomes.json")), 0);
	assert.deepEqual(JSON.parse(p.printed[1]), { reviews: 2 });
	assert.equal(p.closed(), 3, "the configuration is closed, also after a failure");
});

test("shared work goes to a new private file for one named employee", async (t) => {
	const p = person(t);
	const target = path.join(p.root, "shared.json");
	assert.equal(await p.run("share", "r-1", "reporter", target), 0);
	assert.deepEqual(p.calls[0], ["share", "r-1", "reporter", reviewer]);
	assert.match(readFileSync(target, "utf8"), /private/);
	assert.ok(!p.printed.join().includes("private"));
	assert.equal(await p.run("share", "r-1", target), 1, "without a recipient nothing is shared");
});

test("a reason is plain text or JSON, with what the reviewer measured", async (t) => {
	const p = person(t);
	const decide = (...rest: string[]) => p.run("decide", "r-1", "d", "approve", ...rest);
	assert.equal(await decide(p.file("plain", "Looks right\n")), 0);
	assert.equal(await decide(p.file("plain2", "Looks right"), p.file("m", '{"humanReviewSeconds":60}')), 0);
	assert.equal(await decide(p.file("json", '{"reason":"Looks right","corrections":2}')), 0);
	const measured = p.calls.map((call) => [call[4], call[6]]);
	assert.deepEqual(measured, [
		["Looks right", {}],
		["Looks right", { humanReviewSeconds: 60 }],
		["Looks right", { corrections: 2 }],
	]);
	assert.ok(!p.printed.join().includes("secret-grant"));
	for (const bad of [p.file("extra", '{"reason":"x","approve":true}'), p.file("open", "Looks right", 0o644)])
		assert.equal(await decide(bad), 1);
	assert.equal(p.calls.length, 3, "nothing was decided");
});

test("the other commands do one thing each, and anything else shows the help", async (t) => {
	const p = person(t);
	assert.equal(await p.run("autonomy", p.file("policy", '{"policies":[]}')), 0);
	assert.equal(await p.run("later"), 0);
	assert.equal(await p.run("purge"), 0);
	assert.deepEqual(p.printed, ['{"policies":1}', "[]", '{"purged":3}']);
	for (const wrong of [[], ["approve"], ["toString"], ["later", "now"], ["decide", "r-1"]])
		assert.equal(await p.run(...wrong), 1);
	assert.equal(p.calls.length, 3);
});

test("only the employee's own earlier findings may be recalled for a review", () => {
	const work = { scope: { employeeId: "reservoir-engineer" } } as never;
	const recalled = (...employees: string[]) =>
		({ sharedKnowledge: employees.map((employeeId) => ({ origin: { employeeId } })) }) as never;
	assert.equal(recalledOwnFindings(recalled(), work), true);
	assert.equal(recalledOwnFindings(recalled("reservoir-engineer"), work), true);
	assert.equal(recalledOwnFindings(recalled("reservoir-engineer", "geologist"), work), false);
});
