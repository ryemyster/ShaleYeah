/**
 * Checks that every transport, sign-in provider and format profile must pass (#817). Run
 * them in the plug-in's own tests with its fixtures:
 *
 *   import { checkTransport } from "@shaleyeah/connectors/conformance";
 *
 * They need no network or key of their own. Passing shows that a plug-in keeps the
 * runtime's contract; it does not qualify a live vendor or the data's meaning.
 */
import assert from "node:assert/strict";
import { SourceAccessError, SourceAuthenticationError } from "./errors.js";
import type {
	PluginSettings,
	SourceAuthProvider,
	SourceCredential,
	SourceDescriptor,
	SourceFormatProfile,
	SourceTransport,
} from "./plugins.js";

function checkIdentity(plugin: { id: string; version: string }): void {
	assert.match(plugin.id, /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/, "a plug-in needs a stable ID");
	assert.match(plugin.version, /^[A-Za-z0-9][A-Za-z0-9.+-]{0,63}$/, "a plug-in needs an exact version");
	assert.notEqual(plugin.version, "latest");
}

const live = () => AbortSignal.timeout(30_000);

export async function checkTransport(
	transport: SourceTransport,
	fixture: {
		settings: PluginSettings;
		source: SourceDescriptor;
		expected: Uint8Array;
		credential?: SourceCredential;
		/** Locations outside what the settings allow, or that do not exist. */
		denied: string[];
		/** A credential the source refuses, for transports that sign in. */
		refused?: SourceCredential;
	},
): Promise<void> {
	checkIdentity(transport);
	assert.ok(transport.sourceKinds.includes(fixture.source.sourceKind));
	assert.throws(
		() => transport.open({ ...fixture.settings, unexpectedSetting: true }),
		SourceAccessError,
		"unknown settings must be refused, so a typing mistake cannot weaken a control",
	);
	const opened = transport.open(fixture.settings);
	const { credential, source } = fixture;
	const context = { maxBytes: fixture.expected.byteLength, credential };
	const result = await opened.fetch(source, { ...context, signal: live() });
	assert.deepEqual(Buffer.from(result.bytes), Buffer.from(fixture.expected));
	assert.ok(["operator-declared", "source-reported"].includes(result.revisionOrigin));
	assert.ok(Number.isFinite(Date.parse(result.asOf)) && result.revision.length > 0);

	const tooSmall = { ...context, maxBytes: fixture.expected.byteLength - 1, signal: live() };
	await assert.rejects(opened.fetch(source, tooSmall), "a source over the byte limit must be refused");
	const aborted = { ...context, signal: AbortSignal.abort() };
	await assert.rejects(opened.fetch(source, aborted), "a cancelled read must stop");
	for (const locator of fixture.denied)
		await assert.rejects(
			opened.fetch({ ...source, locator }, { ...context, signal: live() }),
			`a location outside the settings must be refused: ${locator}`,
		);
	if (fixture.refused)
		await assert.rejects(
			opened.fetch(source, { ...context, credential: fixture.refused, signal: live() }),
			SourceAuthenticationError,
			"a refused credential must be reported, so that the runtime can renew it",
		);
	const page = await opened.list?.({ cursor: null, limit: 1, credential, signal: live() });
	assert.ok(!page || page.entries.length <= 1, "a page must respect its limit");
}

export async function checkAuthProvider(
	provider: SourceAuthProvider,
	fixture: { settings: PluginSettings; credentialRef: string; resolved: string },
): Promise<void> {
	checkIdentity(provider);
	const scope = { customerId: "fixture", assetId: "fixture", taskId: "fixture", employeeId: "fixture" };
	const context = { settings: fixture.settings, scope, sourceId: "fixture", signal: live() };
	const issued = await provider.authorize({ ...context, resolve: async () => fixture.resolved });
	assert.ok(["secret", "client-certificate"].includes(issued.credential.kind));
	assert.ok(issued.expiresAt === undefined || issued.expiresAt > Date.now(), "a new credential must still be valid");
	assert.ok(!JSON.stringify(issued).includes(fixture.credentialRef), "the reference must not travel with the value");
	await assert.rejects(
		provider.authorize({ ...context, resolve: () => Promise.reject(new SourceAccessError("access_denied")) }),
		"without its credential a provider must fail, not continue anonymously",
	);
	await assert.rejects(
		provider.authorize({
			...context,
			settings: { ...fixture.settings, unexpectedSetting: true },
			resolve: async () => fixture.resolved,
		}),
		"unknown settings must be refused",
	);
}

export async function checkFormatProfile(
	profile: SourceFormatProfile,
	fixture: { source: SourceDescriptor; valid: Uint8Array; invalid: Uint8Array[] },
): Promise<void> {
	checkIdentity(profile.parserRef);
	const { source } = fixture;
	const original = Buffer.from(fixture.valid);
	const units = profile.inspect(fixture.valid, source);
	assert.deepEqual(Buffer.from(fixture.valid), original, "inspection must not change the bytes");
	for (const unit of source.units)
		assert.ok(
			units.some((actual) => actual.field === unit.field && actual.unit === unit.unit),
			`the declared unit for ${unit.field} must be confirmed`,
		);
	const undeclared = { ...source, units: [{ field: "not-in-the-source", unit: "FT", origin: "operator-declared" }] };
	assert.throws(
		() => profile.inspect(fixture.valid, undeclared as SourceDescriptor),
		"a wrong unit field must be refused",
	);
	const broken = [Buffer.alloc(0), Buffer.from([0xff, 0xfe, 0x00]), Buffer.concat([original, Buffer.from([0])])];
	for (const bytes of [...broken, ...fixture.invalid]) assert.throws(() => profile.inspect(bytes, source));
}
