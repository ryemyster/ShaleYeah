# Integrating the Market backend

Any MCP client can call the [eight tools](../README.md#tools). The [Market Analyst](../../../agents/market-analyst/docs/INTEGRATION.md) does it over protected HTTP.

1. Prepare the [inputs](INPUTS.md) and the [binding](EMPLOYEE_WORKFLOW.md).
2. Start the server over stdio with `MARKET_CONFIG_FILE`, or over [HTTP](DEPLOYMENT.md#protected-http).
3. Call `read_market_inputs` with the task:

   ```json
   {"taskRef": {"id": "task.market", "revision": "r1"}}
   ```

4. Call `calculate_market_scenarios`, then `draft_market_scenario` with a proposal: title, summary, the series and scenarios it uses, and limitations.
5. Give the exact `work` and `market` of the answer to `prepare_market_review`. A person decides with the [review command](EMPLOYEE_WORKFLOW.md#prepare-inspect-and-decide).

`success` in an answer says that the call worked. Read `market.status` and `market.blockers` to see whether the comparison is complete. Keep `null`, dates, units and the scenario label when you show a result.

No argument can carry a file path, an address, a price, a reviewer or a key.
