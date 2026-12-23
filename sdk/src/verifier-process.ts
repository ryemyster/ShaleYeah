import { spawn } from "node:child_process";
import { ReviewError } from "./employee-review.js";

/**
 * Run one maintained, installed check and read its JSON answer. There is no shell, the environment
 * holds no keys, and time and output are bounded. Any fault is an error, never a passing answer.
 */
export function runVerifier(
	executable: string,
	args: string[],
	{ name, cwd, input, signal }: { name: string; cwd: string; input?: string; signal?: AbortSignal },
): Promise<unknown> {
	return new Promise((resolve, reject) => {
		const child = spawn(executable, args, {
			cwd,
			env: { LANG: "C.UTF-8", TZ: "UTC" },
			// Without input there is no channel. A check that answers and exits at once would break it, and
			// its good answer would be lost.
			stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
		});
		const output: Buffer[] = [];
		let bytesRead = 0,
			errors = 0,
			settled = false;
		const stop = (code: string) => {
			if (settled) return;
			settled = true;
			child.kill("SIGKILL");
			clearTimeout(timer);
			signal?.removeEventListener("abort", abort);
			reject(new ReviewError(code));
		};
		const abort = () => stop("cancelled");
		const timer = setTimeout(() => stop(`${name}_timeout`), 15000);
		signal?.addEventListener("abort", abort, { once: true });
		child.once("error", () => stop(`${name}_unavailable`));
		child.stdin?.once("error", () => stop(`${name}_unavailable`));
		child.stdout?.on("data", (bytes: Buffer) => {
			if (settled) return;
			bytesRead += bytes.length;
			if (bytesRead > 65536) stop(`${name}_limit`);
			else output.push(bytes);
		});
		child.stderr?.on("data", (bytes: Buffer) => {
			if (settled) return;
			errors += bytes.length;
			if (errors > 16384) stop(`${name}_limit`);
		});
		child.once("close", (code) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			signal?.removeEventListener("abort", abort);
			if (code !== 0) {
				reject(new ReviewError(`${name}_blocked`));
				return;
			}
			try {
				resolve(JSON.parse(Buffer.concat(output).toString("utf8")));
			} catch {
				reject(new ReviewError(`${name}_invalid`));
			}
		});
		child.stdin?.end(input);
	});
}
