/** A safe refusal: only the code leaves, never a path, a credential or a source value. */
export class ProductionForecastError extends Error {
	constructor(public readonly code: string) {
		super(`Production forecast blocked: ${code}`);
	}
}
export function deny(code: string): never {
	throw new ProductionForecastError(code);
}
