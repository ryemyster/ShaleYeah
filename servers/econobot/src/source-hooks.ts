import { type OpenTransport, SourceAccessError, type SourceTransport } from "@shaleyeah/connectors";
import { z } from "zod";
import { EconomicScenarioError } from "./scenario-service.js";

const profileSchema = z
	.object({
		version: z.literal("0.1.0"),
		route: z.literal("petroleum/pri/spt"),
		series: z.enum(["RWTC", "RBRTE"]),
		frequency: z.enum(["daily", "monthly", "annual"]),
		unitsField: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),
		expectedUnit: z.enum(["Dollars per Barrel", "$/BBL", "$/bbl"]),
		maxObservationAgeDays: z.number().int().min(1).max(36500),
	})
	.strict();
const responseSchema = z.object({
	response: z.object({
		total: z.union([
			z.number().int().min(1).max(1000),
			z
				.string()
				.regex(/^\d{1,4}$/)
				.transform(Number)
				.pipe(z.number().min(1).max(1000)),
		]),
		frequency: z.enum(["daily", "monthly", "annual"]),
		data: z.array(z.record(z.string(), z.unknown())).min(1).max(1000),
	}),
});
function invalid(): never {
	throw new EconomicScenarioError("invalid_price_snapshot");
}

/** Map a host-supplied APIv2 snapshot. No network, missing-value substitution or forecast construction. */
export function normalizeEiaPriceSnapshot(payload: unknown, configuration: unknown, now: Date): string {
	try {
		const profile = profileSchema.parse(configuration);
		if (Buffer.byteLength(JSON.stringify(payload)) > 1_000_000 || !Number.isFinite(now.getTime())) invalid();
		const { response } = responseSchema.parse(payload);
		if (response.frequency !== profile.frequency || response.total !== response.data.length) invalid();
		const rows = response.data
			.map((row) => {
				if (
					row.series !== profile.series ||
					row[profile.unitsField] !== profile.expectedUnit ||
					typeof row.value !== "string" ||
					row.value.length > 128 ||
					!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(row.value) ||
					!Number.isFinite(Number(row.value)) ||
					typeof row.period !== "string"
				)
					invalid();
				const period = row.period;
				const date =
					profile.frequency === "monthly"
						? /^\d{4}-\d{2}$/.test(period)
							? `${period}-01`
							: invalid()
						: profile.frequency === "annual"
							? /^\d{4}$/.test(period)
								? `${period}-01-01`
								: invalid()
							: period;
				z.iso.date().parse(date);
				const age = now.getTime() - Date.parse(date);
				if (age < 0 || age > profile.maxObservationAgeDays * 86400000)
					throw new EconomicScenarioError("stale_price_snapshot");
				return { period, value: Number(row.value) };
			})
			.sort((left, right) => left.period.localeCompare(right.period));
		if (new Set(rows.map((row) => row.period)).size !== rows.length) invalid();
		// The API echoes request parameters, including keys. Return only selected observation fields.
		return `period,series,value,unit,frequency\n${rows.map((row) => `${row.period},${profile.series},${row.value},${profile.expectedUnit},${profile.frequency}`).join("\n")}\n`;
	} catch (error) {
		if (error instanceof EconomicScenarioError) throw error;
		return invalid();
	}
}

export interface EiaSnapshotHook {
	profile: unknown;
	/** Host owns endpoint selection, access credentials, source rights and any live retrieval. */
	readSnapshot: (request: {
		locator: string;
		credential?: string;
		signal: AbortSignal;
	}) => Promise<{ payload: unknown; revision: string; asOf: string }>;
	clock?: () => Date;
}
/** The host reads the snapshot; the only setting is the workspace a 0.1.0 file always names. */
function checkSettings(settings: Readonly<Record<string, unknown>>): void {
	if (Object.keys(settings).some((key) => key !== "workspaceRoot"))
		throw new SourceAccessError("unsupported_capability");
}

/** Only a safe code leaves; the host's own error text could hold a credential or payload. */
function safeError(error: unknown): SourceAccessError {
	if (error instanceof SourceAccessError) return error;
	if (!(error instanceof EconomicScenarioError)) return new SourceAccessError("source_unavailable");
	return new SourceAccessError(error.code === "stale_price_snapshot" ? "stale_evidence" : "conflicting_evidence");
}

function stopIfCancelled(signal: AbortSignal): void {
	if (signal.aborted) throw new SourceAccessError("source_unavailable");
}

/** Optional installed transport. The default CLI uses operator-file exports, with no live API claim. */
export function createEiaSnapshotTransport(options: EiaSnapshotHook): SourceTransport {
	const profile = profileSchema.parse(options.profile);
	if (typeof options.readSnapshot !== "function") throw new EconomicScenarioError("configuration");
	const read: OpenTransport["fetch"] = async (source, { maxBytes, credential, signal }) => {
		if (credential && credential.kind !== "secret") throw new SourceAccessError("unsupported_capability");
		stopIfCancelled(signal);
		const { payload, revision, asOf } = await options.readSnapshot({
			locator: source.locator,
			credential: credential?.value,
			signal,
		});
		stopIfCancelled(signal);
		if (revision !== source.evidence.revision || asOf !== source.evidence.asOf)
			throw new SourceAccessError("revision_mismatch");
		const bytes = Buffer.from(normalizeEiaPriceSnapshot(payload, profile, options.clock?.() ?? new Date()));
		if (bytes.byteLength > maxBytes) throw new SourceAccessError("source_unavailable");
		return { bytes, revision, asOf, revisionOrigin: "operator-declared" };
	};
	return {
		id: "eia-price-snapshot",
		version: "0.1.0",
		sourceKinds: ["public-download", "internal-api"],
		open(settings) {
			checkSettings(settings);
			return {
				fetch: (source, context) =>
					read(source, context).catch((error) => {
						throw safeError(error);
					}),
			};
		},
	};
}
