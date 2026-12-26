"""Run the Economist and this server as two separate containers."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts"))
from employee_containers import main  # noqa: E402 - the shared check is outside this package

if __name__ == "__main__":
    raise SystemExit(
        main(
            unit="economist",
            server="econobot",
            agent="economist",
            config_file="economicConfigFile",
            settings="ECONOBOT",
            save_tool="record_scenario",
            reason="Reviewed synthetic inputs and actual employee work; no capital commitment",
        )
    )
