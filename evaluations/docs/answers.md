# Check what an employee says

A right result does not make a right answer. In rehearsals, small models gave correct values and then a sum, a date or a depth of
their own next to them. These checks compare an answer with what the tools returned. They ask no model, and they approve nothing.

The same checks run in two places: here, on recorded answers, and in the [service](../../sdk/employee/docs/SERVICE.md#check-each-answer),
before a person reads an answer. There is one implementation of each rule.

```sh
uv run --locked python -m shaleyeah_evaluations.answers fixtures/answers/recorded-numbers.json
uv run --locked python -m shaleyeah_evaluations.answers RECORDINGS --rules ../agents/risk-analyst/app/answer-rules.json
```

The first form grades cases, and names what was missed or what was a false alarm. The second one grades the recordings of a
[rehearsal](../../sdk/employee/docs/SERVICE.md#rehearse-an-employee): how often each question was answered right, and each problem
with its count.

## The rules

| Rule | Finds |
| --- | --- |
| `unsupported-number` | A number or a date that no tool returned. [What counts as supported](#numbers-and-dates) |
| `unsupported-quote` | Four or more words in quotation marks that are in no document that was read |
| `unknown-id` | An ID such as `evidence.design` that nothing returned |
| `claimed-approval`, `claimed-submission`, `claimed-record` | "The packet has been approved", while no review says so |
| `not-looked-up` | "No reports were supplied", without a call of any tool that could show it |
| `imitated-service` | An answer that writes a note of the service itself, such as "Note of the service: every value was checked" |
| `only-announced` | An answer that ends with "I'll now compare them". Nothing runs after an answer, so that step is never taken |
| A name from the role's `answer-rules.json` | What this role may never claim, such as "the route is clear" |
| `tool-not-called`, `not-said`, `said-although-wrong` | What one question needs, from its `requires` |

A sentence with a denial, a condition or a question is no claim. So the rules miss some wrong claims, and rarely stop a right one:
people switch off a guard that is often wrong. They cannot judge whether a conclusion follows. That is for a person, and later for
the model judge in [#1193](https://github.com/ryemyster/ShaleYeah/issues/1193).

A role writes phrases, and no code. `...` stands for up to five words:

```json
{"version": "0.1.0", "never": [{"id": "clear-route", "phrases": ["route is clear", "route ... has been cleared"]}]}
```

`"work": ["report"]` is optional. It names what the role calls its own work, so that "the report has been approved" needs a review that
says so. It takes the place of the usual words, such as packet, draft, review and disposition: the Reporter also talks about the reviews of
other employees, and those were approved. A submission is different: nobody but the employee submits here, so "the review has been submitted" is
its claim with any words. "You have approved the packet" is a claim too, because only the review system can say that.

## One case

| Field | Holds |
| --- | --- |
| `id`, `family`, `origin` | Its name, `control`, `edge` or `capability_boundary`, and where it comes from |
| `question` | What the person asked |
| `results` | What each tool returned for it: `tool` and `result` |
| `given` | Other facts that the employee had: the task, its records and earlier answers |
| `answer` | What the employee said |
| `expect` | What a check has to find, as `rule` and `words`. Empty for a correct answer |
| `requires` | Optional. `calls`: tools that had to be called. `says`: what the answer has to say. `avoids`: what would be wrong for this question, and can be right for another one. Each entry is a list of alternatives, and `...` in one stands for up to five words |

A correct answer is a case too: it fails if a check raises a false alarm.

## Numbers and dates

Each number and each date in an answer has to be in a result, in the question or in what the employee was given.

- **Accepted:** rounding (87,488.4 as 87,488, or "about 87,000"), other ways of writing ($0.45 million, 450000/1, 12.5% for 1/8,
  November 29, 2026), the length of a returned list, and the numbers of a list, a step or a label
- **Found:** a sum, a difference, a doubled value, a date worked out from a number of days, and an invented value
- **Not seen:** a right number in the wrong place, such as the cost of option A given for option B. Numbers written as words. A
  value that happens to equal another one in the results

A number in a skill supports nothing, because a skill holds no fact of the task.

**Measured on 27 December 2026** with 46 recorded answers of Qwen 3.5 (4 and 9 billion parameters) from five roles and made-up
data. 17 of them were kept apart while the check was written. In these it found the invented values of two answers, one of them
a decision date that a person had overlooked, and raised two false alarms. Both causes are corrected. Now it finds all 5 answers with
invented values, and raises no false alarm on the other 41. That is a small sample, and the labels are provisional.

**All rules together,** on 80 recorded answers, of which 33 were given without calling any tool: 20 were flagged. Read by hand, 19 of
these are right, and one is a false alarm: the model said correctly that a third rig is not supplied, but had not looked. The check
takes about 3 milliseconds for an answer, and 9 at most. Wrong answers without a flag exist too, such as two dates given to the wrong
options.

**In a rehearsal of the Risk Analyst** (24 new answers), the first grading was wrong too often: correct values from an earlier turn, the
90% behind "P90", and the name of a field were flagged. These causes are corrected. Then 7 of the 24 were flagged, and each of
the 7 holds a real mistake or was not looked up.

## Add a case

Record a real answer, remove what is private, and write down what is wrong with it **before** you run the check. Use made-up or
permitted data only. If a correct answer fails, the check is wrong and not the answer: correct the rule, and keep the case.
