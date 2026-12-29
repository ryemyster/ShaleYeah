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

/** Where the quote stands in the text, in UTF-8 bytes, and its SHA-256. */
export function locateQuote(text: string, { quote, occurrence }: Quote, refuse: (code: string) => Error) {
	const bytes = wellFormedUtf8(text);
	const wanted = wellFormedUtf8(quote);
	if (!bytes) throw refuse("invalid_source_text");
	if (!wanted) throw refuse("invalid_quote");
	let startByte = bytes.indexOf(wanted);
	for (let index = 0; index < (occurrence ?? 0) && startByte >= 0; index++)
		startByte = bytes.indexOf(wanted, startByte + 1);
	if (startByte < 0) throw refuse("quote_unavailable");
	if (occurrence === undefined && bytes.indexOf(wanted, startByte + 1) >= 0) throw refuse("ambiguous_quote");
	const sha256 = createHash("sha256").update(wanted).digest("hex");
	return { startByte, endByte: startByte + wanted.byteLength, quote, sha256 };
}
