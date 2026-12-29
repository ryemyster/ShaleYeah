/** A refusal. `where` says which part is meant, or what is allowed, and never holds a value of a source. */
export class QAError extends Error {
	constructor(
		public readonly code: string,
		where = "",
	) {
		super(`QA blocked: ${code}${where && ` (${where})`}`);
	}
}
export function deny(code: string, where?: string): never {
	throw new QAError(code, where);
}
