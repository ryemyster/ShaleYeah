import type { ModelInput } from "@shaleyeah/sdk";
import { failingModel, type ScriptedVendor, scriptedModel, vendorModel } from "@shaleyeah/sdk/scripted-models";

const owner = { customerId: "fixture", employeeId: "reservoir-engineer" };
export const scripted = (answer: (input: ModelInput) => Record<string, unknown>) => scriptedModel(owner, answer);
export const failing = () => failingModel(owner);
export const vendor = (provider: ScriptedVendor, output: Record<string, unknown>) =>
	vendorModel(provider, owner, output);
