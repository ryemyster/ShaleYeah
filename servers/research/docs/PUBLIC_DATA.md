# Import published documents

`import-publications` fetches rules and notices of the Federal Register, the daily journal of the US Government, and writes them as one private file of documents. A packet can then quote them word for word, like any document that you supply.

**It judges no relevance.** Which document matters for a question is your choice. The abstract is a summary by the agency, and not the text of the rule. For what a rule demands, use the [regulations](../../legal/docs/PUBLIC_DATA.md) of the Legal Analyst.

[Public data](../../../docs/public-data.md#published-documents) lists the source and others that were looked at.

## Import documents

1. **Find the documents** on [federalregister.gov](https://www.federalregister.gov/), and note their numbers, such as `2026-21346`.
2. **Copy the example** [`import-publications.json`](../examples/import-publications.json) to a private place (`chmod 600`). Its two sources show the address: only the number changes, and the list of fields stays as it is.
3. **Fetch each address once** and note its hash: `curl -s "<address>" | shasum -a 256`
4. **Fill in the settings:**

   | Setting | Meaning |
   | --- | --- |
   | `connectorConfiguration.sources` | One entry for each document, with the hash and the time when you fetched it |
   | `usagePolicy` | The same one as in your [binding](INPUTS.md#name-the-three-files). A grant covers one usage policy only |
   | `outputId`, `outputFile` | The file's evidence ID, and where it is written. An existing file is never replaced |

5. **Build and run it:**

   ```sh
   pnpm build
   RESEARCH_IMPORT_FILE=/absolute/private/import.json node dist/import-publications.js
   ```

6. **Use it.** Copy what it prints into `sources` of your binding. Add its ID and revision to the inputs of the task, and its ID to `sourceIds` of the grant. A task can have up to 13 such files. Then name each document that a question needs in `requiredDocumentIds` of the plan, or in `optionalDocumentIds`. No finding can quote a document that the plan does not name.

## What a document looks like

| Field | Where it comes from |
| --- | --- |
| `id` | `federal-register.` and the document number |
| `revision`, `publishedAt` | The day of publication. The service gives no time, so the time is midnight UTC |
| `publisher` | The agencies, as the service names them. If that is longer than 128 characters, it is `Federal Register` |
| `dataAsOf` | Always unknown. The service does not say it, and the packet shows that as a gap |
| Sections `title`, `abstract`, `action`, `dates` | The published words. A part that a document does not have is left out |

## What stops an import

Nothing is filled in, and no file is written.

| Reason | Meaning |
| --- | --- |
| `revision_mismatch` | The answer changed since you noted the hash. Look at it, then register the new hash |
| `source_unavailable` | No such document, or no answer |
| `invalid_publication` | The answer has no number, date, address, agency or title |
| `duplicate_publication` | The same document is listed twice |

## Checked with real data

On 28 December 2026 the built command fetched two documents of the Bureau of Ocean Energy Management live: the rule 2026-21346 and the notice of a lease sale 2026-13779. A second program, written separately, found the same words in all eight sections. No research professional has judged the documents or their use.
