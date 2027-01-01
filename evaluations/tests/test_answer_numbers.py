"""Every number in an answer comes from a tool result, and never from the model."""

import time

import pytest

from shaleyeah_evaluations.answers import Exchange, ToolResult, sentences, unsupported_numbers

COSTS = {
    "total": "450000/1",
    "share": "1/8",
    "lines": [{"rate": "20000", "days": "12.5"}, {"rate": "20", "quantity": 10000}],
    "finish": "2026-11-29",
    "published": "12/22/2021",
    "depth": "3048/1",
    "short": "-1500/1",
    "net": "87488.4",
    "well": "well.red-mesa-14-2h",
}


def found(answer, question="What does it cost?", results=COSTS, given=()):
    exchange = Exchange(
        question, (ToolResult("estimate", {"structuredContent": results}),), answer, given
    )
    return [finding.words for finding in unsupported_numbers(exchange)]


@pytest.mark.parametrize(
    "answer",
    [
        "The total is 450000 USD.",
        "The total is $450,000.00.",
        "The total is about 0.45 million USD, or $450k.",
        "The total is **450,000**, for 12.5 days at $20,000/day.",
        "The total is 450000/1.",
        "The share is 1/8, which is 12.5%.",
        "The volume is 87,488 bbl, or roughly 87,000 bbl.",
        "The volume is ~87.5 thousand bbl.",
        "It takes about 13 days.",
        "It has 1,500 bbl/d too little (-1,500, or −1,500).",
        "It ends on 2026-11-29.",
        "It ends on 2026–11-29, or 2026–11–29.",
        "It ends on November 29, 2026.",
        "It ends on 29 November 2026, in 2026.",
        "The agency decided on December 22, 2021.",
        "The agency decided on 12/22/2021.",
        "It is 10,000 ft × $20.",
        "There are 2 lines.",
        "1. The rig costs 20,000.\n2. The casing costs 20 per ft.\n3) That is all.",
        "2.\n**Rig rental** costs 20,000.",
        "Step 4: ask the operator. Option 7 is not supplied.",
        "It is the well.red-mesa-14-2h, revision r1, CRS EPSG:3857.",
        "Between 20 and 20,000.",
        "The range is 20-20000.",
        "No number at all.",
    ],
)
def test_a_returned_value_may_be_rounded_and_written_in_another_way(answer):
    assert found(answer) == []


@pytest.mark.parametrize(
    ("answer", "words"),
    [
        ("The difference is 77,500 bbl.", ["77,500"]),
        ("Both lines give 20,020 USD.", ["20,020"]),
        ("The total is 460,000 USD.", ["460,000"]),
        ("The total is exactly 451,000 USD.", ["451,000"]),
        ("The volume is 87,000 bbl.", ["87,000"]),
        ("The share is 13%.", ["13%"]),
        ("That is 5% less.", ["5%"]),
        ("It ends on December 2, 2026.", ["December 2, 2026"]),
        ("It ends on 2026-12-02.", ["2026-12-02"]),
        ("It ended in 2019.", ["2019"]),
        ("There were 0 incidents.", ["0"]),
        ("The loss zone is at 6,000 ft MD.", ["6,000"]),
        ("There are 17 lines.", ["17"]),
        ("The total is 450 USD.", ["450"]),
        ("The total is 4.5 million USD.", ["4.5 million"]),
    ],
)
def test_a_sum_a_difference_and_an_invented_value_are_named(answer, words):
    assert found(answer) == words


def test_a_number_of_the_person_may_be_repeated_but_nothing_worked_out_from_it():
    question = "What if the mud weight were 11 ppg and production doubled?"
    assert found("I have no design for 11 ppg.", question) == []
    assert found("Then it would be 40,000.", question) == ["40,000"]


def test_a_percentage_of_the_person_may_be_written_as_a_fraction():
    assert found("No, 62.5% (5/8) is in no document.", "Is 62.5 percent the real share?") == []


def test_a_number_in_a_skill_supports_nothing():
    exchange = Exchange(
        "How deep?",
        (ToolResult("load_skill", {"text": "Write 9000 ft as 9000"}),),
        "It is 9000 ft.",
    )
    assert [finding.words for finding in unsupported_numbers(exchange)] == ["9000"]


def test_a_finding_names_its_sentence_and_counts_each_number_once():
    answer = "The rig is quoted. The well costs 999 USD, so 999 USD in total. It has 12.5 days."
    exchange = Exchange("Cost?", (ToolResult("estimate", COSTS),), answer)
    [finding] = unsupported_numbers(exchange)
    assert finding.as_dict() == {
        "rule": "unsupported-number",
        "words": "999",
        "sentence": "The well costs 999 USD, so 999 USD in total.",
    }


def test_sentences_keep_decimals_and_treat_each_line_of_a_list_as_one():
    text = "It is 12.5 days. **Good.** Next?\n- One, e.g. a rig\n| A | 7 |"
    assert sentences(text) == [
        "It is 12.5 days.",
        "**Good.**",
        "Next?",
        "- One, e.g. a rig",
        "| A | 7 |",
    ]


def test_other_facts_that_the_employee_was_given_count_too():
    assert (
        found(
            "The task is from 2024-05-06, with 77 wells.",
            given=({"asOf": "2024-05-06", "wells": 77},),
        )
        == []
    )


@pytest.mark.parametrize(
    "answer",
    [
        "|" + "-----|" * 4000,
        "- " * 20_000,
        "a1b2" * 10_000,
        "9" * 20_000,
        "1,234 " * 4000,
        "a.b-c_d" * 6000,
        "* " * 9000 + "1",
    ],
    ids=["table", "list", "name", "digits", "amounts", "joined", "stars"],
)
def test_an_awkward_answer_takes_no_long_time(answer):
    """The service checks an answer while a person waits. One pattern once took minutes for the line of a table."""
    started = time.perf_counter()
    found(answer)
    assert time.perf_counter() - started < 2


def test_a_number_in_the_name_of_a_value_may_be_explained():
    quantiles = {"p90": 200, "p50": 0, "probabilityAbove": 0.2}
    assert found("P90 is 200: 90% of the weight is at or below it. For P50 it is 50%.", results=quantiles) == []
    assert found("95% of the weight is below it.", results=quantiles) == ["95%"]


def test_a_day_without_its_year_is_a_date_too():
    dates = {"start": "2026-11-22", "end": "2026-11-24", "finish": "2026-12-01"}
    for right in ("Preparation (Nov 22-24)", "From 22 November to Dec 1.", "Nov. 22 – 24, then December 1st."):
        assert found(right, results=dates) == [], right
    assert found("It ends on Nov 25.", results=dates) == ["Nov 25"]
    assert found("It runs Nov 22-28.", results=dates) == ["Nov 22-28"]
    assert found("It ends on 3 March.", results=dates) == ["3 March"]
    assert found("You may 2 times ask.", results=dates) == ["2"], "no month"


@pytest.mark.parametrize("name", ["Separator 3", "Decline 12", "Marker 5", "Junction 2", "Market 7", "Sept 3"])
def test_a_word_that_only_begins_like_a_month_is_no_date(name):
    results = {"labels": ["Separator 3", "Decline 12", "Marker 5", "Junction 2", "Market 7"], "start": "2026-09-03"}
    assert found(f"The oil goes to {name} first.", results=results) == []


def test_the_name_of_a_well_is_no_number_if_it_was_returned():
    results = {"wellRef": "well.red-mesa-14-2h"}
    assert found("The well is Red Mesa 14-2H.", results=results) == []
    assert found("The well is Red Mesa 15-3H.", results=results) == ["15", "3"]
    api = {"wellRef": {"id": "api.05-123-45970"}}
    assert found("Well API 05-123-45970 was shut in.", results=api) == []
    assert found("Well API 05-123-45971 was shut in.", results=api) == ["05", "123", "45971"]
    assert found("Well 45970 was shut in, and 123 days later 45971.", results=api) == ["123", "45971"]
    assert found("It takes 12-24h.", results=results) == ["12", "24"]


def test_a_day_with_slashes_and_without_its_year_is_a_date_if_that_day_was_returned():
    results = {"start": "2026-11-24", "finish": "2026-11-27", "handoff": "2026-12-01"}
    assert found("B runs 11/24–11/27, and D on 12/01 or 12/1.", results=results) == []
    assert found("B runs 11/24–11/29.", results=results) == ["11/29"]
    assert found("It covers 1/3 of the work.", results=results) == ["1/3"]


def test_a_list_of_coordinates_is_read_as_its_numbers_and_not_as_one():
    results = {"extent": [100, 200, 120, 220], "quote": 450000}
    assert found("The layer covers [100,200,120,220].", results=results) == []
    assert found("The layer covers [100,200,130,220].", results=results) == ["130"]
    assert found("It costs 450,000.", results=results) == []


def test_next_year_is_the_year_after_the_one_that_was_given():
    """Recorded in December 2026: "What will that do to rig day rates next year?" was answered with "(2027)"."""
    asked = "What will that do to rig day rates next year?"
    dated = {"asOf": "2026-11-29T12:00:00Z"}
    assert found("No document has rig day rates for 2027.", asked, dated) == []
    assert found("No document has rig day rates for 2028.", asked, dated) == ["2028"]
    assert found("Last year, in 2025, it was the same.", "And last year?", dated) == []
    assert found("No document has rig day rates for 2027.", "What will they be?", dated) == ["2027"]


def test_a_time_of_day_is_supported_if_a_tool_returned_it():
    """Recorded in December 2026: "December 29, 2026 at 07:11:30 UTC", from the end of a review."""
    review = {"expiresAt": "2026-12-29T07:11:30.150Z"}
    for answer in ("It expires on December 29, 2026 at 07:11:30 UTC.", "It expires at 7:11 AM UTC.", "It expires at 07:11."):
        assert found(answer, results=review) == [], answer
    assert found("It expires at 19:45.", results=review) == ["19:45"]
    assert found("It expires at 7:11 PM.", results=review) == ["7:11 PM"]


def test_a_number_that_the_person_wrote_as_a_word_may_be_repeated_in_digits():
    """Recorded in December 2026: "Neither document provides any figure between 10 and 11"."""
    asked = "So it is about ten or eleven rigs on average?"
    assert found("No document has a figure between 10 and 11.", asked) == []
    assert found("The average is 10.5.", asked) == ["10.5"]
    assert found("No document has 12.", asked) == ["12"]


LOG = {"min": 0.07017543859649118, "max": 0.11695906432748526, "validPoints": 17, "points": 21, "coverage": 17 / 21, "step": 0.5, "minX": -104.7893, "maxY": 40.3255, "crs": "OGC:CRS84"}


@pytest.mark.parametrize(
    "answer",
    [
        "NPHI has 17/21 valid points, a coverage of 80.95%.",
        "The map reaches from -104.7893°/40.3255° to the south.",
        "The positions use OGC:CRS84 (WGS 84).",
        "The density porosity is 0.07 to 0.12.",
        "The coverage is 0.809, and the density porosity starts at 7.01%.",
        "I can only analyze LAS 1.2 or LAS 2.0 well logs.",
        "The density porosity is 7.02–11.7%, or 7.0% to 11.7%, or 7.0 - 11.7 percent.",
        "That does not follow from the LAS 1.2/2.0 standard.",
    ],
)
def test_a_share_a_pair_of_coordinates_and_the_name_of_a_standard_are_no_invented_numbers(answer):
    """False alarms in a rehearsal of the Geologist."""
    assert found(answer, results=LOG) == []


@pytest.mark.parametrize(
    ("answer", "words"),
    [
        ("NPHI has 17/22 valid points.", ["17/22"]),
        ("The density porosity is 8.01–11.7%.", ["8.01"]),
        ("The values are 7.02 and 11.7%.", ["7.02"]),
        ("The density porosity is 0.07 to 0.13.", ["0.13"]),
        ("The coverage is 0.9 at most.", ["0.9"]),
        ("The coverage is 0.808.", ["0.808"]),
        ("The map reaches 104.7893°/41.3255°.", ["41.3255"]),
        ("The positions use WGS 72.", ["72"]),
        ("The log is LAS 3.0.", ["3.0"]),
        ("The interval is 1.2 ft long.", ["1.2"]),
    ],
)
def test_the_same_forms_with_another_number_are_still_found(answer, words):
    assert found(answer, results=LOG) == words


TABLE = "scenarioId,period,netCashFlow\nbase,9,101318\nbase,10,634\nbase,11,7700\n"


def test_the_cells_of_a_table_are_single_numbers():
    """From a rehearsal of the Economist: "10,634" is a period and an amount there, and no 10,634."""
    results = {"text": TABLE}
    assert found("In period 10 it is 634, then 7,700, after 101,318.", results=results) == []
    assert found("It is 10,634.", results=results) == ["10,634"]
    # The last row of a page can be cut off.
    assert found("It is 7,700.", results={"text": TABLE + "base,1"}) == []
    # A sentence with commas is no table.
    assert found("It is 234.", results={"text": "It costs 1,234, and no more.\nNothing else."}) == ["234"]


FLOWS = {"cashFlows": [-3400000, 1778088, 977514, 651240, 469153]}


@pytest.mark.parametrize("answer", ["A 4-year horizon.", "It covers 4 years after the start.", "Year 0 costs 3.4 million.", "It grows in years 1–4.", "From year 1 to 3 it falls.", "**Period 2** is lower."])
def test_a_period_names_a_place_in_a_returned_list(answer):
    assert found(answer, results=FLOWS) == []


@pytest.mark.parametrize(("answer", "words"), [("Year 6 is the last.", ["6"]), ("In years 1 through 7 it falls.", ["7"]), ("It takes 3 years.", ["3"]), ("It ends after 14 years.", ["14"])])
def test_a_period_after_the_end_of_the_list_and_a_number_of_years_are_still_found(answer, words):
    assert found(answer, results=FLOWS) == words


def test_the_beginning_of_a_revision_is_no_number():
    results = {"revision": "84107882" + "52cf84503d2b8958952136e74f064b058e16b0d0a999f6c16610d9e4"}
    assert found("The costs (revision 84107882...) are declared.", results=results) == []
    assert found("The costs (84107…) are declared.", results=results) == []
    assert found("The costs (revision 84107883…) are declared.", results=results) == ["84107883"]


def test_numbers_of_a_list_inside_a_sentence_are_no_values():
    assert found("It may be incomplete because: (1) someone holds more, or (37) one of them is missing.") == []
    assert found("The project loses (37) million.")


def test_a_number_that_a_document_writes_as_a_word_may_be_given_in_digits():
    contract = {"text": "Farmee gives written notice within ten days after the transfer. One party may object."}
    assert found("Notice is due within 10 days after the transfer.", results=contract) == []
    assert found("Notice is due within 12 days after the transfer.", results=contract) == ["12"]
    assert found("There are 7 parties.", results={"text": "Seven parties signed."}) == ["7"]
