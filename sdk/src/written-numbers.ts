/** Finds numbers in a text that nobody can trace back. An employee writes such a text, and a person decides on it. */

/** Every number, with its sign. A date is one number, and a thousands separator changes no value. */
const numbersIn = (words: string) =>
	new Set(
		words
			.replace(/(\d{4}-\d{2}-\d{2})T[\d:.]+/g, "$1")
			.replaceAll("\u2212", "-")
			.replace(/(?<![\d.,])\d{1,3}(?:,\d{3})+(?![\d,])/g, (number) => number.replaceAll(",", ""))
			.match(/(?:(?<![\p{L}\p{N}])-)?\d+(?:[-.,:/]\d+)*/gu) ?? [],
	);

/** The numbers of `written` that stand nowhere in `known`, each once. */
export function unsupportedNumbers(written: string, known: string): string[] {
	const supported = numbersIn(known);
	return [...numbersIn(written)].filter((number) => !supported.has(number));
}
