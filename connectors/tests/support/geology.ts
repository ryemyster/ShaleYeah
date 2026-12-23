import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SourceUnit } from "@shaleyeah/contracts";
import type { Dataset, SourceDescriptor, SourceFormatProfile } from "../../src/index.js";

export const sample = (name: string) => readFileSync(new URL(`../fixtures/geology/${name}`, import.meta.url));

export function described(profile: SourceFormatProfile, bytes: Uint8Array | string, units: SourceUnit[] = []): Dataset {
	const source = { units } as unknown as SourceDescriptor;
	return profile.describe?.(Buffer.from(bytes as string), source) ?? assert.fail("this format describes nothing");
}

export const refused = (
	profile: SourceFormatProfile,
	bytes: Uint8Array | string,
	reason: RegExp,
	units?: SourceUnit[],
) => assert.throws(() => described(profile, bytes, units), reason);
