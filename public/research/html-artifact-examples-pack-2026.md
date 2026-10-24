# Open HTML Artifact Examples Pack 2026

Version 2.2 · Updated 24 October 2026 · CC0 1.0

This pack contains five dependency-free HTML artifact pairs. Each source file is a portable starting artifact. Its matching revised file addresses one clearly labeled demonstration review prompt so the change can be inspected without a fabricated customer, reviewer, testimonial, or outcome.

## Method

1. Start with one dependency-free, single-file HTML artifact.
2. Record one specific demonstration review prompt.
3. Revise only what is needed to address that prompt.
4. Publish the source, revised result, prompt, and concise revision note.
5. Record SHA-256 checksums for every downloadable file.

The examples are synthetic demonstrations. They do not claim customer use, human review, or measured outcomes.

## Examples

### Product roadmap

- [Source HTML](https://www.html-docs.com/research/html-artifact-examples/roadmap-source.html)
- [Revised result](https://www.html-docs.com/research/html-artifact-examples/roadmap-revised.html)
- Review prompt: Make ownership and uncertainty scannable without turning the page into a project-management app.
- Revision: Added owner labels, confidence states, and a decision-needed callout.

### Incident retrospective

- [Source HTML](https://www.html-docs.com/research/html-artifact-examples/incident-retrospective-source.html)
- [Revised result](https://www.html-docs.com/research/html-artifact-examples/incident-retrospective-revised.html)
- Review prompt: Separate observed facts from causes and make every follow-up action accountable.
- Revision: Split evidence from analysis and added owners plus due dates to each action.

### API integration guide

- [Source HTML](https://www.html-docs.com/research/html-artifact-examples/api-integration-guide-source.html)
- [Revised result](https://www.html-docs.com/research/html-artifact-examples/api-integration-guide-revised.html)
- Review prompt: Help a first-time integrator reach a successful request without guessing hidden prerequisites.
- Revision: Added copyable setup steps, response expectations, and a troubleshooting table.

### Research comparison

- [Source HTML](https://www.html-docs.com/research/html-artifact-examples/research-comparison-source.html)
- [Revised result](https://www.html-docs.com/research/html-artifact-examples/research-comparison-revised.html)
- Review prompt: Make the evidence trail as easy to inspect as the recommendation.
- Revision: Added source dates, confidence notes, and an explicit limitations section.

### Customer onboarding plan

- [Source HTML](https://www.html-docs.com/research/html-artifact-examples/customer-onboarding-source.html)
- [Revised result](https://www.html-docs.com/research/html-artifact-examples/customer-onboarding-revised.html)
- Review prompt: Clarify who owns each handoff and how the team knows the rollout is healthy.
- Revision: Added accountable roles, measurable exit criteria, and escalation contacts.

## Download and verify

- [Complete ZIP bundle](https://www.html-docs.com/research/html-artifact-examples-pack-2026.zip)
- [JSON manifest](https://www.html-docs.com/research/html-artifact-examples-pack-2026.json)
- [JSON Schema](https://www.html-docs.com/research/html-artifact-examples-pack-schema-2026.json)
- [SHA-256 manifest](https://www.html-docs.com/research/html-artifact-examples-pack-2026.sha256)
- [BibTeX](https://www.html-docs.com/research/html-artifact-examples-pack-2026.bib)
- [Citation File Format](https://www.html-docs.com/research/html-artifact-examples-pack-2026.cff)

Verify the archive, extract it, then verify every included source, revision, and README:

```sh
shasum -a 256 html-artifact-examples-pack-2026.zip
unzip html-artifact-examples-pack-2026.zip
cd html-artifact-examples-pack-2026
shasum -a 256 -c CHECKSUMS.sha256
```

Expected archive SHA-256:

```text
da6b181cd634a59f9e608c3f25dafeabd1762b1205a0b053a278a2183503ba3a
```

Validate the public manifest against the draft 2020-12 schema:

```sh
npx --yes --package=ajv-cli@5.0.0 --package=ajv-formats@3.0.1 \
  ajv validate --spec=draft2020 -c ajv-formats \
  -s html-artifact-examples-pack-schema-2026.json \
  -d html-artifact-examples-pack-2026.json
```

## License and citation

Released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

Naidu, Raunaq. “Open HTML Artifact Examples Pack 2026.” HTML Docs, version 2.2, updated 24 Oct. 2026. https://www.html-docs.com/guides/html-artifact-examples-pack

Copy-ready Markdown:

```md
[Open HTML Artifact Examples Pack 2026](https://www.html-docs.com/guides/html-artifact-examples-pack) — Raunaq Naidu, HTML Docs, version 2.2, updated 24 Oct. 2026.
```
