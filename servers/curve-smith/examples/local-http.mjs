import { loadHostModels, serveLocalHttp } from "@shaleyeah/sdk";
import { loadForecastBinding } from "../dist/configuration.js";
import { CurveSmithServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Curve-smith",
	settings: "CURVE_SMITH",
	configFile: "forecastConfigFile",
	access: "access.reservoir-engineer",
	connectionScope: "reservoir:read",
	toolScopes: {
		"reservoir:read": [
			"read_forecast_inputs",
			"read_forecast_source",
			"get_context_source_metadata",
			"calculate_forecast",
			"compare_forecasts",
		],
		"reservoir:forecast": ["draft_forecast", "record_forecast"],
		"reservoir:review": ["prepare_review", "get_review_status"],
	},
	load: async (file) => {
		const { modelRuntime } = await loadHostModels("CURVE_SMITH");
		return { ...(await loadForecastBinding(file)), modelRuntime };
	},
	create: (options) => new CurveSmithServer(options),
});
