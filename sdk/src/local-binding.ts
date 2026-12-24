import type { EmployeeEventContext, EventProducer } from "@shaleyeah/contracts/events";
import { z } from "zod";
import { autonomyConfigSchema, createAutonomyOptions } from "./autonomy-options.js";
import { createJsonlSink, EventEmitter } from "./events.js";
import { createFileModelCredentialResolver } from "./model-provider.js";
import { preparePrivateDirectory } from "./private-json.js";
import { createQualificationGuard } from "./qualification.js";

const file = z.string().min(1).max(4096);
/** An account of this machine that the operator enrolled, and who it is. */
const person = z.object({ uid: z.number().int().nonnegative(), subjectId: z.string().min(1).max(128) }).strict();

/** What the private configuration of every locally run server holds, whatever its role is. A server
 * adds its version, its sources and the limits of its own subject. */
export const localBindingFields = {
	sourceAuthority: z.literal("operator-attested-export"),
	qualification: z.enum(["fixture", "live"]),
	directory: file,
	auditFile: file,
	correlation: z.object({ runId: z.string().min(1).max(128), traceId: z.string().regex(/^[a-f0-9]{32}$/) }).strict(),
	task: z.unknown(),
	connectorConfiguration: z.unknown(),
	sourceOperations: z
		.array(z.enum(["read", "export"]))
		.min(1)
		.max(2),
	localOperator: person,
	sensitiveFiles: z.array(file).max(32),
	maxSourceAgeSeconds: z.number().int().min(1).max(31536000),
	review: z
		.object({
			policy: z.unknown(),
			localReviewer: person,
			qualificationConfigFile: file.optional(),
			autonomy: autonomyConfigSchema.optional(),
		})
		.strict()
		.optional(),
};

/** The files behind a review, which may not change while a server runs. Who owns the approval policies may
 * change, as the policy itself may. */
export function reviewFiles(review: z.infer<typeof localBindingFields.review>) {
	if (!review) return null;
	const { qualificationConfigFile = null, autonomy } = review;
	const { stopFile = null, scorecardConfigFile = null, notifyFile = null } = autonomy ?? {};
	return { qualificationConfigFile, stopFile, scorecardConfigFile, notifyFile };
}

/** What the review of a locally run server takes from its private configuration. `current` reads it again, so
 * that a changed policy or owner counts at once. */
export function localReviewOptions<Review extends NonNullable<z.infer<typeof localBindingFields.review>>>(
	{ autonomy, qualificationConfigFile }: Review,
	current: () => Promise<{ review?: Review }>,
) {
	return {
		autonomy: createAutonomyOptions(autonomy, async () => (await current()).review?.autonomy?.ownerIds ?? []),
		currentPolicy: async () => (await current()).review?.policy,
		qualificationGuard: qualificationConfigFile ? createQualificationGuard(qualificationConfigFile) : undefined,
	};
}

export interface LocalRecordOptions {
	directory: string;
	auditFile: string;
	producer: EventProducer;
	context: EmployeeEventContext;
	/** The files whose content may never appear in a record or a source. Asked again for every check. */
	sensitiveFiles: () => Promise<readonly string[]>;
	clock?: () => Date;
}

/** Open a server's private state folder and its audit file, and the check that keeps secrets out of
 * what it reads and returns. */
export async function openLocalRecords(options: LocalRecordOptions) {
	const { directory, auditFile, producer, context, sensitiveFiles, clock } = options;
	await preparePrivateDirectory(directory);
	const { customerId, employeeId } = context.scope;
	const owner = { customerId, employeeId };
	const resolve = createFileModelCredentialResolver(owner);
	const secrets = async () =>
		Promise.all((await sensitiveFiles()).map((name) => resolve(owner, `file:${name}`, "synthesis")));
	const emitter = new EventEmitter({
		context,
		producer,
		sink: createJsonlSink(auditFile),
		required: true,
		sensitiveValues: await secrets(),
		clock: clock && (() => clock().toISOString()),
	});
	const contentGuard = async (text: string) =>
		!/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text) &&
		(await secrets()).every((secret) => !text.includes(secret));
	return { emitter, contentGuard };
}
