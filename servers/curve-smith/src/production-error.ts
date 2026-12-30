/** A safe refusal: the code leaves, or in words what the caller may know to correct the call. Never a path, a credential or a source
 * value. */
export class ProductionForecastError extends Error {
	constructor(
		public readonly code: string,
		help?: string,
	) {
		super(help ?? `Production forecast blocked: ${code}`);
	}
}
export function deny(code: string, help?: string): never {
	throw new ProductionForecastError(code, help);
}
