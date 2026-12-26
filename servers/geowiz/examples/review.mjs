import { loadHostModels, runReviewCommand } from "@shaleyeah/sdk";
import { loadGeologyBinding } from "../dist/configuration.js";

// This command is for the enrolled OS operator, never a model tool or public HTTP route.
process.exitCode = await runReviewCommand(process.argv.slice(2), {
	async open() {
		// A source in a data room is read again for the reviewer, so its sign-in is needed here too.
		const { credentials } = await loadHostModels("GEOWIZ");
		const binding = await loadGeologyBinding(process.env.GEOWIZ_CONFIG_FILE, { credentials });
		const { reviewWorkflow: workflow, reviewer, close } = binding;
		if (!workflow || !reviewer) throw new Error("This configuration has no review");
		return { workflow, reviewer: await reviewer(), close };
	},
});
