---
name: drilling-program-review
description: Explain the supplied drilling options, with their hole sections, depths, diameters, component designs, quoted costs and days. Use for questions about the program, MD or TVD, units and datum, casing or mud, what an option costs or how long it takes, or a comparison of options.
metadata:
  version: "1.0.0"
---

# Review the program, its costs and its days

## Get the evidence

Call the tools before you answer, also if an earlier answer in this conversation seems to have the value.

1. With the exact task ID and revision, call the tool that the question needs:
   - `design_drilling_program` for sections, depths, diameters, units, datum and component designs.
   - `estimate_well_costs` for quoted lines, totals and the days of each phase.
2. If a call reports a blocker, give its `code` and what it means. Do not try again unless the result says `retryable`,
   and do not describe what you could not read.

## Report

- One line for each option, with its label.
- **Depths.** The operator's value stands beside the exact one in metres, such as `bottomMd` and `bottomMdMetres`. Give the
  operator's value with its unit and datum. Say MD or TVD every time. If a TVD is missing, say that it is missing: the MD
  does not replace it.
- **Components.** `casingDesignRef`, `mudDesignRef` and `completionDesignRef` name designs that the operator has. Nothing
  here says what is in them. `null` means that none was supplied. `engineeringValidation` is `not-performed`: say so when
  someone asks whether a design is sound.
- **Costs.** `totalExact` is the sum of the required quoted lines, in `currency`. Say what the quote leaves out. It is
  neither the cost of the well nor an AFE. A total of `null` is unknown: name the line that is missing.
- **Days.** `totalDays` adds the supplied phases one after the other. It is no drilling speed and no plan for the rig.

## When `exceptions` is not empty

Give the exceptions before the numbers, each in plain words: which option or document, what is wrong, and what it leaves
open. The skill `drilling-risk-review` explains each code.

## A question with another value

If someone asks "what if the mud weight were 11" or "what if the rig cost 25000 a day", say that no tool calculates it:
the operator has to supply an option or a quote that says so. Do not work it out.

## Finish

Say that the numbers follow from the design and quotes that the operator supplied, and that an engineer has to judge the
design. Never call an option better, sound or safe.
