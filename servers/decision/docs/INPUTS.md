# Investment inputs

The owner supplies three normalized JSON exports: a case plan, an evidence corpus and a separate current policy. The private backend binding records their exact source-artifact metadata, hashes, task revision and current read/export rights. Its source files and configuration are owner-only files at absolute paths. The model selects task and source references; it cannot choose a local output path or credential.

The case plan identifies the project and analysis date, required evidence, questions, required cost IDs and the particular specialist inputs needed for this task. Each specialist requirement names its original customer/asset/task/employee scope, task revision, work artifact and review request/decision references. This does not impose a universal requirement that every specialist sign every opportunity.

The corpus contains original quoted sections, their dates and evidence revisions; original closed shared WorkProduct, ReviewRequest and ReviewDecision records; exported limitations and dissent; supplied economic values with units, period and valuation basis; required price/cost amounts with currency; comparable portfolio exposures; and unresolved or source-reported resolved conflicts. An original work can remain unreviewed while a separate exact human decision accompanies it. The backend preserves that distinction.

The policy declares the mandate and current operator-attested reviewer enrollment for each required specialist. It binds canonical work/request/decision hashes and authority policy versions. The investment packet does not independently authenticate another organization's professional review or certify its findings. Changing a source, mandate, reviewer enrollment or right invalidates the previous packet. Review ordering compares timezone-aware UTC instants; the declared analysis date uses the UTC calendar day for original evidence and decision cutoffs.

Amounts use nonnegative decimal currency strings with two cent digits. Economic metrics accept explicit signed decimal values with declared units, periods and bases. Zero remains a value; absent values remain unknown. No exchange rate, discount-rate conversion, missing cost, risk score or payback default is invented.

`loadInvestmentBinding` provides the real operator-file path. `createInvestmentSnapshotHook` accepts host-selected normalized public/internal JSON snapshots, current grants, a separately resolved credential when needed, audit and content checks. Offline API fixtures test that seam. They do not verify a paid vendor's API, source rights, mapping or redistribution permission. Licensed inputs require the operator's actual rights and permitted export; vendor-native paid access is unverified.

The schema definitions are in the Decision package's `src/investment-packet.ts`. The synthetic source records are documented under the employee's `tests/eval/fixtures/source-oracles.json`; they are examples, not operator data or industry thresholds.
