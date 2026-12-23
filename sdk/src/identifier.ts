/** One spelling for a name that a model wrote with other capitals or punctuation. */

/**
 * Collapse a natural identifier to a lowercase hyphen-separated slug.
 * "Permian Basin #1A" → "permian-basin-1a"
 */
export function normalizeIdentifier(s: string): string {
	return s
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}
