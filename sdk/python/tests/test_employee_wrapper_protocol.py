"""The final private dispatcher is retired; native roles own their executable qualification."""

import ast
import json
import subprocess
from pathlib import Path


def test_all_employee_callers_have_native_ci_owners_after_investment_adoption():
    repo = Path(__file__).resolve().parents[3]
    result = subprocess.run(
        ["node", "--input-type=module", "-e",
         "import { CALLER_ROLES, UNIT_NAMES, selectImpact } from './scripts/ci-impact.mjs'; "
         "const plan=selectImpact({eventName:'pull_request',codeRevision:'a'.repeat(40),"
         "baseSha:'b'.repeat(40),headSha:'c'.repeat(40),changedPaths:['agents/investment-chair/app/agent.py']});"
         "process.stdout.write(JSON.stringify({callers:CALLER_ROLES,units:UNIT_NAMES,plan}));"],
        cwd=repo, check=True, capture_output=True, text=True,
    )
    current = json.loads(result.stdout)
    assert current["callers"] == []
    assert len(set(current["units"])) == 14
    assert current["plan"]["callers"] == []
    assert [name for name, required in current["plan"]["units"].items() if required] == ["investment"]


def test_investment_named_tools_replace_its_removed_generic_dispatcher():
    repo = Path(__file__).resolve().parents[3]
    tree = ast.parse((repo / "agents/investment-chair/app/decision_mcp.py").read_text())
    functions = {node.name for node in ast.walk(tree) if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))}
    assert "call_decision_tool" not in functions
    assert {"make_investment_decision", "calculate_bid_strategy", "analyze_portfolio_fit",
            "draft_investment_packet", "prepare_investment_review", "record_investment_packet"} <= functions
    assert any(isinstance(node, ast.ClassDef) and node.name == "InvestmentChairTools" for node in tree.body)
