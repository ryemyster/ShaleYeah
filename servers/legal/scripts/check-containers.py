"""Run the Legal Analyst and this server as two separate containers."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts"))
from employee_containers import main  # noqa: E402 - the shared check is outside this package

if __name__ == "__main__":
    raise SystemExit(
        main(
            unit="legal",
            server="legal",
            agent="legal-analyst",
            config_file="legalConfigFile",
            settings="LEGAL",
            save_tool="record_legal_memo",
            reason="Reviewed synthetic inputs and actual employee work; no legal clearance",
        )
    )
