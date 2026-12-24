import { runReviewCommand } from "@shaleyeah/sdk";
import { loadReviewBinding } from "../dist/review-config.js";

// This command is for the enrolled OS operator, never a model tool or public HTTP route.
process.exitCode = await runReviewCommand(process.argv.slice(2), {
	async open() {
		const { workflow, reviewer } = await loadReviewBinding(process.env.GEOWIZ_REVIEW_CONFIG_FILE);
		return { workflow, reviewer: await reviewer(), close: () => workflow.close() };
	},
});
