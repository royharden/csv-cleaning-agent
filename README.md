# CSV Cleaning Agent

Operations teams moving accounts from CRM to billing need to catch ambiguous identities before they combine balances. Preview the links, review each hold, and prove that every cent is accounted for. The migration CLI writes a separate link file. It never edits either source.

![Rendered synthetic migration report with two links, six holds and zero delta](fixtures/demo/report.svg)

## Run the synthetic example

Use Node 24 and npm in the project directory. Install once with `npm ci --ignore-scripts`. Then run

```sh
node --import tsx scripts/migrate.ts demo
```

This command profiles [six CRM accounts](fixtures/demo/crm.csv) and [eight billing rows](fixtures/demo/billing.csv), compares two matching rules, applies the proposed links in memory, undoes the change and repeats it. Inspect the JSON locally. No server, login or API key is needed.

## Decide which links to accept

1. Provide UTF-8 comma-delimited files with consistent line endings, up to 5 MB and 20,000 records each. Use the exact header order in the examples. IDs must be unique per file and contain 1–64 ASCII letters, digits, underscores or hyphens. Supply USD cents as canonical signed integers up to 18 digits. Invalid widths, duplicate IDs, missing amounts and parser warnings stop the batch.
2. Run the preview below. It reports each column's empty, distinct and formula-like counts in header order. Names and email addresses are trimmed, lowercased and whitespace-normalized only for comparison. A link requires a supported email appearing once on each side and equal nonempty names. Keep both files unchanged.
3. Review the billing IDs in `holds`. B3 shares an address, B4 has a name conflict, B5 lacks an address, B6 lacks a CRM match and B7–B8 compete for one account. Check independent evidence and correct a separate source copy before previewing again. Never assign the first candidate merely to clear a hold.
4. Confirm source rows and cents equal imported plus held. To accept, replace DIGEST with the reviewed preview digest. Apply creates a new JSON relation containing billing ID, CRM ID and exact cents. Consumers must select the new file explicitly.

```sh
node --import tsx scripts/migrate.ts preview fixtures/demo/crm.csv fixtures/demo/billing.csv
node --import tsx scripts/migrate.ts apply fixtures/demo/crm.csv fixtures/demo/billing.csv DIGEST links.json
node --import tsx scripts/migrate.ts undo fixtures/demo/crm.csv fixtures/demo/billing.csv DIGEST links.json restored.json
```

**Rollback** requires the same source bytes, digest and unchanged link relation. Select the new empty `restored.json` as current to return to the original unlinked state. The previous file remains available. Existing output paths are refused. After interruption, quarantine any incomplete output, compare against a fresh preview and retry to a new path. This tool cannot reverse downstream writes. Limit file access using a private working directory. Digests detect inconsistent inputs. Anyone with the data can recompute them, so authorization rests with the local operator and filesystem permissions.

## How it works

The [migration module](scripts/migration.ts) uses the existing CSV parser and profile engine, indexes both sources by normalized email, partitions each billing record into a link or hold and reconciles integer totals with BigInt. The [CLI](scripts/migrate.ts) recomputes the plan on apply and verifies the entire relation on undo. Extend matching by adding a reason code, labelled cases and a repeat-run check before changing the rule. The [version 1 import summary](fixtures/demo/import-summary.json) is the local integration example. Only share the contract object. It contains counts, decimal strings for cents and one reason per held record. The rest of the preview includes identifiers.

## Measured results

One local Node 24.22.1 run on the bundled synthetic holdout. The four positive labels are B1–C1, B2–C2, B3–C3 and B4–C5. B5–B8 have no approved link. The baseline picks the first raw email hit. A miss counts against recall even if held for good reason.

| Method | Precision | Recall | False merges | Unresolved |
|---|---:|---:|---:|---:|
| First raw email hit | 2/5 (40%) | 2/4 (50%) | 3 | 3/8 |
| Unique email and name | 2/2 (100%) | 2/4 (50%) | 0 | 6/8 |

The new rule recovered B1 despite spacing and case, but withheld B4 despite a real name change. It imported 1,600 cents and held 1,400 including a refund. The difference from 3,000 source cents was zero. Undo restored zero links and both links replayed identically. One preview took 8.11 ms excluding startup. No model ran, so per-request inference cost and latency are inapplicable. These eight cases cannot establish real-world accuracy. Recycled addresses with identical names may still fool the matcher. Multiple invoices per account, fuzzy identities and live cutover require separate policies.

## Cleaning a single file

Run `npm run dev` on a private local machine. Load the sample, inspect the profile, propose rules, review each step, apply and inspect the invariant report. Undo restores recorded changes. The browser cleaner and CLI share parsing and profiling. They run independently. Paid browser planning, evaluation and server endpoints are disabled.

New browser sessions keep data in page memory. Save required artifacts before reload. **Upgrading from an earlier release** may leave originals and journals in IndexedDB on the old origin. This version neither reads nor deletes those records. Before cleanup, use the prior trusted offline build on the same browser profile and origin to recover needed downloads. Verify backups and obtain the data owner's approval before removing only the old `csv-cleaning-agent` database in browser storage tools.

The display CSV prefixes formula-like headers and cells with an apostrophe. Import as text and check spreadsheet settings. Raw downloads and journals may contain sensitive, executable spreadsheet values. Keep them private and out of spreadsheets. Check consistency with `npm run verify -- journal.jsonl original.bin verification.bin`. Journal hashes cannot prove authenticity.

Run `npm test`, `npm run lint` and `npm run build` for verification. This continuation uses the existing MIT-licensed parser, profiler, transformation and journal code. See [license](LICENSE) and [credits](NOTICE).
