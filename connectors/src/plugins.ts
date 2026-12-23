/**
 * The three kinds of installed plug-in (#817). A new source needs configuration and, at
 * most, one of these. The host installs reviewed code; configuration only selects it by ID
 * and version. Nothing is downloaded, and a model never supplies settings or locations.
 *
 * Plug-ins do not decide access. The runtime checks the grant before it calls them and
 * verifies the hash, revision and date of whatever they return.
 */
import type {
	ConfiguredSource,
	PluggableConfiguredSource,
	PluggableSourceFormat,
	Scope,
	SourceKind,
	SourceUnit,
} from "@shaleyeah/contracts";

export type SourceDescriptor = ConfiguredSource | PluggableConfiguredSource;
/** Private operator settings from the configuration file. They never hold a secret. */
export type PluginSettings = Readonly<Record<string, unknown>>;

export type SourceCredential =
	| { kind: "secret"; value: string }
	| { kind: "client-certificate"; certificate: string; key: string };

export interface SourceBytes {
	bytes: Uint8Array;
	revision: string;
	asOf: string;
	revisionOrigin: "operator-declared" | "source-reported";
}

export interface SourceListEntry {
	locator: string;
	revision: string | null;
	asOf: string | null;
	byteLength: number | null;
}
export interface SourceListPage {
	entries: SourceListEntry[];
	/** Pass back unchanged for the next page; null on the last page. */
	nextCursor: string | null;
}

/** A transport with its settings checked, ready to read. */
export interface OpenTransport {
	/** Return at most `maxBytes`, stop when `signal` aborts, and throw
	 * `SourceAuthenticationError` when the source refuses the credential. */
	fetch(
		source: SourceDescriptor,
		context: { maxBytes: number; credential?: SourceCredential; signal: AbortSignal },
	): Promise<SourceBytes>;
	/** Optional: find what the location holds, one page at a time. */
	list?(context: {
		cursor: string | null;
		limit: number;
		credential?: SourceCredential;
		signal: AbortSignal;
	}): Promise<SourceListPage>;
	/** Optional: whether a tool's path argument names this configured source. */
	names?(source: SourceDescriptor, requested: string): boolean;
}

/** How bytes are retrieved: a local file, HTTPS, SFTP, object storage. */
export interface SourceTransport {
	id: string;
	version: string;
	sourceKinds: readonly SourceKind[];
	/** Reject unknown or unsafe settings here, before any read. */
	open(settings: PluginSettings): OpenTransport;
}

/** How the connector signs in. It runs after the grant check and before transport. */
export interface SourceAuthProvider {
	id: string;
	version: string;
	authorize(context: {
		settings: PluginSettings;
		/** Resolves the configured credential reference, as this source's own employee. */
		resolve: () => Promise<string>;
		scope: Scope;
		/** Null when listing, which is not about one source. */
		sourceId: string | null;
		signal: AbortSignal;
	}): Promise<SourceAuthorization>;
}
export interface SourceAuthorization {
	credential: SourceCredential;
	/** Milliseconds since the epoch. With it, the runtime reuses the credential for the same
	 * source until shortly before then; without it, every read asks again. */
	expiresAt?: number;
}

/** What the bytes must look like. It checks shape and units, never professional meaning. */
export interface SourceFormatProfile {
	format: PluggableSourceFormat;
	parserRef: { id: string; version: string };
	/** Return the units found, or throw when the bytes do not match the declaration. */
	inspect(bytes: Uint8Array, source: SourceDescriptor): SourceUnit[];
	/** Optional: say what a file holds, for a person or an employee to review. */
	describe?(bytes: Uint8Array, source: SourceDescriptor): Dataset;
}

/**
 * What every geological file format is read into (#852): layers of rows with named fields, so that
 * one review tool can describe them all. It holds counts, ranges and a few sample rows. It never
 * holds an interpretation, and nothing in a file is run or followed.
 */
export interface Dataset {
	kind: "table" | "map" | "feed" | "log" | "seismic";
	title: string | null;
	layers: DatasetLayer[];
	/** What the file also holds and this reader does not read, so that a gap is never silent. */
	notRead: string[];
}
export interface DatasetLayer {
	name: string;
	/** What the file says about itself, such as the well's name or the sample interval. */
	facts?: Record<string, DatasetValue>;
	rows: number;
	fields: DatasetField[];
	/** Present for layers with positions. A missing reference system is a fact, not a default. */
	positions?: {
		crs: string | null;
		geometries: Record<string, number>;
		empty: number;
		extent: { minX: number; minY: number; maxX: number; maxY: number } | null;
	};
	sample: Record<string, DatasetValue>[];
}
export interface DatasetField {
	name: string;
	/** `binary` values are counted and never shown. */
	type: "number" | "text" | "boolean" | "date" | "binary" | "mixed" | "empty";
	unit: string | null;
	values: number;
	missing: number;
	statistics: { min: number; max: number; mean: number } | null;
}
export type DatasetValue = string | number | boolean | null;
