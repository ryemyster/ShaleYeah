/** Checks for private operator settings. A misspelt or unsafe setting stops startup, so it
 * can never silently weaken a control. */
import path from "node:path";
import { reject } from "./errors.js";
import type { PluginSettings } from "./plugins.js";

type Guard<T> = (value: unknown) => value is T;
type Shape = Record<string, Guard<unknown>>;
type Read<S extends Shape> = { [Name in keyof S]: S[Name] extends Guard<infer T> ? T : never };

/** Return the settings with their types, or refuse missing, malformed and unknown ones. */
export function readSettings<Required extends Shape, Optional extends Shape>(
	settings: PluginSettings,
	required: Required,
	optional: Optional,
): Read<Required> & Partial<Read<Optional>> {
	const known = new Map(Object.entries({ ...optional, ...required }));
	const valid =
		Object.keys(required).every((name) => Object.hasOwn(settings, name)) &&
		Object.entries(settings).every(([name, value]) => known.get(name)?.(value));
	if (!valid) reject("access_denied");
	return settings as Read<Required> & Partial<Read<Optional>>;
}

export const matching =
	(pattern: RegExp): Guard<string> =>
	(value): value is string =>
		typeof value === "string" && pattern.test(value);

export const oneOf =
	<const T extends string>(...choices: T[]): Guard<T> =>
	(value): value is T =>
		choices.some((choice) => choice === value);

/** One to sixteen strings that each pass `check`. */
export const listOf =
	(check: Guard<string>): Guard<string[]> =>
	(value): value is string[] =>
		Array.isArray(value) && value.length > 0 && value.length <= 16 && value.every(check);

export const within =
	(minimum: number, maximum: number): Guard<number> =>
	(value): value is number =>
		typeof value === "number" && value >= minimum && value <= maximum;

export const absolutePath: Guard<string> = (value): value is string =>
	typeof value === "string" && path.isAbsolute(value);

/** Printable text without control characters, for names that a protocol sends as they are. */
export const printable = matching(/^[\x20-\x7e]{1,512}$/);

/** Whose word the published revision is: the operator's, or the one that the source reports. */
export const revisionOrigin = oneOf("operator-declared", "source-reported");
