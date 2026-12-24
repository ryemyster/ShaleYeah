/**
 * One section of the Code of Federal Regulations (CFR), in the XML of the US Government Publishing Office. A
 * regulation is quoted word for word, so a part that plain text cannot show in full is refused, never dropped.
 */
import { invalid } from "./geology/dataset.js";
import { type XmlEvent, type XmlText, xmlEvents } from "./geology/xml.js";
import type { SourceFormatProfile } from "./plugins.js";

export interface CfrSection {
	title: string;
	/** Such as `3162.3-1`. */
	section: string;
	subject: string;
	/** The date of the yearly edition. The text is the law of that day. */
	edition: string;
	/** The regulation, one paragraph on each line. */
	text: string;
	/** What the publisher adds: the history, the authority, and notes such as a later effective date. */
	notes: string;
}
const HEADING = new Set(["SECTNO", "SUBJECT"]);
const PARAGRAPH = new Set(["P", "FP", "HD"]);
const NOTE = new Set(["CITA", "SECAUTH", "EDNOTE", "EFFDNOTP", "CROSSREF", "APPRO"]);
/** Holds paragraphs, marks words as italic, or marks a page of the printed book. */
const PLAIN = new Set(["SECTION", "E", "EXTRACT", "EXAMPLE", "NOTE", "PRTPAGE"]);
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

class Reader {
	private readonly fields = new Map<string, string>();
	private readonly paragraphs: string[] = [];
	private readonly notes: string[] = [];
	private readonly path: string[] = [];
	private readonly inNote: string[] = [];
	private line = "";

	take(event: XmlEvent | XmlText): void {
		if (event.type === "text") this.line += event.text;
		else if (event.type === "open") this.open(event.name);
		else this.close(event);
	}
	private open(name: string): void {
		this.path.push(name);
		if (!this.path.includes("SECTION")) return;
		if (NOTE.has(name)) this.inNote.push(name);
		if (name === "RESERVED") invalid("the section is reserved and has no text");
		if (![HEADING, PARAGRAPH, NOTE, PLAIN].some((names) => names.has(name)))
			invalid("the section holds a table, picture, formula or footnote that text cannot show in full");
		if (name !== "E" && name !== "PRTPAGE") this.endLine();
	}
	private close({ name, text }: XmlEvent): void {
		if (name === "CFRTITLE" || name === "DATE") this.keep(name, text);
		if (HEADING.has(name)) this.keep(name, this.line);
		if (HEADING.has(name)) this.line = "";
		if (this.path.includes("SECTION") && name !== "E" && name !== "PRTPAGE") this.endLine();
		if (this.inNote.at(-1) === name) this.inNote.pop();
		this.path.pop();
		if (!this.path.includes("SECTION")) this.line = "";
	}
	private keep(name: string, text: string): void {
		if (this.fields.has(name)) invalid("the file holds more than one section");
		this.fields.set(name, oneLine(text));
	}
	private endLine(): void {
		const line = oneLine(this.line);
		if (line) (this.inNote.length ? this.notes : this.paragraphs).push(line);
		this.line = "";
	}
	finish(): CfrSection {
		const field = (name: string) => this.fields.get(name) || invalid(`the section has no ${name}`);
		const section = field("SECTNO").replace(/^§\s*/, "");
		const edition = field("DATE");
		if (!/^\d[\w.-]*$/.test(section) || !/^\d{4}-\d{2}-\d{2}$/.test(edition)) invalid("the section is not identified");
		if (!this.paragraphs.length) invalid("the section has no text");
		const [title, subject] = [field("CFRTITLE"), field("SUBJECT")];
		return { title, section, subject, edition, text: this.paragraphs.join("\n"), notes: this.notes.join("\n") };
	}
}

export function readCfrSection(bytes: Uint8Array): CfrSection {
	const reader = new Reader();
	for (const event of xmlEvents(bytes, true)) reader.take(event);
	return reader.finish();
}

export const cfrFormat: SourceFormatProfile = {
	format: "cfr",
	parserRef: { id: "cfr-section", version: "0.1.0" },
	inspect(bytes, source) {
		readCfrSection(bytes);
		if (source.units.length) invalid("a regulation has no units");
		return [];
	},
};
