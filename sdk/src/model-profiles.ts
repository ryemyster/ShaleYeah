/**
 * Trusted model configuration: which model runs a role, and where (#816).
 *
 * Profile 0.1.0 covers the two direct vendor APIs. Profile 0.2.0 adds customer-cloud and
 * OpenAI-compatible endpoints, and records where inference runs (`residency`) and how the
 * endpoint is trusted (`trust`). The rules match `shaleyeah_employee.model_profiles`; both
 * are tested against contracts/fixtures/model-profile-parity.json.
 */
import { BlockList, isIPv4, isIPv6 } from "node:net";
import { z } from "zod";

const messages = {
	configuration: "Invalid model provider configuration",
	credential: "Model credential unavailable",
	owner: "Model owner scope forbidden",
	capability: "Unsupported model capability",
	budget: "Model request budget exhausted",
	input: "Invalid or oversized model input",
	output: "Invalid model output schema or secret reflection",
	timeout: "Model request timeout",
	cancelled: "Model request cancelled",
	provider: "Model provider unavailable",
} as const;

/** Errors deliberately carry no vendor payload, credential reference, or raw cause. */
export class ModelProviderError extends Error {
	constructor(readonly code: keyof typeof messages) {
		super(messages[code]);
		this.name = "ModelProviderError";
	}
}

const identifier = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[a-zA-Z0-9_.:/-]+$/);
export const ownerSchema = z.strictObject({ customerId: identifier, employeeId: identifier });
const credentialRef = z
	.string()
	.max(512)
	.regex(/^(secret|file|identity):[^\s]+$/);
const absoluteFile = z
	.string()
	.max(1024)
	.refine((value) => value.startsWith("/") && !value.split("/").includes(".."))
	.nullable();

const common = {
	id: identifier,
	revision: identifier,
	purpose: z.enum(["agent", "synthesis", "judge"]),
	owner: ownerSchema,
	model: identifier.refine((value) => !value.toLowerCase().includes("latest")),
	modelRevision: identifier,
	endpoint: z.string().max(512),
	capabilities: z.strictObject({ toolUse: z.boolean(), structuredOutput: z.boolean() }),
	limits: z.strictObject({
		timeoutMs: z.number().int().min(1).max(120_000),
		maxAttempts: z.number().int().min(1).max(3),
		maxOutputTokens: z.number().int().min(1).max(16_384),
		maxRequests: z.number().int().min(1).max(100),
		maxInputChars: z.number().int().min(1).max(262_144),
	}),
};
const trustSchema = z.strictObject({
	network: z.enum(["public", "private", "loopback"]),
	caFile: absoluteFile,
	clientCertificateFile: absoluteFile,
	clientKeyFile: absoluteFile,
});
const residencySchema = z.enum(["vendor-hosted", "customer-cloud", "on-premises"]);
const profileV1 = z.strictObject({
	version: z.literal("0.1.0"),
	...common,
	provider: z.enum(["gemini", "anthropic"]),
	credentialRef,
});
const profileV2 = z.strictObject({
	version: z.literal("0.2.0"),
	...common,
	provider: z.enum([
		"gemini",
		"anthropic",
		"vertex-gemini",
		"vertex-anthropic",
		"bedrock-anthropic",
		"foundry-anthropic",
		"openai-compatible",
	]),
	credentialRef: credentialRef.nullable(),
	deployment: z.strictObject({
		project: z
			.string()
			.regex(/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/)
			.nullable(),
		region: z
			.string()
			.regex(/^[a-z][a-z0-9-]{1,40}$/)
			.nullable(),
		apiVersion: z
			.string()
			.regex(/^[A-Za-z0-9.-]{1,32}$/)
			.nullable(),
		maxTokensField: z.enum(["max_tokens", "max_completion_tokens"]),
	}),
	residency: residencySchema,
	trust: trustSchema,
});

export type ModelProfileV1 = z.infer<typeof profileV1>;
export type ModelProfileV2 = z.infer<typeof profileV2>;
export type ModelProfile = ModelProfileV1 | ModelProfileV2;
export type ModelOwner = z.infer<typeof ownerSchema>;
export type ModelTrust = z.infer<typeof trustSchema>;
type Network = ModelTrust["network"];

const ORIGINS = { gemini: "https://generativelanguage.googleapis.com", anthropic: "https://api.anthropic.com" };

function blockList(...networks: [string, number, "ipv4" | "ipv6"][]): BlockList {
	const list = new BlockList();
	for (const [address, prefix, type] of networks) list.addSubnet(address, prefix, type);
	return list;
}
const LOOPBACK = blockList(["127.0.0.0", 8, "ipv4"], ["::1", 128, "ipv6"]);
const PRIVATE = blockList(
	["10.0.0.0", 8, "ipv4"],
	["172.16.0.0", 12, "ipv4"],
	["192.168.0.0", 16, "ipv4"],
	["100.64.0.0", 10, "ipv4"],
	["fc00::", 7, "ipv6"],
);
// Never a model server: cloud metadata services, unspecified, multicast and mapped addresses.
// One list per address type: Node also matches IPv4 addresses against mapped IPv6 ranges.
const FORBIDDEN = {
	ipv4: blockList(["0.0.0.0", 8, "ipv4"], ["169.254.0.0", 16, "ipv4"], ["224.0.0.0", 3, "ipv4"]),
	ipv6: blockList(["::", 128, "ipv6"], ["::ffff:0:0", 96, "ipv6"], ["fe80::", 10, "ipv6"], ["ff00::", 8, "ipv6"]),
};

function required(condition: unknown): asserts condition {
	if (!condition) throw new ModelProviderError("configuration");
}

function addressNetwork(address: string, type: "ipv4" | "ipv6"): Network {
	required(!FORBIDDEN[type].check(address, type));
	if (LOOPBACK.check(address, type)) return "loopback";
	return PRIVATE.check(address, type) ? "private" : "public";
}

/** The network of an address literal; undefined for a DNS name, whose network only the
 * operator can state. */
function hostNetwork(host: string): Network | undefined {
	if (host === "localhost") return "loopback";
	if (host.startsWith("[")) {
		required(isIPv6(host.slice(1, -1)));
		return addressNetwork(host.slice(1, -1), "ipv6");
	}
	const labels = host.split(".");
	if (/^[a-z]/.test(labels[labels.length - 1])) {
		required(labels.every((label) => label && !label.startsWith("-") && !label.endsWith("-")));
		return undefined;
	}
	// A last label that starts with a digit must be a plain dotted address: forms such as
	// "2130706433" or "0x7f.1" are read as 127.0.0.1 by some HTTP clients.
	required(isIPv4(host));
	return addressNetwork(host, "ipv4");
}

// One strict shape for every endpoint: no user info, query, fragment or trailing slash.
const ENDPOINT = /^(https?):\/\/(\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::[0-9]{1,5})?((?:\/[A-Za-z0-9._~-]+)*)$/;

function checkEndpoint(endpoint: string, declared: Network): void {
	const match = ENDPOINT.exec(endpoint);
	required(match);
	required(!match[3].split("/").some((segment) => segment === "." || segment === ".."));
	const actual = hostNetwork(match[2]);
	required(actual === undefined ? declared !== "loopback" : actual === declared);
	required(match[1] === "https" || declared === "loopback");
}

function vertexOrigin(region: string): string {
	if (region === "global") return "https://aiplatform.googleapis.com";
	if (region === "us" || region === "eu") return `https://aiplatform.${region}.rep.googleapis.com`;
	return `https://${region}-aiplatform.googleapis.com`;
}

const vendor = (profile: ModelProfileV2) =>
	profile.endpoint === ORIGINS[profile.provider as keyof typeof ORIGINS] && profile.residency === "vendor-hosted";
const cloud = (matches: (profile: ModelProfileV2) => boolean) => (profile: ModelProfileV2) =>
	profile.residency === "customer-cloud" && matches(profile);
const vertex = cloud(
	({ endpoint, deployment: { project, region } }) =>
		project !== null && region !== null && endpoint === vertexOrigin(region),
);

/** Providers whose hosts are known; anything else must use the OpenAI-compatible family. */
const KNOWN_HOSTS: Record<
	Exclude<ModelProfileV2["provider"], "openai-compatible">,
	(profile: ModelProfileV2) => boolean
> = {
	gemini: vendor,
	anthropic: vendor,
	"vertex-gemini": vertex,
	"vertex-anthropic": vertex,
	"bedrock-anthropic": cloud(
		({ endpoint, deployment: { region } }) =>
			region !== null && endpoint === `https://bedrock-runtime.${region}.amazonaws.com`,
	),
	"foundry-anthropic": cloud(({ endpoint }) =>
		/^https:\/\/[a-z0-9][a-z0-9-]{1,62}\.services\.ai\.azure\.com\/anthropic$/.test(endpoint),
	),
};

function checkV2(profile: ModelProfileV2): void {
	const { trust } = profile;
	required((trust.clientCertificateFile === null) === (trust.clientKeyFile === null));
	checkEndpoint(profile.endpoint, trust.network);
	if (profile.provider === "openai-compatible") {
		// Only a server on this machine may run without a key.
		required(profile.credentialRef !== null || trust.network === "loopback");
		return;
	}
	required(KNOWN_HOSTS[profile.provider](profile));
	required(trust.network === "public" && trust.caFile === null && trust.clientKeyFile === null);
	required(profile.credentialRef !== null && profile.deployment.apiVersion === null);
}

export function parseModelProfile(value: unknown): ModelProfile {
	try {
		if ((value as { version?: unknown }).version === "0.2.0") {
			const profile = profileV2.parse(value);
			checkV2(profile);
			return profile;
		}
		const profile = profileV1.parse(value);
		required(profile.endpoint === ORIGINS[profile.provider]);
		return profile;
	} catch {
		throw new ModelProviderError("configuration");
	}
}

const policySchema = z.strictObject({
	allowedEndpoints: z.array(z.string()).min(1),
	allowedResidency: z.array(residencySchema).min(1),
});
const roles = { agent: z.unknown(), synthesis: z.unknown(), judge: z.unknown() };
const referenceV1 = z.strictObject({ version: z.literal("0.1.0"), ...roles });
const referenceV2 = z.strictObject({
	version: z.literal("0.2.0"),
	...roles,
	endpointPolicy: policySchema,
	// The employee checks this evidence before it starts; servers only validate the field.
	qualificationFile: absoluteFile,
});

export interface ReferenceModelConfig {
	version: ModelProfile["version"];
	agent: ModelProfile;
	synthesis: ModelProfile;
	judge: ModelProfile | null;
}

const sameOwner = (left: ModelProfile, right: ModelProfile) =>
	left.owner.customerId === right.owner.customerId && left.owner.employeeId === right.owner.employeeId;

function checkRoles({ agent, synthesis, judge }: ReferenceModelConfig): void {
	required(agent.purpose === "agent" && synthesis.purpose === "synthesis" && sameOwner(agent, synthesis));
	required(agent.capabilities.toolUse && synthesis.capabilities.structuredOutput);
	if (!judge) return;
	required(judge.purpose === "judge" && sameOwner(judge, agent));
	const references = [agent.credentialRef, synthesis.credentialRef].filter((reference) => reference !== null);
	required(judge.credentialRef === null || !references.includes(judge.credentialRef));
}

/** 0.2.0 only: the operator lists every endpoint and residency this employee may use. */
function checkPolicy(config: ReferenceModelConfig, policy: z.infer<typeof policySchema>): void {
	for (const profile of [config.agent, config.synthesis, config.judge]) {
		if (!profile) continue;
		required(profile.version === "0.2.0" && policy.allowedEndpoints.includes(profile.endpoint));
		required(policy.allowedResidency.includes(profile.residency));
	}
	required(!config.judge || ![config.agent.model, config.synthesis.model].includes(config.judge.model));
}

export function parseReferenceModelConfig(value: unknown): ReferenceModelConfig {
	try {
		const raw = z.discriminatedUnion("version", [referenceV1, referenceV2]).parse(value);
		const config = {
			version: raw.version,
			agent: parseModelProfile(raw.agent),
			synthesis: parseModelProfile(raw.synthesis),
			judge: raw.judge === null ? null : parseModelProfile(raw.judge),
		};
		required([config.agent, config.synthesis, config.judge].every((item) => !item || item.version === raw.version));
		checkRoles(config);
		if (raw.version === "0.2.0") checkPolicy(config, raw.endpointPolicy);
		else required(config.agent.provider === config.synthesis.provider);
		return config;
	} catch {
		throw new ModelProviderError("configuration");
	}
}
