# Open HTML Artifact Sharing Benchmark Protocol 2026

Version 1.4 · Updated 2026-10-19 · Raunaq Naidu, HTML Docs · CC0 1.0

Canonical edition: [www.html-docs.com/guides/html-artifact-sharing-benchmark](https://www.html-docs.com/guides/html-artifact-sharing-benchmark)

This vendor-neutral protocol tests ten parts of an HTML artifact sharing workflow with one frozen fixture, three user roles, a conservative scoring rule, and saved primary evidence. It publishes no vendor results or rankings.

## What to download

- [Frozen HTML fixture](https://www.html-docs.com/research/html-artifact-sharing-benchmark-fixture-2026.html), fixture ID `HASB-2026-F1`
- [Blank CSV scorecard](https://www.html-docs.com/research/html-artifact-sharing-benchmark-scorecard-2026.csv)
- [Run worksheet](https://www.html-docs.com/research/html-artifact-sharing-benchmark-run-template-2026.md)
- [Result JSON Schema](https://www.html-docs.com/research/html-artifact-sharing-benchmark-result-schema-2026.json)
- [Valid blank result example](https://www.html-docs.com/research/html-artifact-sharing-benchmark-result-example-2026.json)
- [Protocol JSON](https://www.html-docs.com/research/html-artifact-sharing-benchmark-2026.json)

Verify the fixture before every run:

```text
SHA-256 fe6f01956e9ac8e8424872bb40d862e5852d9ff3d28d359066045aed45dc3fb8
Bytes   5047
```

## Method

1. Download the versioned fixture and verify its checksum.
2. Start clean. Record the product, plan, test date, browser, region, account requirement, and payment requirement.
3. Test as publisher, signed-out reviewer, and API, CLI, or MCP client where supported.
4. Save the tested URL, elapsed time, response or screenshot, documentation URL, and limitation for every score.
5. Recheck prices and plan limits on the access date. Do not carry volatile facts forward without a fresh primary source.
6. Disclose the tester’s relationship to every evaluated product. Label first-party results as first-party.

Start timing before account setup, installation, or upload. Stop when a second person can open the first reviewable URL. Record human waiting time separately from active setup time.

## Ten tests

| ID | Criterion | Reproducible test |
|---|---|---|
| B1 | Durable URL | Publish a revision and confirm the original HTTPS URL still resolves to the current artifact. |
| B2 | Rendered review | Open the artifact signed out and complete its primary interaction without downloading a file. |
| B3 | Contextual feedback | Attach feedback to a section or passage, reload, and confirm that the context is preserved. |
| B4 | Version recovery | Create two revisions, identify both, and restore or export the earlier state. |
| B5 | Agent read and update | Use a documented API, CLI, or MCP interface to read state and update one defined region. |
| B6 | Access control | Verify the declared public, unlisted, or restricted state in a separate signed-out session. |
| B7 | Sharing metadata | Record the canonical URL, robots directive, title, description, and preview image exposed by the page. |
| B8 | Portability | Export the artifact and verify that its meaningful content remains usable outside the product. |
| B9 | Setup time | Measure from a clean start until a second person can open the first reviewable URL. |
| B10 | Price transparency | Record the tested plan, price source URL, access date, and any limit encountered during the run. |

## Scoring

| Score | Label | Rule |
|---|---|---|
| 2 | Reproducible pass | The test succeeds through a documented, generally available workflow and the evidence is saved. |
| 1 | Qualified pass | The outcome is possible but requires a documented workaround, higher plan, or material side channel. |
| 0 | Not verified | The capability is absent, the test fails, or the available evidence is insufficient. |

Do not rank products with missing evidence. Publish individual test records, plan constraints, access dates, and the tester relationship beside any aggregate score.

## Result validation

The draft 2020-12 JSON Schema requires all ten criterion IDs exactly once, binds each score to its status, requires evidence for a pass, preserves the tested plan and environment, and makes the tester relationship explicit.

Download the schema beside a completed result and run:

```sh
npx --yes \
  --package=ajv-cli@5.0.0 \
  --package=ajv-formats@3.0.1 \
  ajv validate --spec=draft2020 \
  -c ajv-formats \
  -s html-artifact-sharing-benchmark-result-schema-2026.json \
  -d your-result.json
```

The supplied example is intentionally blank and contains no vendor result.

## Citation

Naidu, Raunaq. “Open HTML Artifact Sharing Benchmark Protocol 2026.” HTML Docs, version 1.4, updated 19 Oct. 2026. https://www.html-docs.com/guides/html-artifact-sharing-benchmark

- [BibTeX](https://www.html-docs.com/research/html-artifact-sharing-benchmark-2026.bib)
- [Citation File Format](https://www.html-docs.com/research/html-artifact-sharing-benchmark-2026.cff)

This protocol is released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
