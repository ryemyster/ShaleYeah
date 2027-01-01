import assert from "node:assert/strict";
import { test } from "node:test";
import { titleEmployeeTools } from "../src/employee-tools.js";
import { ref, titleFixture, who, written } from "./fixtures/title.js";

type Refused = { success: boolean; error: string; blocker: { code: string } };

function title(change: (f: ReturnType<typeof titleFixture>) => void = () => {}) {
	const f = titleFixture();
	change(f);
	for (const [name, value] of [
		["examination", f.examination],
		["corpus", f.corpus],
		["policy", f.calculationPolicy],
	] as const)
		f.texts.set(name, JSON.stringify(value));
	f.bind();
	const tools = titleEmployeeTools({ service: f.service, localPrincipal: who });
	const run = async (name: string, args: object = {}) => {
		const tool = tools.find((item) => item.name === name);
		assert.ok(tool, name);
		return tool.handler(tool.inputSchema.parse({ taskRef: ref, ...args }));
	};
	return { f, run, view: async (name: string) => (await run(name)).analysis };
}

test("each share stands beside the name of its holder, by kind of interest and depth", async () => {
	const { view } = title((f) => f.addPublicRecord());
	const shown = await view("examine_ownership");
	assert.deepEqual(shown.recordTitle, [
		"From the surface down to 9,000 ft: only Élodie 🛢 LLC 1/1",
		"Below 9,000 ft, down to 18,000 ft: only Élodie 🛢 LLC 1/1",
	]);
	// One list. Beside a second one of who may drill, without the shares, answers left the shares out.
	assert.deepEqual(shown.operatingRightsToDrill, [
		"From the surface down to 9,000 ft: Élodie 🛢 LLC 1/2 and Cobalt Example LLC 1/2",
		"Below 9,000 ft, down to 18,000 ft: only Élodie 🛢 LLC 1/1",
	]);
	// With party.b alone, the net revenue of Cobalt was given to Cedar in half of the answers.
	assert.deepEqual(shown.netRevenue, [
		"Cobalt Example LLC, from the surface down to 9,000 ft: 5/16 of the whole is left after the supplied royalties",
	]);
	assert.doesNotMatch(JSON.stringify({ ...shown, sourceArtifacts: [] }), /party\.[abc]|instrumentRef/);
	assert.equal(shown.asOf, "2026-01-15");
	assert.equal(shown.exceptions, "none");
});

test("a holder of less than the whole is not called the only one", async () => {
	const { view } = title((f) => {
		const deep = f.corpus.documents[0].openingPositions.find(
			({ interestKind }: { interestKind: string }) => interestKind === "record-title",
		);
		deep.share = "1/2";
	});
	const shown = await view("examine_ownership");
	assert.equal(shown.recordTitle[0], "From the surface down to 9,000 ft: Élodie 🛢 LLC 1/2");
	assert.match(JSON.stringify(shown.exceptions), /The rest has an unknown holder/);
});

test("a published table stands beside the shares, and proves none", async () => {
	const { view } = title((f) => f.addPublicRecord());
	const { published } = await view("examine_ownership");
	assert.equal(published.length, 1);
	assert.equal(published[0].source, "evidence.lease-owners");
	const [cobalt, cedar] = published[0].rows;
	assert.match(cobalt.published, /Cobalt Example, LLC.*ASSIGNMENT_PCT 62\.5 percent/);
	assert.equal(cobalt.theSameNameHere, "operating rights 1/2 from the surface down to 9,000 ft");
	assert.equal(cedar.theSameNameHere, "no share");
	// A model called the table wrong, or the share.
	assert.match(published[0].whichOneIsRight, /^It is unknown which one is right.*nobody has examined why they differ/);
	assert.match(published[0].whichOneIsRight, /proves no share and changes none$/);
	assert.equal((await title().view("examine_ownership")).published, "none");
});

test("a burden says what it is a part of", async () => {
	const { burdens, netRevenue, forAnotherRoyalty } = await title().view("check_burdens");
	// 1/4 of the working interest and 1/8 of the whole were taken for each other.
	assert.deepEqual(burdens, [
		"Royalty of 1/4 of the working interest, from the surface down to 9,000 ft (instrument.burdens, section royalty). Cobalt Example LLC bears it",
		"Overriding royalty of 1/16 of the whole, from the surface down to 9,000 ft (instrument.burdens, section orri). Cobalt Example LLC bears it",
	]);
	assert.equal(netRevenue.length, 1);
	// With "1/2, less 1/8 and less 1/16" here, half of the answers calculated a share for another royalty.
	assert.doesNotMatch(netRevenue[0], /less|minus/);
	assert.match(forAnotherRoyalty, /^It is unknown what another royalty would leave.*has to supply an instrument/);
	const unknown = title((f) => {
		f.corpus.documents[2].burdens[0].basis = null;
	});
	const open = await unknown.view("check_burdens");
	assert.match(open.burdens[0], /^Royalty of 1\/4, and the instrument does not say of what, from the surface/);
	assert.match(open.netRevenue, /^none\. The exceptions say why/);
	assert.match(
		open.exceptions[0],
		/does not say what the burden is a share of \(unknown_burden_basis\)\. Cobalt Example LLC/,
	);
});

test("nobody knows whether the chain is complete, and the operator's own list has no gap", async () => {
	const shown = await title().view("trace_chain_of_title");
	// A single word such as "Unknown" became "it is not complete". A whole sentence in the words of the question is repeated.
	assert.equal(
		shown.isItComplete,
		"It is unknown whether the chain of title is complete. Every instrument that the operator requires is here, and nobody has searched the public records for others",
	);
	assert.deepEqual(shown.instruments, [
		"instrument.opening, recording FICTION-000, effective 2025-01-01, recorded 2025-01-02. It is the first one",
		"instrument.transfer, recording FICTION-001, effective 2025-01-01, recorded 2025-01-02. It follows instrument.opening",
		"instrument.burdens, recording FICTION-002, effective 2025-01-01, recorded 2025-01-02. It follows instrument.transfer",
	]);
	assert.deepEqual(shown.transfers, [
		"Élodie 🛢 LLC to Cobalt Example LLC: 1/2 of what the grantor held, operating rights, from the surface down to 9,000 ft (instrument.transfer, section transfer)",
	]);
	const gap = title((f) => {
		f.corpus.documents.splice(1, 1);
	});
	const open = await gap.view("trace_chain_of_title");
	// The last one follows the missing one.
	assert.equal(
		open.isItComplete,
		"No. The operator requires these instruments, and they are missing or do not count: instrument.transfer, instrument.burdens",
	);
	assert.ok(open.exceptions.some((words: string) => /was not supplied.*missing_instrument/.test(words)));
	assert.match(open.exceptionsMean, /shares can still change/);
});

test("a lease begins with the answer that nobody knows whether it runs, and not with its term", async () => {
	const shown = await title().view("analyze_lease");
	assert.deepEqual(shown.leases, [
		{
			lease: "lease.L",
			doesItStillRun:
				"It is unknown whether the lease still runs. Its primary term ends on 2027-01-01. On 2026-01-15, the day of the examination, it had not ended. Nobody has examined whether the lease is valid or in force, or what happened after that day",
			holding: "Unknown. The operator has reported nothing about production or anything else that holds the lease",
			from: "instrument.opening, section lease",
		},
	]);
	// A term that had not ended became "yes", "in effect", and once "it had already ended".
	assert.deepEqual(Object.keys(shown.leases[0]).slice(0, 2), ["lease", "doesItStillRun"]);
	const ended = title((f) => {
		f.examination.asOfDate = "2027-02-01";
	});
	const [lease] = (await ended.view("analyze_lease")).leases;
	assert.match(lease.doesItStillRun, /primary term ended on 2027-01-01\. The day of the examination is 2027-02-01\./);
});

test("the inputs hold what a packet needs: the questions, the instruments, and the words to quote", async () => {
	const { f, view } = title();
	const shown = await view("read_title_inputs");
	assert.deepEqual(shown.questions[0], {
		questionId: "ownership",
		asks: "Reconcile supplied holdings and explicit share bases.",
	});
	assert.deepEqual(shown.instruments[1], {
		instrumentId: "instrument.transfer",
		revision: "r1",
		recording: "FICTION-001",
		required: "yes",
		sections: [{ sectionId: "transfer", text: f.corpus.documents[1].sections[0].text }],
	});
	assert.match(shown.aPacketNeeds, /each questionId.*each required instrument/);
	const long = title((g) => {
		g.corpus.documents[1].sections[0].text += " ".repeat(10) + "x".repeat(900);
	});
	const { sections } = (await long.view("read_title_inputs")).instruments[1];
	assert.match(sections[0].text, /^\d+ characters\. Read them with read_title_instrument/);
});

test("a wrong instrument, section, question or quote is answered with the right ones", async () => {
	const { f, run } = title();
	const draft = async (change: (packet: ReturnType<typeof written>) => void): Promise<Refused> => {
		const packet = written(f.proposal);
		change(packet);
		return run("draft_title_packet", { ...packet, revision: "r3" });
	};
	const wrongName = await draft(({ observations }) => {
		observations[1].citations[0].instrumentRef = { id: "doc.lease.agreement", revision: "r1" };
	});
	// After "instrument_unavailable" a model told the person that the operator had not supplied it.
	assert.equal(wrongName.blocker.code, "wrong_instrument_name");
	assert.match(wrongName.error, /^observation 2, citation 1: /);
	assert.match(wrongName.error, /instrument\.opening \(opening, lease\); instrument\.transfer \(transfer\)/);
	const wrongQuestion = await draft(({ observations }) => {
		observations[0].questionId = "shares";
	});
	assert.equal(wrongQuestion.blocker.code, "wrong_question_name");
	assert.match(wrongQuestion.error, /ownership, chain, burdens, lease/);
	const wrongWords = await draft(({ observations }) => {
		observations[3].citations[0].quote = "The lease is valid";
	});
	assert.equal(wrongWords.blocker.code, "quote_unavailable");
	assert.match(
		wrongWords.error,
		/^observation 4, citation 1: .*section lease of instrument\.opening.*read_title_inputs/,
	);
	// A refusal does not pass the content guard, so it never holds words of a source.
	assert.ok(!wrongWords.error.includes("primary term ending"));
});

test("a packet without a title is named after its tract, and not after one of its questions", async () => {
	const { f, run } = title();
	const { observations } = written(f.proposal);
	const { analysis } = await run("draft_title_packet", { observations, revision: "r5" });
	assert.equal(analysis.title.title, `Title packet for ${f.examination.tractRef.id}`);
	const named = await run("draft_title_packet", { title: "Deep rights", observations, revision: "r5" });
	assert.equal(named.analysis.title.title, "Deep rights");
});

test("a revision may be left out where only one was supplied, and the packet holds the exact one", async () => {
	const { f, run } = title();
	const { title: name, observations } = written(f.proposal);
	const without = observations.map((item) => ({
		...item,
		citations: item.citations.map(({ instrumentRef: { id }, ...rest }) => ({ ...rest, instrumentRef: { id } })),
	}));
	const { analysis } = await run("draft_title_packet", { title: name, observations: without, revision: "r4" });
	assert.deepEqual(analysis.title.observations[0].citations[0].instrumentRef, {
		id: "instrument.opening",
		revision: "r1",
	});
	const twice = title((g) => {
		const [first] = g.corpus.documents;
		g.corpus.documents.push({ ...structuredClone(first), instrumentRef: { id: "instrument.opening", revision: "r2" } });
	});
	const refused = await twice.run("draft_title_packet", { title: name, observations: without, revision: "r4" });
	assert.match(refused.error, /instrument\.opening r1 .*instrument\.opening r2/);
});
