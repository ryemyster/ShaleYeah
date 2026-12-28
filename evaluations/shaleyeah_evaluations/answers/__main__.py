"""Grade answers without asking a model.

`python -m shaleyeah_evaluations.answers FILE [--rules RULES]`. FILE holds answer cases, or the recordings of a rehearsal.
"""

import argparse
import json
from functools import partial
from pathlib import Path

from .. import EvaluationError
from . import AnswerRules, check_answer, load_rules
from .cases import grade_case, load_cases, load_recordings, summary


def _grade(file: Path, rules: AnswerRules) -> tuple[dict, bool]:
    check = partial(check_answer, rules=rules)
    if (records := load_recordings(file)) is not None:
        questions = summary(records, check)
        return {"questions": questions}, all(row["right"] == row["asked"] for row in questions.values())
    cases = load_cases(file)
    failed = {case["id"]: problems for case in cases if (problems := grade_case(case, check))}
    return {"cases": len(cases), "passed": len(cases) - len(failed), "failed": failed}, not failed


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--rules", type=Path, help="What the role may never claim: its answer-rules.json")
    options = parser.parse_args(argv)
    try:
        result, passed = _grade(options.file, load_rules(options.rules) if options.rules else AnswerRules())
    except EvaluationError as error:
        print(json.dumps({"errorCode": error.code}))
        return 2
    print(json.dumps(result, ensure_ascii=False))
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
