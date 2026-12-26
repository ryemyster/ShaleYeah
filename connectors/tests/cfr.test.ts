import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cfrFormat, readCfrSection } from "../src/index.js";

/** 43 CFR 3162.7-1 of the 2025 edition, unchanged from govinfo.gov. A work of the US Government, in the public domain. */
const real = readFileSync(new URL("./fixtures/cfr-43-3162.7-1.xml", import.meta.url));
const section = (inside: string, title = "43") =>
	Buffer.from(
		`<CFRGRANULE><FDSYS><CFRTITLE>${title}</CFRTITLE><DATE>2025-10-01</DATE></FDSYS><SECTION>${inside}</SECTION></CFRGRANULE>`,
	);
const head = "<SECTNO>§\u20091.2</SECTNO><SUBJECT>Scope.</SUBJECT>";

test("a real section is read word for word, with its edition and history", () => {
	const read = readCfrSection(real);
	assert.deepEqual([read.title, read.section, read.edition], ["43", "3162.7-1", "2025-10-01"]);
	assert.equal(read.subject, "Disposition of production.");
	assert.match(
		read.text,
		/^\(a\) The operator shall put into marketable condition, .* produced from the leased land\.\n\(b\) /,
	);
	assert.match(read.notes, /^\[47 FR 47765, Oct\. 27, 1982\./);
	const words = (text: string) => text.replace(/\s/g, "");
	// Every second piece between angle brackets is a tag.
	const pieces = /<SECTION>.*<\/SECTION>/s.exec(real.toString("utf8"))![0].split(/[<>]/);
	const published = words(pieces.filter((_, index) => index % 2 === 0).join(""));
	assert.equal(words(`§${read.section}${read.subject}${read.text}${read.notes}`), published);
	const parsed = cfrFormat.inspect(real, { units: [] } as never);
	assert.deepEqual(parsed, []);
});

test("words in italics stay where they are in the sentence", () => {
	const { text } = readCfrSection(
		section(`${head}<P>(a) <E T="03">Lease</E> means a <PRTPAGE P="7"/>contract.</P><FP>End.</FP>`),
	);
	assert.equal(text, "(a) Lease means a contract.\nEnd.");
});

test("a later effective date is kept as a note, apart from the law", () => {
	const note = "<EFFDNOTP><HD>Effective Date Note:</HD><P>At 90 FR 1, § 1.2 was amended.</P></EFFDNOTP>";
	const read = readCfrSection(section(`${head}<P>Old text.</P>${note}`));
	assert.deepEqual([read.text, read.notes], ["Old text.", "Effective Date Note:\nAt 90 FR 1, § 1.2 was amended."]);
});

for (const [name, bytes, reason] of [
	["a table", section(`${head}<P>See:</P><GPOTABLE><ROW/></GPOTABLE>`), /table, picture, formula or footnote/],
	["a footnote mark", section(`${head}<P>Ten<SU>1</SU> days.</P>`), /table, picture, formula or footnote/],
	["a reserved section", section("<SECTNO>§ 1.3</SECTNO><RESERVED>[Reserved]</RESERVED>"), /reserved/],
	["no text", section(head), /no text/],
	["two sections", section(`${head}<P>One.</P>${head}<P>Two.</P>`), /more than one section/],
	["no number", section("<SECTNO>Appendix</SECTNO><SUBJECT>X</SUBJECT><P>Text</P>"), /not identified/],
	["no title", section(`${head}<P>One.</P>`, ""), /no CFRTITLE/],
	["a web page", Buffer.from("<html><body>Not found</body></html>"), /no SECTNO/],
] as const)
	test(`${name} is refused, and nothing is left out in silence`, () => {
		assert.throws(() => readCfrSection(bytes), reason);
	});

test("a regulation cannot declare a unit", () => {
	const unit = { field: "text", unit: "words", origin: "operator-declared" };
	assert.throws(() => cfrFormat.inspect(real, { units: [unit] } as never), /no units/);
});
