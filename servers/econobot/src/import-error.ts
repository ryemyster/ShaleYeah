/** Only the code leaves, never a value of the source. */
export class PublicDataError extends Error {
	constructor(public readonly code: string) {
		super(`Import stopped: ${code}`);
	}
}
export function deny(code: string): never {
	throw new PublicDataError(code);
}
export const DECIMAL = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/;
