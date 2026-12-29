import { constants } from "node:fs";
import fs from "node:fs/promises";
import type { EmployeeReviewWorkflow, ReviewPrincipal } from "./employee-review.js";
import { readPrivateText } from "./private-json.js";

const USAGE = `Commands of the enrolled reviewer:
  inspect REVIEW_ID NEW_FILE                    Write the complete packet to a new private file
  decide REVIEW_ID PACKET_DIGEST approve|reject|request_changes REASON_FILE [MEASUREMENTS_FILE]
  share REVIEW_ID EMPLOYEE_ID NEW_FILE          Give saved work to one other employee, without its sources
  outcomes NEW_FILE                             Export what happened to every review of the task
  autonomy POLICY_FILE                          Replace the owner's approval policies
  later                                         Show what a policy approved
  purge                                         Erase packets whose retention ended`;

/** A new private file. It never replaces one, because a packet may already rest on it. */
async function writeNew(file: string, value: unknown): Promise<void> {
	const { O_WRONLY, O_CREAT, O_EXCL, O_NOFOLLOW } = constants;
	const handle = await fs.open(file, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600);
	try {
		await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`);
		await handle.sync();
	} finally {
		await handle.close();
	}
}

/** The reason as plain text, or as JSON that can hold what the reviewer measured. */
async function readReason(file: string, measurementsFile?: string) {
	const text = (await readPrivateText(file, 4096)).trim();
	const extra = measurementsFile ? JSON.parse(await readPrivateText(measurementsFile, 4096)) : {};
	if (!text.startsWith("{")) return { reason: text, measurements: extra };
	const { reason, ...measurements } = JSON.parse(text) as Record<string, unknown>;
	const allowed = ["humanReviewSeconds", "corrections"];
	if (typeof reason !== "string" || Object.keys(measurements).some((name) => !allowed.includes(name)))
		throw new Error("Invalid reason file");
	return { reason, measurements: { ...measurements, ...extra } };
}

export interface ReviewCommandOptions {
	/** Opens the server's private configuration. Only this knows whose review it is. */
	open: () => Promise<{ workflow: EmployeeReviewWorkflow; reviewer: ReviewPrincipal; close: () => void }>;
	print?: (text: string) => void;
}

type Opened = Awaited<ReturnType<ReviewCommandOptions["open"]>>;
type Command = (opened: Opened, args: string[]) => Promise<unknown>;
const COMMANDS: Record<string, { args: [least: number, most: number]; run: Command }> = {
	inspect: {
		args: [2, 2],
		run: async ({ workflow, reviewer }, [reviewId, file]) => {
			const packet = await workflow.inspect(reviewId, reviewer);
			await writeNew(file, packet);
			return { reviewId: packet.reviewId, packetDigest: packet.packetDigest, state: packet.state };
		},
	},
	decide: {
		args: [4, 5],
		run: async ({ workflow, reviewer }, [reviewId, digest, choice, reasonFile, measurementsFile]) => {
			const { reason, measurements } = await readReason(reasonFile, measurementsFile);
			// The workflow checks the choice, like everything else that comes from outside.
			const decision = choice as Parameters<typeof workflow.decide>[2];
			const result = await workflow.decide(reviewId, digest, decision, reason, reviewer, measurements);
			return { reviewId: result.reviewId, state: result.state };
		},
	},
	share: {
		args: [3, 3],
		run: async ({ workflow, reviewer }, [reviewId, employeeId, file]) => {
			const { work, approvedBy, ...shared } = await workflow.share(reviewId, employeeId, reviewer);
			await writeNew(file, { ...shared, approvedBy, work });
			return { reviewId, employeeId, workRef: work.artifact, approvedBy };
		},
	},
	outcomes: {
		args: [1, 1],
		run: async ({ workflow, reviewer }, [file]) => {
			const outcomes = await workflow.outcomes(reviewer);
			await writeNew(file, outcomes);
			return { reviews: outcomes.reviews.length };
		},
	},
	autonomy: {
		args: [1, 1],
		run: async ({ workflow, reviewer }, [file]) =>
			workflow.setAutonomy(JSON.parse(await readPrivateText(file, 65_536)), reviewer),
	},
	later: { args: [0, 0], run: ({ workflow, reviewer }) => workflow.reviewLater(reviewer) },
	purge: {
		args: [0, 0],
		run: async ({ workflow, reviewer }) => ({ purged: await workflow.purgeExpired(reviewer) }),
	},
};

/** The command line of the enrolled person who reviews an employee's work on this machine. It is never a
 * tool of the employee and never a public route. Returns the exit code. */
export async function runReviewCommand(argv: readonly string[], options: ReviewCommandOptions): Promise<number> {
	const print = options.print ?? console.log;
	const [name = "", ...args] = argv;
	const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
	if (!command || args.length < command.args[0] || args.length > command.args[1]) {
		console.error(USAGE);
		return 1;
	}
	let opened: Opened | undefined;
	try {
		opened = await options.open();
		print(JSON.stringify(await command.run(opened, args)));
		return 0;
	} catch (error) {
		const code = (error as { code?: unknown }).code;
		const reason = typeof code === "string" && /^[a-z_]{1,64}$/.test(code) ? code : "configuration";
		console.error(`Human review blocked: ${reason}. Check your private configuration, the exact packet digest,`);
		console.error("the current source rights and the installed qualification.");
		return 1;
	} finally {
		opened?.close();
	}
}
