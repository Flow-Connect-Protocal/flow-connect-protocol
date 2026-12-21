# Changelog

All notable changes to the Flow Connect Protocol are recorded here. Protocol versions are dates (`YYYY-MM-DD`), as in MCP; a new date is published only for breaking changes. Additive changes are listed under the current draft.

## 2026-12-22

First public version, final and ready for production. It was first labelled Preview and was marked final the same day; its requirements no longer change, and later changes come as new dated versions.

- Four verbs over stateless HTTPS + JSON: **Discover**, **Call**, **Resume**, **Trigger**.
- System-declared **outcomes**, each with its own typed output, so flows branch deterministically without AI.
- Pending outcomes with polling (required) and signed resume callbacks (recommended).
- Triggers delivered as signed CloudEvents, able to start a run or wake a waiting one by correlation.
- Security baseline, reliability rules (idempotency, retries, deadlines), versioning and conformance levels.
- JSON Schemas (2020-12) for every message, and example manifests from several sectors and countries.
- AI skills so coding assistants can build FCP systems and hosts correctly.
- Clarified latency, idempotency of retryable problems, sunset timing, signing levels and 12 other points found while writing the AI skills.
- Clarified test and live hosts, cancelling after a final result, effects of drafts, state-read actions, trigger payload enums, locale in examples and test-mode refusals, from the first implementer's questions.
- Added contact.phone_attestation, so systems know whether a phone number was delivered by the channel, verified by the host, or neither.
- Named `invalid_input` (400) as the answer to a malformed `Idempotency-Key` (FCP-REL-009), with an example; contributed by @olaf6630 (#5).
