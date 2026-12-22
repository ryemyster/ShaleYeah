import type { ContractErrorCode } from "@shaleyeah/contracts";

/** A safe failure: only the code leaves; never a path, credential, vendor text or source value. */
export class SourceAccessError extends Error {
	constructor(public readonly code: ContractErrorCode) {
		super(`Source access rejected: ${code}`);
		this.name = "SourceAccessError";
	}
}

/** Thrown by a transport when the source refused the credential. The runtime then asks the
 * sign-in provider for a new one and tries once more. */
export class SourceAuthenticationError extends Error {
	constructor() {
		super("Source refused the credential");
		this.name = "SourceAuthenticationError";
	}
}

export function reject(code: ContractErrorCode): never {
	throw new SourceAccessError(code);
}

export function cancelled(signal?: AbortSignal): void {
	if (signal?.aborted) reject("source_unavailable");
}

/** Settle with the work, or as soon as the signal aborts, even if the work ignores it. */
export async function bounded<T>(run: () => Promise<T>, signal: AbortSignal): Promise<T> {
	cancelled(signal);
	let stop: () => void = () => {};
	const abort = new Promise<never>((_resolve, fail) => {
		stop = () => fail(new SourceAccessError("source_unavailable"));
		signal.addEventListener("abort", stop, { once: true });
	});
	try {
		return await Promise.race([run(), abort]);
	} finally {
		signal.removeEventListener("abort", stop);
	}
}
