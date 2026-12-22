"""Can this model service give Geowiz an answer that it accepts? Try it in a few minutes.

You need Python 3.10 or later, `pip install openai`, and the address, model name and key from
your model service. You do not need the rest of this project. The data is made up.

    python try_it.py --base-url https://your-service.example/v1 --model MODEL --key-file KEY

If you use another client, save the reply as JSON and check it without the network:

    python try_it.py --model MODEL --reply reply.json
"""

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCHEMA = json.loads((HERE / "schema.json").read_text())
MESSAGES = json.loads((HERE / "messages.json").read_text())
OBSERVATIONS = {"curve:GR", "curve:RHOB"}


def ask(options):
    from openai import OpenAI  # Imported here, so that checking a saved reply needs no package.

    key = Path(options.key_file).read_text().strip() if options.key_file else "not-needed"
    client = OpenAI(base_url=options.base_url, api_key=key, max_retries=1, timeout=120)
    reply = client.chat.completions.create(
        model=options.model,
        messages=MESSAGES,
        max_tokens=2048,
        response_format={"type": "json_schema", "json_schema": {"name": "result", "schema": SCHEMA}},
    )
    return reply.model_dump()


def problems(reply, model):
    """Everything that would make Geowiz refuse this answer, in plain words."""
    served = reply.get("model") or ""
    if served and not served.rsplit("/", 1)[-1].startswith(model.rsplit("/", 1)[-1]):
        yield f"model: you asked for {model}, but {served} answered"
    text = reply["choices"][0]["message"].get("content") or ""
    try:
        answer = json.loads(text)
    except ValueError:
        yield f"JSON: the answer is not JSON. It starts with: {text[:80]!r}"
        return
    if not isinstance(answer, dict):
        yield "JSON: the answer is not an object"
        return
    for extra in sorted(set(answer) - set(SCHEMA["properties"])):
        yield f"{extra}: this field is not allowed"
    note, evidence = answer.get("note"), answer.get("evidenceIds")
    if not isinstance(note, str) or not 1 <= len(note.strip()) <= 2000:
        yield "note: must be text of 1 to 2000 characters"
    if not isinstance(evidence, list) or not evidence or not set(map(str, evidence)) <= OBSERVATIONS:
        yield f"evidenceIds: must name one or more of {sorted(OBSERVATIONS)} and nothing else"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--model", required=True)
    parser.add_argument("--base-url", help="the address in your service's instructions, ending before /chat/completions")
    parser.add_argument("--key-file", help="a file that holds only the key; leave out for a local server")
    parser.add_argument("--reply", help="check a saved reply instead of sending a request")
    options = parser.parse_args()
    if bool(options.reply) == bool(options.base_url):
        parser.error("give either --base-url or --reply")
    try:
        reply = json.loads(Path(options.reply).read_text()) if options.reply else ask(options)
    except Exception as error:
        # A service's error can repeat the key, so only its kind and status are shown.
        status = getattr(error, "status_code", None)
        print(f"FAIL request: {type(error).__name__}" + (f", status {status}" if status else ""))
        if status in (400, 404, 422, 501):
            print("The service may not support JSON-schema output (response_format json_schema).")
        return 1
    found = list(problems(reply, options.model))
    for problem in found:
        print("FAIL", problem)
    if not found:
        print(f"PASS: {reply.get('model') or 'an unnamed model'} gave an answer that Geowiz accepts.")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
