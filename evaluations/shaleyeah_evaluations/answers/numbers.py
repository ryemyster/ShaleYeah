"""Finds numbers and dates in an answer that no tool returned (#1078).

A returned value may be rounded and written in another way: 87488.4 as 87,488 or "about 87,000", 450000/1 as $0.45 million,
1/8 as 12.5%. A sum, a difference or an invented value is none of these. The check cannot see a right number that stands
in the wrong place, such as the cost of option A given for option B.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date
from fractions import Fraction
from typing import Any

from .exchange import RECORD_ID, Exchange, Finding, sentences

_MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()
_MONTH = r"(?P<{0}>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?"
_DATES = [
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"(?<!\d)(?P<y>\d{4})[-‑–](?P<m>\d{2})[-‑–](?P<d>\d{2})(?:T[\d:.]+(?:Z|[+-]\d{2}:\d{2})?)?(?!\d)",
        rf"\b{_MONTH.format('name')}\s+(?P<d>\d{{1,2}})(?:st|nd|rd|th)?,?\s+(?P<y>\d{{4}})\b",
        rf"\b(?P<d>\d{{1,2}})(?:st|nd|rd|th)?\s+{_MONTH.format('name')},?\s+(?P<y>\d{{4}})\b",
        r"(?<![\d/])(?P<m>\d{1,2})/(?P<d>\d{1,2})/(?P<y>\d{4})(?![\d/])",
    )
]
# "Nov 22-24" and "3 March": days whose year is clear to a reader. May is also a verb, so it needs its capital. Only the name of a
# month counts, and not "Separator 3".
_NAME = "|".join(
    f"{name[:3]}(?:{name[3:]})?" for name in "January February March April May June July August September October November December".split()
)
_DAYS = [
    re.compile(rf"\b(?P<name>{_NAME}|Sept)\.?\s+(?P<d>\d{{1,2}})(?:st|nd|rd|th)?(?:\s?[-–]\s?(?P<to>\d{{1,2}})(?!\d))?(?!\d)"),
    re.compile(rf"(?<![\d.,/])(?P<d>\d{{1,2}})(?:st|nd|rd|th)?\s+(?P<name>{_NAME}|Sept)(?!\w)"),
]
_NOT_A_VALUE = [
    # The number of a list entry, a step or a label, which the writer chose.
    re.compile(r"^[\s*>#|_-]*\d{1,2}[.)](?=[\s*_]|$)"),
    # "because: (1) someone holds more, or (2) one is missing". An amount that is lost, "loses (37) million", is none of them.
    re.compile(r"(?:[:;,.]|\b(?:and|or))\s*\(\d{1,2}\)(?=\s+[A-Za-z])"),
    re.compile(
        r"\b(?:step|option|question|item|part|section|point|table|figure|phase|note)s?\s+\**\d{1,2}\b",
        re.IGNORECASE,
    ),
    re.compile(r"\b\d{1,3}(?:st|nd|rd|th)\b", re.IGNORECASE),
    # Names, revisions and hashes: letters and digits in one word. An amount may follow its currency directly.
    re.compile(
        r"(?<![\w$€£])(?!(?:USD|EUR|GBP|CAD)\d)(?=[\w.-]{0,128}\d)[A-Za-z_]\w*(?:[._-]\w+)*"
    ),
    re.compile(r"\b[A-Z]{2,}:\d+\b"),
    # Standards that carry a number in their name: the datum of most maps, and the two versions of a well log that can be read.
    re.compile(r"\bWGS 84\b|\bLAS (?:1\.2|2\.0)(?:\s?/\s?2\.0)?(?![\d.]\d)"),
    re.compile(r"(?<![\w.,/])\d+[a-z]+\d\w*", re.IGNORECASE),
]
# "14-2H" is the name of a well if a tool returned it, and "12-24h" a number of hours if none did.
_WELL = re.compile(r"(?<![\w.,/])\d{1,4}-\d{1,4}[a-z]{1,2}\b", re.IGNORECASE)
# "05-123-45970" is the number that an agency gave a well. A tool may return it with a word before it.
_LONG_PART = 4
_LONG_NAME = re.compile(r"(?<![\d-])\d{1,5}(?:-\d{1,5}){2,}(?![\d-])")
# "11/24" is November 24 if that day was returned, and a share of something if not.
_SLASHED = re.compile(r"(?<![\d/])(\d{1,2})/(\d{1,2})(?![\d/])")
# "07:11:30" and "7:11 AM". The time that a tool returned stands behind a T.
_TIME = re.compile(r"(?<![\d:])(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?![\d:])(?:\s?([AP])(?:\.M\.|M\b))?", re.IGNORECASE)
_RETURNED_TIME = re.compile(r"\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})")
# "[100,200,120,220]" holds four numbers, such as the extent of a map layer.
_LIST = re.compile(r"\[\s*\d[\d.,\s-]*\]")
_NUMBER = re.compile(
    r"(?<!\d)(?<!\d[/.])(?P<whole>\d{1,3}(?:,\d{3})+|\d+)(?:\.(?P<decimals>\d+))?(?:/(?P<divisor>[1-9]\d*)(?![\d/]))?"
    r"(?P<scale>\s?(?:thousand|million|billion|MM|k|K|M|B)\b)?"
    # "7.0-11.7%" holds two percentages.
    r"(?P<percent>\s?(?:%|percent\b|per cent\b)|(?=\s?(?:-|–|—|to)\s?\d+(?:\.\d+)?\s?(?:%|percent\b)))?"
)
_SCALES = {"thousand": 3, "k": 3, "K": 3, "million": 6, "MM": 6, "M": 6, "billion": 9, "B": 9}
_IN_WORDS = {word: value for value, word in enumerate(
    "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(), 1
)}
# "Within ten days after it", as a contract writes it. Without its unit, "one" and "two" are everywhere.
_MEASURED_IN_WORDS = re.compile(
    rf"\b({'|'.join(_IN_WORDS)})\s+(?:hour|day|week|month|year|foot|feet|mile|acre|percent|barrel)s?\b", re.IGNORECASE
)
_ABOUT = re.compile(
    r"(?:about|approximately|approx\.?|roughly|around|nearly|almost|circa|over|under|more than|less than|~|≈)[\s$€£*(]*$",
    re.IGNORECASE,
)
_WHOLE_BELOW, _ROUNDED = 100, 2
"""Below 100, "about 6 km" may stand for 5.87 km, although that is more than two percent."""
_CLOSE = Fraction(2, 100)
"""How far a rounded value may lie from the returned one, so that 3 does not stand for 3.4."""
_SAME = Fraction(1, 10**9)
"""How exactly a fraction has to give a returned decimal number."""
_MOST_COUNTED = 50
# "Year 0" and "years 1-5" name places in a returned list, such as cash flows from the start on. "5 years" is an amount of time.
_PLACES = re.compile(
    r"\b(?:year|quarter|month|period)s?\s+(\d{1,3})\b(?!\.\d)(?:\s?(?:[-–—]|to|through|and)\s?(\d{1,3})\b(?!\.\d))?", re.IGNORECASE
)
_HEADER = re.compile(r"\ufeff?[A-Za-z]\w*(?:,[A-Za-z]\w*)+\r?\n")
# "A 10-year horizon" for eleven cash flows, because the first one stands at the start.
_SPAN = re.compile(r"(?<![\d.,])(\d{1,3})[-\s](?:year|quarter|month)s?\b", re.IGNORECASE)
# "84107882..." is the beginning of a revision, and this one happens to have no letter.
_REVISION = re.compile(r"\b[0-9a-f]{40,64}\b")
_SHORTENED = re.compile(r"\b([0-9a-f]{4,64})(?:\.{3}|…)")
_NUMBERED = re.compile(r"[a-zA-Z]{1,3}(\d{1,2})")
"""The name of a value that is a number itself, such as `p90`."""
_LONGEST = 40
"""Longer runs of digits are no amounts, and would take long to compare."""


@dataclass(frozen=True)
class _Number:
    words: str
    value: Fraction
    step: Fraction
    """What its last digit is worth, so 87.5 thousand has a step of 100."""
    percent: bool
    about: bool
    exact: bool


def _cells(text: str) -> str:
    """A table with commas as its single cells: "10,7700" and "10,634" are two numbers there. Its first row holds names."""
    return text.replace(",", " ") if _HEADER.match(text) else text


def _calendar(match: re.Match[str]) -> frozenset[date]:
    """The day that is meant. 03/04/2022 can be two of them."""
    part = match.groupdict()
    month = _MONTHS.index(part["name"].lower()) + 1 if part.get("name") else int(part["m"])
    year, day = int(part["y"]), int(part["d"])
    orders = {(month, day), (day, month)} if "/" in match[0] else {(month, day)}
    found = set()
    for month_, day_ in orders:
        try:
            found.add(date(year, month_, day_))
        except ValueError:
            continue
    return frozenset(found)


def _take_dates(text: str) -> tuple[list[tuple[str, frozenset[date]]], str]:
    """The dates of a text, and the text without them."""
    found = []
    for pattern in _DATES:
        for match in pattern.finditer(text):
            if days := _calendar(match):
                found.append((match[0], days))
        text = pattern.sub(lambda match: " " * len(match[0]), text)
    return found, text


def _take_days(text: str) -> tuple[list[tuple[str, set[tuple[int, int]]]], str]:
    """The days without a year, as month and day, and the text without them."""
    found = []
    for pattern in _DAYS:
        for match in pattern.finditer(text):
            month, part = _MONTHS.index(match["name"][:3].lower()) + 1, match.groupdict()
            found.append((match[0], {(month, int(day)) for day in (part["d"], part.get("to")) if day}))
        text = pattern.sub(lambda match: " " * len(match[0]), text)
    return found, text


def _read(text: str) -> Iterator[_Number]:
    """The numbers of a text without dates."""
    text = _LIST.sub(lambda numbers: numbers[0].replace(",", " "), text)
    for pattern in _NOT_A_VALUE:
        text = pattern.sub(lambda match: " " * len(match[0]), text)
    for match in _NUMBER.finditer(text):
        if len(match[0]) > _LONGEST:
            continue
        whole, decimals = match["whole"].replace(",", ""), match["decimals"] or ""
        scale = Fraction(10) ** _SCALES[match["scale"].strip()] if match["scale"] else Fraction(1)
        value = Fraction(f"{whole}.{decimals}" if decimals else whole) * scale
        step = scale / 10 ** len(decimals)
        if match["divisor"]:
            value, step = value / int(match["divisor"]), Fraction(0)
        about = bool(_ABOUT.search(text[max(0, match.start() - _LONGEST) : match.start()]))
        yield _Number(
            match[0].strip(), value, step, match["percent"] is not None, about, bool(match["divisor"])
        )


def _minute(match: re.Match[str]) -> tuple[int, int]:
    """The hour and the minute on a clock with 24 hours."""
    hour, half = int(match[1]), (match[3] or "").lower()
    return (hour % 12 + (12 if half == "p" else 0) if half else hour), int(match[2])


class _Known:
    """The numbers and days in what the employee was given."""

    def __init__(self, exchange: Exchange):
        self.values: set[Fraction] = set()
        self.days: set[date] = set()
        self.wells: set[str] = set()
        self.short: set[str] = set()
        self.times: set[tuple[int, int]] = set()
        self.revisions: set[str] = set()
        for fact in (exchange.question, *exchange.facts):
            self._add(fact)
        # The person may write a number as a word, and the answer in digits.
        self.values.update(Fraction(_IN_WORDS[word]) for word in re.findall(r"[a-z]+", exchange.question.lower()) if word in _IN_WORDS)
        for fact in exchange.facts:
            if isinstance(fact, str):
                self.values.update(Fraction(_IN_WORDS[word.lower()]) for word in _MEASURED_IN_WORDS.findall(fact))
        # What P90 means may be explained: 90% of the outcomes lie at or below it.
        self.values.update(Fraction(match[1]) for name in exchange.names if (match := _NUMBERED.fullmatch(name)))
        self.years = {day.year for day in self.days}
        for words, step in (("next year", 1), ("last year", -1)):
            if words in exchange.question.lower():
                self.years |= {year + step for year in self.years}
        self.longest = max(exchange.lengths, default=0)
        self.counts = {length for length in exchange.lengths if 0 < length <= _MOST_COUNTED}

    def _add(self, fact: Any) -> None:
        if isinstance(fact, bool) or fact is None:
            return
        text = fact if isinstance(fact, str) else repr(fact)
        self.times.update((int(hour), int(minute)) for hour, minute in _RETURNED_TIME.findall(text))
        self.revisions.update(_REVISION.findall(text))
        found, rest = _take_dates(_cells(text))
        self.days.update(day for _, days in found for day in days)
        long = _LONG_NAME.findall(rest)
        self.wells.update(name.lower() for name in [*_WELL.findall(rest), *long])
        # "Well 45970" is short for it. A part with fewer digits could be any number.
        self.short.update(part for name in long for part in name.split("-") if len(part) >= _LONG_PART)
        for number in _read(rest):
            self.values.add(number.value)
            if number.percent:
                self.values.add(number.value / 100)

    def _near(self, value: Fraction, step: Fraction, digits: int = 0) -> bool:
        """`digits` of a decimal number: with two of them 0.12 is a rounded 0.117, and 3 is no rounded 3.4."""
        rounded, cut = digits > 1, digits > 2
        return any(
            value == known
            # 17/21 for a returned 0.8095238095238095.
            or (not step and abs(value - known) <= _SAME * abs(known))
            or (abs(value - known) <= step / 2 and (rounded or abs(value - known) <= _CLOSE * known))
            # Cut off in place of rounded: 0.809 for 0.8095238.
            or (cut and 0 <= known - value < step)
            for known in self.values
        )

    def supports(self, number: _Number) -> bool:
        if number.words in self.short:
            return True
        digits = len(re.sub(r"^[0.]+|\D", "", number.words)) if re.search(r"\.\d", number.words) else 0
        if self._near(number.value, number.step, digits):
            return True
        if number.percent:
            return self._near(number.value / 100, number.step / 100, digits)
        if (
            number.about
            and number.value
            and not number.exact
            and self._near(number.value, _last_place(number.value), _ROUNDED if number.value < _WHOLE_BELOW else 0)
        ):
            return True
        return number.value in self.counts or number.value in self.years


def _last_place(value: Fraction) -> Fraction:
    """What the last digit that is not a zero is worth: 1,000 for 87,000."""
    place = Fraction(1)
    while value % (place * 10) == 0:
        place *= 10
    return place


def _in_sentence(sentence: str, known: _Known) -> Iterator[str]:
    # An invented ID is found by `unknown_ids`.
    dates, rest = _take_dates(RECORD_ID.sub(" ", sentence))
    yield from (words for words, days in dates if not days & known.days)
    rest = _SHORTENED.sub(lambda name: " " if any(full.startswith(name[1]) for full in known.revisions) else name[0], rest)
    rest = _PLACES.sub(lambda place: " " if all(int(part) < known.longest for part in place.groups() if part) else place[0], rest)
    rest = _SPAN.sub(lambda span: " " if int(span[1]) == known.longest - 1 else span[0], rest)
    yield from (match[0].strip() for match in _TIME.finditer(rest) if _minute(match) not in known.times)
    short, rest = _take_days(_TIME.sub(" ", rest))
    for names in (_WELL, _LONG_NAME):
        rest = names.sub(lambda name: " " if name[0].lower() in known.wells else name[0], rest)
    in_a_year = {(day.month, day.day) for day in known.days}
    yield from (words for words, days in short if not days <= in_a_year)
    rest = _SLASHED.sub(lambda day: " " if (int(day[1]), int(day[2])) in in_a_year else day[0], rest)
    yield from (number.words for number in _read(rest) if not known.supports(number))


def unsupported_numbers(exchange: Exchange) -> list[Finding]:
    """Each number or date that is in no tool result, once, with the first sentence that has it."""
    known, found = _Known(exchange), {}
    for sentence in sentences(exchange.answer):
        for words in _in_sentence(sentence, known):
            found.setdefault(words, Finding("unsupported-number", words, sentence))
    return list(found.values())
