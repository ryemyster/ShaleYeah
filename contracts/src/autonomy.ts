import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import type { AutonomySettings, AutonomyStop } from "./autonomy-generated.js";

export type * from "./autonomy-generated.js";

const SCHEMA = JSON.parse(
	readFileSync(new URL("../shaleyeah_contracts/schemas/autonomy-0.1.0.schema.json", import.meta.url), "utf8"),
);
const ajv = new Ajv2020({ allowUnionTypes: true });
addFormats(ajv);
ajv.addSchema(SCHEMA);
const settings = ajv.compile<AutonomySettings>({ $ref: `${SCHEMA.$id}#/$defs/AutonomySettings` });
const stop = ajv.compile<AutonomyStop>({ $ref: `${SCHEMA.$id}#/$defs/AutonomyStop` });

export class AutonomyValidationError extends Error {
	constructor() {
		super("Autonomy record rejected");
		this.name = "AutonomyValidationError";
	}
}

/** Check the owner's policies. Policy IDs must differ, so that a record names exactly one. */
export function validateAutonomySettings(value: unknown): AutonomySettings {
	if (!settings(value) || new Set(value.policies.map(({ id }) => id)).size !== value.policies.length)
		throw new AutonomyValidationError();
	return value;
}

export function validateAutonomyStop(value: unknown): AutonomyStop {
	if (!stop(value)) throw new AutonomyValidationError();
	return value;
}
