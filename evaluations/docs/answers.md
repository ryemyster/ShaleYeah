# Check what an employee says

A right result does not make a right answer. In rehearsals, small models gave correct values and then a sum, a date or a depth of
their own next to them. These checks compare an answer with what the tools returned. They ask no model, and they approve nothing.

```sh
uv run --locked python -m shaleyeah_evaluations.answers fixtures/answers/recorded-numbers.json
```

It prints how many cases passed, and for each other one what was missed or what was a false alarm.

## One case

| Field | Holds |
| --- | --- |
| `id`, `family`, `origin` | Its name, `control`, `edge` or `capability_boundary`, and where it comes from |
| `question` | What the person asked |
| `results` | What each tool returned for it: `tool` and `result` |
| `given` | Other facts that the employee had: the task, its records and earlier answers |
| `answer` | What the employee said |
| `expect` | What a check has to find, as `rule` and `words`. Empty for a correct answer |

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

## Add a case

Record a real answer, remove what is private, and write down what is wrong with it **before** you run the check. Use made-up or
permitted data only. If a correct answer fails, the check is wrong and not the answer: correct the rule, and keep the case.
