import { runReviewCommand } from "@shaleyeah/sdk";
import { loadDevelopmentBinding } from "../dist/configuration.js";

// This command is for the enrolled OS operator, never a model tool or public HTTP route.
process.exitCode = await runReviewCommand(process.argv.slice(2), {
	async open() {
		const {
			reviewWorkflow: workflow,
			reviewer,
			close,
		} = await loadDevelopmentBinding(process.env.DEVELOPMENT_CONFIG_FILE);
		if (!workflow || !reviewer) throw new Error("This configuration has no review");
		return { workflow, reviewer: await reviewer(), close };
	},
});
