import {
	createConnectorRuntime,
	operatorFileTransport,
	type SourceAuditEvent,
	type SourceFormatProfile,
	type SourcePrincipal,
} from "@shaleyeah/connectors";
import { type AnyConnectorConfiguration, type TaskAssignment, validateContract } from "@shaleyeah/contracts";
import { installedFormats } from "../../src/configuration.js";
import { GeologyService } from "../../src/geology-service.js";

/** The task that names every source of a configuration, as an operator would assign it. */
export function taskFor(config: AnyConnectorConfiguration): TaskAssignment {
	const task = validateContract({
		contractVersion: "0.1.0",
		kind: "task-assignment",
		id: config.scope.taskId,
		revision: config.taskRevision,
		scope: config.scope,
		outcome: "Describe the supplied log and what is missing",
		requiredCapabilities: ["geology.interpret"],
		inputs: config.sources.map(({ evidence: { id, hash } }) => ({
			id,
			revision: hash.value,
			uri: `urn:sha256:${hash.value}`,
		})),
		constraints: ["Use permitted evidence only"],
		status: "assigned",
		workProductRefs: [],
		reviewDecisionRefs: [],
	});
	if (task.kind !== "task-assignment") throw new Error("Fixture task expected");
	return task;
}

interface FixtureOptions {
	formats?: readonly SourceFormatProfile[];
	audit?: (event: SourceAuditEvent) => Promise<void>;
	/** Changed by a test while the service runs. */
	task?: TaskAssignment;
	contentGuard?: (text: string) => Promise<boolean>;
}

/** The real service on the real connector runtime, without the private files of an operator. */
export function geologyService(config: AnyConnectorConfiguration, options: FixtureOptions = {}) {
	const { formats = installedFormats, audit = async () => {}, contentGuard = async () => true } = options;
	const task = options.task ?? taskFor(config);
	const sources = createConnectorRuntime(config, {
		audit,
		formats,
		transports: [operatorFileTransport],
		currentGrant: async () => config.grant,
	});
	return new GeologyService({
		current: async () => ({ task: structuredClone(task), authorityRevision: "a".repeat(64) }),
		sources,
		fetchSource: async ({ id }, who: SourcePrincipal, _use, signal) => sources.fetch(sources.request(id), who, signal),
		contentGuard,
	});
}
