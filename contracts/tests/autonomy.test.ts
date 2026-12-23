import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AutonomyValidationError, validateAutonomySettings, validateAutonomyStop } from "../src/autonomy.js";

const cases = JSON.parse(readFileSync(new URL("../fixtures/autonomy.json", import.meta.url), "utf8"));
const validate = { settings: validateAutonomySettings, stop: validateAutonomyStop };

test("an owner's policies and stop switch are accepted as written", () => {
	assert.equal(validateAutonomySettings(cases.settings).policies[0].mode, "auto_approve");
	assert.equal(validateAutonomyStop(cases.stop).stopAll, false);
	assert.throws(() => validateAutonomySettings(cases.stop), AutonomyValidationError);
	assert.throws(() => validateAutonomyStop(cases.settings), AutonomyValidationError);
});

test("two policies cannot share an ID", () => {
	const twice = structuredClone(cases.settings);
	twice.policies.push(twice.policies[0]);
	assert.throws(() => validateAutonomySettings(twice), AutonomyValidationError);
});

for (const { name, record, path, value } of cases.invalid)
	test(name, () => {
		const changed = structuredClone(cases[record]);
		const last = path.at(-1);
		const parent = path.slice(0, -1).reduce((item: Record<string, unknown>, key: string) => item[key], changed);
		if (value === undefined) delete parent[last];
		else parent[last] = value;
		assert.throws(() => validate[record as "settings" | "stop"](changed), AutonomyValidationError);
	});
