"""Run the Market Analyst and this server as two separate containers."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts"))
from employee_containers import main  # noqa: E402 - the shared check is outside this package

if __name__ == "__main__":
    raise SystemExit(
        main(
            unit="market",
            server="market",
            agent="market-analyst",
            config_file="marketConfigFile",
            settings="MARKET",
            save_tool="record_market_scenarios",
            reason="Reviewed synthetic inputs and actual employee work; no price deck approved",
        )
    )
