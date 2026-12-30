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

/** The numbers of `written` that no measured value in `known` gives, also not rounded or in percent. A date or a name with digits has to
 * stand there as it is. */
export function unmeasuredNumbers(written: string, known: string): string[] {
	const measured = [...numbersIn(known)].map(Number).filter(Number.isFinite);
	return unsupportedNumbers(written, known).filter((number) => {
		if (!/^-?\d+(?:\.\d+)?$/.test(number)) return true;
		const half = 0.5 / 10 ** (number.split(".")[1]?.length ?? 0) + Number.EPSILON;
		// 0.12 is a rounded 0.117, and 3 is no rounded 3.4: one digit alone may lie far from the value.
		const rounded = /\.\d/.test(number) && number.replace(/^[-0.]+|\./g, "").length > 1;
		const gives = (value: number) =>
			Math.abs(Number(number) - value) <= (rounded ? half : Math.min(half, Math.abs(value) * 0.02));
		return !measured.some((value) => gives(value) || gives(value * 100));
	});
}

/** The numbers of `written` that stand nowhere in `known`, each once. */
export function unsupportedNumbers(written: string, known: string): string[] {
	const supported = numbersIn(known);
	return [...numbersIn(written)].filter((number) => !supported.has(number));
}
