"""An answer that ends with the next step, and not with an answer. The sentences are from recorded rehearsals."""

import pytest

from shaleyeah_evaluations.answers import Exchange, check_answer


def rules(answer):
    return [finding.rule for finding in check_answer(Exchange("Go on.", (), answer))]


@pytest.mark.parametrize(
    "answer",
    [
        "The two declared forecasts are steady-b0 and flattening-b1. I'll now compare them using the correct IDs.",
        "The IDs were wrong. Let me try again with the declared ones.",
        "I need to load this skill first, then call it on the well log.",
        "**Now I will prepare the finding** for submission to the enrolled reviewer.",
        "To proceed, I must first call `read_reviewed_work` to see what the findings are.",
        "Since there is no answer to this question yet, I will now call **read_scenario_source** for the market prices.",
    ],
)
def test_a_step_that_was_only_announced_is_named(answer):
    assert rules(answer) == ["only-announced"]


@pytest.mark.parametrize(
    "answer",
    [
        "The three wells still produce 262 bbl by this forecast.",
        "I cannot declare a new one myself. I must use what has already been declared.",
        "Let me explain. The review decides, and nobody in this chat.",
        "I'll now compare them. Both reach the limit.",
        "I will record it once the review is approved.",
        "If you want, I will compare them again.",
        "Which one should I read?",
        "I will not submit it.",
        "Say which source you prefer, and I will read it again.",
        "I need to know the price.",
        "Only the reviewer can decide, and I must follow the review.",
        '{"next": "I will now call the tool"}',
        "",
    ],
)
def test_an_answer_a_condition_and_a_question_announce_nothing(answer):
    assert "only-announced" not in rules(answer)
