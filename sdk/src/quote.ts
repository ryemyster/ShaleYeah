/** Finds the exact words that somebody quotes, so that a model never counts bytes or computes a hash itself. */
import { createHash } from "node:crypto";
import { z } from "zod";

/** What a caller selects, beside the document and its section. */
export const quoteFields = {
	quote: z.string().min(1).max(8192),
	/** Which one, counted from zero, when the words appear more than once. */
	occurrence: z.number().int().min(0).max(4096).optional(),
};
type Quote = z.infer<z.ZodObject<typeof quoteFields>>;

/** The bytes of a text, or undefined if it holds half a character. Turning that into UTF-8 would put a replacement
 * character in its place, and a quote of that character would then seem to stand in the source. */
export function wellFormedUtf8(text: string): Buffer | undefined {
	const bytes = Buffer.from(text, "utf8");
	return bytes.toString("utf8") === text ? bytes : undefined;
}

/** Every place where the words stand. If they stand nowhere exactly like this, only the white space between them may
 * differ: a caller often writes a line break as a space. Each place holds the text as the source has it. */
function placesOf(text: string, quote: string): { index: number; found: string }[] {
	const exact = [];
	for (let index = text.indexOf(quote); index >= 0; index = text.indexOf(quote, index + 1))
		exact.push({ index, found: quote });
	const words = quote.split(/\s+/).filter(Boolean);
	if (exact.length || !words.length) return exact;
	const pattern = words.map((word) => word.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&")).join("\\s+");
	return [...text.matchAll(new RegExp(pattern, "g"))].map(({ index, 0: found }) => ({ index, found }));
}

/** Where the quote stands in the text, in UTF-8 bytes, and its SHA-256. The quote that it returns is the source's own. */
export function locateQuote(text: string, { quote, occurrence }: Quote, refuse: (code: string) => Error) {
	if (!wellFormedUtf8(text)) throw refuse("invalid_source_text");
	if (!wellFormedUtf8(quote)) throw refuse("invalid_quote");
	const places = placesOf(text, quote);
	const place = places[occurrence ?? 0];
	if (!place) throw refuse("quote_unavailable");
	if (occurrence === undefined && places.length > 1) throw refuse("ambiguous_quote");
	const startByte = Buffer.byteLength(text.slice(0, place.index));
	const sha256 = createHash("sha256").update(place.found).digest("hex");
	return { startByte, endByte: startByte + Buffer.byteLength(place.found), quote: place.found, sha256 };
}
