"""Grade a file of answer cases: `python -m shaleyeah_evaluations.answers CASES`. It asks no model."""

import argparse
import json
from pathlib import Path

from .. import EvaluationError
from .cases import grade_case, load_cases
from .numbers import unsupported_numbers


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cases", type=Path)
    try:
        cases = load_cases(parser.parse_args(argv).cases)
        failed = {case["id"]: problems for case in cases if (problems := grade_case(case, unsupported_numbers))}
    except EvaluationError as error:
        print(json.dumps({"errorCode": error.code}))
        return 2
    print(json.dumps({"cases": len(cases), "passed": len(cases) - len(failed), "failed": failed}, ensure_ascii=False))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
