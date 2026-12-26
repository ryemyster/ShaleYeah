# What the words and values mean

| Field | Meaning |
| --- | --- |
| `record-title` | The interest of the lessee of record |
| `operating-rights` | The right to work the lease in a depth band. Its share is called the working interest here |
| `workingInterest` | The holder's share of the operating rights in this band |
| `royaltyBurden` | What goes to the lessor out of that share |
| `overridingBurden` | What goes to holders of an overriding royalty out of that share |
| `netRevenueInterest` | What is left: the working interest less both burdens |

## What a share is a share of

| `basis` | Meaning |
| --- | --- |
| `fraction-of-grantor` | A part of what the seller held at that moment |
| `fraction-of-whole` | A part of the whole tract |
| `working-interest` | The burden is a part of the holder's working interest |
| `whole` | The burden is a part of the whole |
| `null` | The instrument does not say. That is an exception, and no number follows from it |

The same words "one half" give different results on different bases. Say which one applies.

## Term of a lease

| `termStatus` | Meaning |
| --- | --- |
| `primary-term-not-ended` | The supplied end of the primary term is after the date of the examination |
| `holding-unknown` | The primary term has ended, and nobody has said whether the lease is held |
| `operator-reports-holding` | The operator says that it is held. No tool has checked production |
| `operator-reports-no-holding` | The operator says that nothing holds it |

None of these says whether a lease is valid or has expired in law.
