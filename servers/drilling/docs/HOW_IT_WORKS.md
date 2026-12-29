# Check supplied drilling options

Drilling loads the exact design, documents and policy under the current rights of the task. It checks dates and the identity of well, design and formation, then depths, units and datum, the coverage of the hole sections, required quoted lines and phases, hazards and offset wells. Component designs are references that the operator has. Drilling does not look into them, and checks no mechanical design.

International feet become metres exactly (1 ft = 0.3048 m). Each quoted line is quantity times rate, as an exact fraction. The total is rounded to cents once, half up. Days are the supplied phases, one after the other. The employee reads an exact value as a decimal, such as `2438.4`. The packet for the reviewer keeps the fraction, `12192/5`. Drilling computes no mud weight, no default rate, no drilling speed and no probability of a risk.

The employee writes observations and questions with quoted words. Drilling finds each quote and computes its position and hash, checks that every question and every required document is covered, and returns canonical unreviewed work. What is missing or conflicts stays as an exception and blocks the packet. [Published wells](PUBLIC_DATA.md) stand beside the documents and change nothing.

A separate enrolled drilling engineer inspects exactly this revision. A change request or a rejection cannot approve an earlier one. With current qualification and approval, one private record is kept. A restart or a repeated call returns the same receipt. A source or a reviewer whose rights ended stops the work.
