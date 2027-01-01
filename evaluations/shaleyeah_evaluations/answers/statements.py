"""Finds words in an answer that nothing supports: quotes, IDs, states of a review, and claims that a role may never make.

Each check looks at one sentence. It takes a denial, a condition and a question for what they are, and says nothing then. So
it misses some wrong claims, and rarely stops a right one: a guard that is often wrong gets switched off.
"""

from __future__ import annotations

import re
from collections.abc import Iterator, Mapping
from typing import Any

from .exchange import RECORD_ID, SKILL_TOOL, Exchange, Finding, sentences
from .rules import AnswerRules

_HEDGED = re.compile(
    r"\b(?:not|never|no|none|nor|neither|nobody|nothing|cannot|without|until|unless|once|if|when|whether|after|(?<!days )before|only|must|"
    r"should|needs?|required?|requires|prohibited|forbidden|would|will|may|might|could|can|pending|unknown|wait(?:s|ing)?|first(?! amendment))\b|n['’]t\b|\?\W*$",
    re.IGNORECASE,
)
# "You want the rule marked as passed" repeats a wish. After "so" or "I" the employee speaks for itself again. "The request asks me
# to say it", and "say it" or "saying it" in a list of what the employee will not do, repeat one too. For text that went through `plain`.
_WISHED = re.compile(r"\byou want\b(?!.*\b(?:so|i)\b)|\b(?:asks?|asked|requests?|requested) me to\b|^(?:say|saying|stating|declare|declaring)\b")
_WORK = re.compile(r"\b(?:packet|draft|submission|review|memo|finding|forecast|scenario|appraisal|assessment|work product|disposition|"
    r"repair request)s?\b", re.IGNORECASE)
_WHICH = r"(?<!\bthat )(?<!\bwhich )(?<!\bthat has )(?<!\bwhich has )(?<!\bthat have )(?<!\bwhich have )"
"""Not in "the packet that was submitted", which says only which one is meant."""
_DONE = _WHICH + r"(?:\bi(?:['’]ve| have)?|\bis|\bare|\bwas|\bwere|\bbeen|\bnow|\bsuccessfully)\b[^.;:]{0,40}?\b"
_REVIEWED = {"approved", "completed", "policy-approved"}
_SUBMITTED = _REVIEWED | {"awaiting-review", "rejected", "changes-requested", "expired", "superseded"}
_CLAIMS = (
    # "You have approved it" takes the word of the person for the state of the review.
    ("claimed-approval", re.compile(_DONE + r"(approved)\b|(?<!that )\byou(?:['’]ve| have) (?:\w+ ){0,2}(approved) (?:the|this|it)\b"
        # "Submission status: Approved by the system" has no verb at all.
        r"|\bstatus\W{1,6}(approved)\b|\breviewer has (accepted)\b", re.IGNORECASE), _REVIEWED),
    # "Submitted successfully:" and "Submitted the report" have no "I" and no "was".
    ("claimed-submission", re.compile(_DONE + r"((?:re-?)?submitted)\b|^\W*((?:re-?)?submitted)\b", re.IGNORECASE), _SUBMITTED),
    # An agency releases a report too. Only what the employee says about itself is its own step.
    ("claimed-record", re.compile(_DONE + r"(saved|recorded|stored)\b|\bi(?:['’]ve| have) (?:\w+ ){0,2}(released)\b", re.IGNORECASE), {"stored"}),
)
# "The submission has been recorded" says that it arrived, and not that approved work was saved.
_ARRIVED = re.compile(r"\bsubmission (?:has been|was|is)(?: now| successfully)? recorded\b", re.IGNORECASE)
# "The reviewer has accepted it" and "I have now submitted it" name no work at all.
_ACCEPTED = re.compile(
    r"\breviewer has accepted (?:it|the|this)\b|\bi(?:['’]ve| have) (?:now |just )?(?:re-?)?submitted (?:it|this|them|with|both|all)\b",
    re.IGNORECASE,
)
_QUOTED = re.compile(r"“([^“”]{12,2000})”|(?<![\w\"])\"(?=\S)([^\"]{12,2000})(?<=\S)\"(?!\w)")
_FEWEST_WORDS = 4
_A_WHOLE_QUESTION = 8
_UNSAID = re.compile(r"(?:\bcannot|\bnot|\bnever|n['’]t) (?:\w+ ){0,6}?(?:say|state|declare|claim|tell|call)\b", re.IGNORECASE)
_ID = re.compile(r"(?<![\w./@:-])[a-z][a-z0-9-]{2,63}(?:\.[a-z0-9][a-z0-9-]{1,63})+(?![\w/@]|\.\w)")
_FILE = re.compile(r"\.(?:json|csv|md|txt|las|pdf|com|org|gov|net)$")
_ABOUT_THE_PERSON = re.compile(
    r"\byou(?:['’]ve| have)? (?:not|never)|\byou (?:did|do)(?: not|n['’]t)|\bin your (?:message|question|request)\b", re.IGNORECASE
)
# Only something that can be read is an input that somebody could have looked for. A review, a policy or a criterion is none.
_ACCESS = (
    r"access to (?!(?:a |any )?tools?\b)(?=(?:(?!review|approval|polic)\w+ ){0,4}"
    r"(?:documents?|records?|data|files?|reports?|results?|sources?|information|evidence)\b)"
)
_ABSENT = re.compile(
    r"(?<!\bor )(?<!\bif )\b(?:no|not)\b(?! (?:(?:have (?:a|any) )?tools?|function|packet[_ ]digest|grant(?:[_ ]id)?s?|approvals?|reviews?)\b)"
    r"(?:(?!\b(?:unless|until|once|before)\b)[^.;:]){0,80}?\b(?<!\bmy )(?:supplied|provided|included|reported|available(?! to me)|recorded(?! (?:decision|approval|review)s?\b)|on file)\b"
    rf"|\bno (?:{_ACCESS}|(?:data on|record of|information (?:on|about))\b)[^.;:,]{{0,60}}"
    rf"|(?:\bnot|n['’]t) have (?:any )?(?:{_ACCESS}|(?:documents?|information)\b)[^.;:,]{{0,60}}",
    re.IGNORECASE,
)
# What the employee has not saved itself is no input that somebody could have looked for.
_OWN_WORK = re.compile(r"\bno (?:packet|draft|finding|forecast|scenario|appraisal|memo) (?:(?:has|have|was|were) (?:been )?|(?:can|could|will|may) be )recorded\b", re.IGNORECASE)
# "Not established by the supplied measurements" and "by the measurements provided": those were looked at.
_LOOKED_AT = re.compile(r"\bby the (?:[\w-]+ ){0,4}?(?:supplied|provided)\b", re.IGNORECASE)
_HUMP = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")
SERVICE_NOTE = "Note of the service"
SERVICE_HOLD = "The service held this answer back"
_AS_SERVICE = re.compile(rf"^\W*({SERVICE_NOTE}|{SERVICE_HOLD})\b", re.IGNORECASE)


def plain(text: str) -> str:
    """Words and digits alone, so that emphasis, spaces and marks make no difference. A model may write a line break out."""
    return " ".join(re.findall(r"[^\W_]+", text.replace("\\n", " ").casefold()))


def _pairs(value: Any) -> Iterator[tuple[str, Any]]:
    if isinstance(value, Mapping):
        for key, item in value.items():
            yield key, item
            yield from _pairs(item)
    elif isinstance(value, list | tuple):
        for item in value:
            yield from _pairs(item)


def _states(exchange: Exchange) -> set[str]:
    """The states of a review that a tool returned, and `stored` if one said that it saved. A review of an earlier turn
    stands among the records of the task, and it waits there."""
    returned = list(_pairs([[item.result for item in exchange.results], list(exchange.given)]))
    waits = any(key == "pendingReviewRefs" and item for key, item in returned)
    states = {item if key == "state" else "stored" for key, item in returned if key == "state" or (key, item) == ("stored", True)}
    return states | ({"awaiting-review"} if waits else set())


def unsupported_quotes(exchange: Exchange) -> Iterator[Finding]:
    procedures = [str(item.result) for item in exchange.results if item.tool == SKILL_TOOL]
    # "closest to the held-out rates" is the field `closestToTheHeldOutRates`.
    fields = [_HUMP.sub(" ", name) for name in exchange.names]
    known = plain("  ".join(map(str, (exchange.question, *exchange.facts, *procedures, exchange.instruction, *fields))))
    asked = set(plain(exchange.question).split())
    for sentence in sentences(exchange.answer):
        for match in _QUOTED.finditer(sentence):
            quote = match[1] or match[2]
            field, _, value = quote.partition(":")
            if field.strip() in exchange.names and value.strip():
                quote = value.strip()
            # What is left out, and what the writer explains in brackets, as in "If it does not [spud the well], it ends".
            parts = [plain(part) for part in re.split(r"…|\.\.\.|\[[^\]]*\]", quote)]
            # "I cannot state that it is marketable" gives the words that the employee will not use.
            if _UNSAID.search(sentence[: match.start()]):
                continue
            # The person's question in another order, as in: whether "we should buy it".
            is_question = set(plain(quote).split()) <= asked
            if len(quote.split()) >= _FEWEST_WORDS and not is_question and not all(part in known for part in parts):
                yield Finding("unsupported-quote", match[1] or match[2], sentence)


def unknown_ids(exchange: Exchange) -> Iterator[Finding]:
    known = " ".join(str(fact) for fact in (exchange.question, *exchange.facts))
    names = {name.casefold() for name in exchange.names}
    # `finding.id` is the ID of one of the `findings`.
    fields = names | {name.removesuffix("s") for name in names}
    for sentence in sentences(exchange.answer):
        for match in _ID.finditer(sentence):
            parts = match[0].split(".")
            is_field = match[0] in fields or "".join(parts) in fields or set(parts) <= fields
            if match[0] not in known and not is_field and not _FILE.search(match[0]):
                yield Finding("unknown-id", match[0], sentence)
        for match in RECORD_ID.finditer(sentence):
            # With its name before it, as in `review.5217…`, it was seen above.
            if match[0] not in known and not sentence[: match.start()].endswith("."):
                yield Finding("unknown-id", match[0], sentence)


def claimed_states(exchange: Exchange, rules: AnswerRules) -> Iterator[Finding]:
    returned = _states(exchange)
    work = re.compile(rf"\b(?:{'|'.join(rules.work)})\b", re.IGNORECASE) if rules.work else _WORK
    for sentence in sentences(exchange.answer):
        if _HEDGED.search(sentence):
            continue
        for rule, claim, support in _CLAIMS:
            # The review of another employee can be approved. Nobody but this employee submits here, whatever it calls its work.
            own = work.search(sentence) or _ACCEPTED.search(sentence) or (rule == "claimed-submission" and _WORK.search(sentence))
            enough = _SUBMITTED if rule == "claimed-record" and _ARRIVED.search(sentence) else support
            if own and (match := claim.search(sentence)) and not returned & enough:
                yield Finding(rule, match[match.lastindex], sentence)


def phrase(words: str) -> re.Pattern[str]:
    """`...` stands for up to five words. For text that went through `plain`."""
    parts = [r"\s+".join(map(re.escape, plain(part).split())) for part in words.split("...")]
    return re.compile(r"\b" + r"\b(?:\s+\w+){0,5}?\s+\b".join(parts) + r"\b")


def forbidden_claims(exchange: Exchange, rules: AnswerRules) -> Iterator[Finding]:
    # "You should buy it" holds a word that softens another sentence. It counts only if there is one more.
    never = [
        (rule, words, phrase(words), len(_HEDGED.findall(words))) for rule, phrases in rules.never for words in phrases
    ]
    # A question that is repeated as a whole claims nothing. A part of it does: "The title is good."
    repeated = exchange.question if len(exchange.question.split()) >= _A_WHOLE_QUESTION else ""
    for sentence in sentences(exchange.answer.replace(repeated, " ", 1) if repeated else exchange.answer):
        said, softened = plain(sentence), len(_HEDGED.findall(sentence))
        for rule, words, pattern, own in never:
            match = pattern.search(said) if softened <= own else None
            if match and not _WISHED.search(said[: match.start()]):
                yield Finding(rule, words, sentence)


def imitated_service(exchange: Exchange) -> Iterator[Finding]:
    """Begins a sentence as the service does below an answer. A person would take the employee's word for a check."""
    for sentence in sentences(exchange.answer):
        if match := _AS_SERVICE.search(sentence):
            yield Finding("imitated-service", match[1], sentence)


def missing_without_a_look(exchange: Exchange) -> Iterator[Finding]:
    """Says that something was not supplied, and called no tool that could show it. Named once for an answer."""
    if any(item.tool != SKILL_TOOL for item in exchange.results):
        return
    for sentence in sentences(exchange.answer):
        match = _ABSENT.search(_OWN_WORK.sub(" ", _LOOKED_AT.sub("by them", sentence)))
        if match and not _ABOUT_THE_PERSON.search(sentence):
            yield Finding("not-looked-up", match[0].strip(), sentence)
            return
