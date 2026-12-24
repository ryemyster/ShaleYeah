import { SaxesParser } from "saxes";
import { decodeText, invalid } from "./dataset.js";

export interface XmlEvent {
	type: "open" | "close";
	/** The name without its namespace prefix. */
	name: string;
	attributes: Record<string, string>;
	/** Text directly inside the element, on `close`. */
	text: string;
}
export interface XmlText {
	type: "text";
	text: string;
}
const MAX_DEPTH = 64;
const MAX_TEXT = 134_217_728;
const PIECE = 65_536;

/**
 * Read strict XML as a flat run of elements, a piece at a time, so that a large sheet is never held
 * as millions of objects. A document type is refused, so nothing in a file can
 * define an entity, name another file or make the parser fetch something.
 */
export function xmlEvents(bytes: Uint8Array): Generator<XmlEvent>;
/** The same, with every piece of text in its place between the elements, for a document that people read. */
export function xmlEvents(bytes: Uint8Array, withText: true): Generator<XmlEvent | XmlText>;
export function* xmlEvents(bytes: Uint8Array, withText = false): Generator<XmlEvent | XmlText> {
	let events: (XmlEvent | XmlText)[] = [];
	const open: { name: string; attributes: Record<string, string>; text: string }[] = [];
	const parser = new SaxesParser({ position: false });
	let size = 0;
	parser.on("error", () => invalid("the XML is not well formed"));
	parser.on("doctype", () => invalid("the XML declares a document type"));
	parser.on("opentag", ({ name, attributes }) => {
		const element = {
			name: name.slice(name.indexOf(":") + 1),
			attributes: attributes as Record<string, string>,
			text: "",
		};
		if (open.push(element) > MAX_DEPTH) invalid("the XML is nested too deeply");
		events.push({ ...element, type: "open" });
	});
	const add = (text: string) => {
		size += text.length;
		if (size > MAX_TEXT) invalid("the XML holds too much text");
		const element = open.at(-1);
		if (element) element.text += text;
		if (withText) events.push({ type: "text", text });
	};
	parser.on("text", add);
	parser.on("cdata", add);
	parser.on("closetag", () => {
		const element = open.pop();
		if (element) events.push({ ...element, type: "close" });
	});
	const text = decodeText(bytes).replace(/^\uFEFF/, "");
	for (let at = 0; at < text.length; at += PIECE) {
		parser.write(text.slice(at, at + PIECE));
		yield* events;
		events = [];
	}
	parser.close();
	yield* events;
}

/** The same, for a file whose outermost element must have one of these names. */
export function* xmlEventsOf(bytes: Uint8Array, roots: readonly string[], otherwise: string): Generator<XmlEvent> {
	let root: string | undefined;
	for (const event of xmlEvents(bytes)) {
		root ??= event.name;
		if (!roots.includes(root)) invalid(otherwise);
		yield event;
	}
}
