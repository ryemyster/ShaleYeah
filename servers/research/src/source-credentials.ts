/** Scan known credentials without changing the source bytes used by citations. */
export function containsResearchCredential(text: string, credential: string): boolean {
	const percentDecoded = (value: string) =>
		value.replace(/(?:%[a-fA-F0-9]{2})+/g, (encoded) =>
			Buffer.from(encoded.replaceAll("%", ""), "hex").toString("utf8"),
		);
	const matches = (value: string) => value.includes(credential) || percentDecoded(value).includes(credential);
	if (matches(text)) return true;
	// Scan escaped JSON strings even when a repeated key would hide an earlier value after parsing.
	const decoded = text.replace(/\\(?:u[a-fA-F0-9]{4}|["\\/bfnrt])/g, (escaped) => JSON.parse(`"${escaped}"`) as string);
	return matches(decoded);
}
