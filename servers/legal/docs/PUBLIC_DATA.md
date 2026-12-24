# Import federal regulations

`import-regulations` fetches sections of the Code of Federal Regulations (CFR) and writes them as one private file of documents. A memo can then cite them word for word, like any document that the operator supplies.

**It decides nothing about the law.** Which jurisdiction, territory and activity a section applies to is your statement, and so is that somebody checked it. Whether a section supports a conclusion is for counsel.

It reads two official sources of the US Government, without a key:

| Source | What it gives |
| --- | --- |
| [govinfo.gov](https://www.govinfo.gov/app/collection/cfr), the Government Publishing Office | The exact text of a section in the official yearly edition |
| [eCFR](https://www.ecfr.gov/developers/documentation/api/v1), the versions service | The dates on which the text of that section changed |

[Public data](../../../docs/public-data.md#laws-and-rules) lists the other sources that were looked at. State rules and court decisions are not connected: supply them as documents of your own.

## Import sections

1. **Find the address of each section.** Title 43 has its editions on 1 October, titles 30 and 40 on 1 July. Open the section on govinfo.gov and take the address of its XML file:

   ```text
   https://www.govinfo.gov/content/pkg/CFR-2025-title43-vol2/xml/CFR-2025-title43-vol2-sec3162-7-1.xml
   https://www.ecfr.gov/api/versioner/v1/versions/title-43.json?part=3160&section=3162.7-1
   ```

2. **Fetch each address once** and note its hash: `curl -s "<address>" | shasum -a 256`
3. **Copy the example** [`import-regulations.json`](../examples/import-regulations.json) to a private place (`chmod 600`) and fill it in:

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | Two entries for each section: its text (`cfr`) and its versions (`json`), with the hash and the time when you fetched them |
   | `usagePolicy` | The same one as in your [binding](INPUTS.md#name-the-three-files). A grant covers one usage policy only |
   | `outputId`, `outputFile` | The file's evidence ID, and where it is written. An existing file is never replaced |
   | `regulations` | For each section: which two sources belong to it, the IDs that you use for its jurisdiction, territory and activity, and `sourceStatus` |

   Leave `sourceStatus` at `unverified` until somebody has checked that the section applies. Until then it can support a question, but no requirement.

4. **Build and run it:**

   ```sh
   pnpm build
   LEGAL_IMPORT_FILE=/absolute/private/import.json node dist/import-regulations.js
   ```

5. **Use it.** Copy what it prints into `sources` of your binding. Add its ID and revision to the inputs of the task, and its ID to `sourceIds` of the grant. A task can have up to 13 such files. To require a section for a question, name `cfr.<title>.<section>` and the date of the edition in `requiredDocumentRefs` of the checklist.

## What the dates mean

- **The text is that of the edition.** `effectiveFrom` is the last day up to then on which the eCFR changed the section. `effectiveUntilExclusive` is the first change after it. A matter with a later date then finds the section expired, and needs the newer edition.
- **No later change means:** none was known when you fetched the versions. Fetch them again before you rely on it.
- **The eCFR's date is not always the legal one.** It can be a day later than the date in the Federal Register, and its history begins in December 2016. If your date is close to a change, read the Federal Register page that the notes name.
- **The publisher's notes** are a part of their own, `publisher-notes`. They hold the history and may announce a change. They never support a requirement.

## What stops an import

Nothing is filled in, and no file is written.

| Reason | Meaning |
| --- | --- |
| `conflicting_evidence` | The file is no CFR section, or it holds a table, picture, formula or footnote that plain text cannot show in full. Supply such a section yourself |
| `revision_mismatch` | The file changed since you noted the hash. Look at it, then register the new hash |
| `source_unavailable` | No such file, or no answer. govinfo.gov redirects an address that does not exist |
| `versions_mismatch` | The versions belong to another section, or the section had been removed |
| `invalid_versions` | The eCFR gave another answer than expected |
| `duplicate_section` | The same section and edition is listed twice |

## Checked with real data

On 24 December 2026 the built command fetched 43 CFR 3162.7-1 live, with its dates. The reader was also run on three whole volumes of the 2025 edition: title 43 volume 2, title 30 volume 2 and title 40 volume 25. It read 5,286 of 6,024 sections, and every word of them was kept. It refused the others: 327 hold a table, picture, formula or footnote, 207 are reserved, and 204 have no text or no clear number. No lawyer has judged the text, the dates or their use.
