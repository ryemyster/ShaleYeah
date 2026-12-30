/** Finds a known secret in a text, also where the text writes it in another way. A page of a source or a result must not
 * carry a key past the check as `\u0061` or `%61`. */
const percentDecoded = (value: string) =>
	value.replace(/(?:%[a-fA-F0-9]{2})+/g, (encoded) => Buffer.from(encoded.replaceAll("%", ""), "hex").toString("utf8"));
/** Escapes are read in the text itself, because a repeated key would hide an earlier value after parsing. */
const jsonDecoded = (value: string) =>
	value.replace(/\\(?:u[a-fA-F0-9]{4}|["\\/bfnrt])/g, (escaped) => JSON.parse(`"${escaped}"`) as string);

export function containsSecret(text: string, secret: string): boolean {
	const written = [text, jsonDecoded(text)];
	return written.some((value) => value.includes(secret) || percentDecoded(value).includes(secret));
}
