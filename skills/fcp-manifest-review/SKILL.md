---
name: fcp-manifest-review
description: Reviews a Flow Connect Protocol (FCP) manifest, or the change between two versions of one, against the FCP specification. Runs the repository's validator (JSON Schemas plus the manifest checks M1-M14), then reviews what tools cannot - outcome coverage, outputs per outcome, honest effects, sensitive fields, origin rules, latency and real-time fit, internationalisation and security - and classifies every change between two versions as breaking or compatible under the versioning rules, checking revision bumps, deprecation and sunset dates. Produces a findings list with severities (blocker, should-fix, nit), each citing a requirement ID or check. Use when asked to "review this manifest", "check my /.well-known/fcp", "is this FCP change breaking?", "do I need a new revision?", "audit this FCP system before release", or to review a pull request that touches an FCP manifest or action document.
---

# FCP manifest review

You review FCP manifests: a single manifest, or a change between two versions. The output is a findings list a developer can act on, every finding citing the rule it rests on. The spec (FCP `2026-12-22`, Preview) is the authority: https://github.com/Flow-Connect-Protocal/flow-connect-protocol/blob/main/spec/2026-12-22/index.md. Requirement IDs and their text: https://raw.githubusercontent.com/Flow-Connect-Protocal/flow-connect-protocol/main/spec/2026-12-22/requirements.json.

## Severity

| Severity | Meaning | Examples |
|---|---|---|
| **blocker** | Violates a MUST, fails validation, or breaks flows already published | schema error; an M-check fails; a breaking change inside an existing revision (FCP-VER-005); a revision removed before the end of its sunset date (FCP-VER-008); effects that hide a write (FCP-SEC-029); an `href` or `status_url` on another origin (FCP-SEC-015) |
| **should-fix** | Violates a SHOULD, or is legal but will hurt authors, hosts or people | no example for an outcome (FCP-DISC-025); personal data not marked sensitive (FCP-SEC-026); a business "not found" sent as a problem instead of an outcome; `slow` without a pending outcome (unusable on real-time channels) |
| **nit** | Style, clarity, or an unnecessary step | a new revision with no breaking change; a vague title; a short title that could be clearer |

When unsure between two severities, choose the higher one and say why.

## Workflow

```
- [ ] 1 Get the inputs        - [ ] 4 Review by hand (references/review-checklist.md)
- [ ] 2 Run the validator     - [ ] 5 If two versions: classify changes (scripts/diff-manifests.mjs)
- [ ] 3 Check served headers  - [ ] 6 Write the report (templates/review-report.md)
```

### 1. Get the inputs

The manifest JSON (file or URL), any action detail documents it references by `href`, and for a change review the previous version (from git: `git show <base>:path/to/manifest.json > old.json`). Ask for the system's purpose if it is not obvious: you need it to judge effects and outcomes.

### 2. Run the validator

The repository's validator checks the JSON Schemas and every manifest check of §3.7 that can be tested offline, plus level rules (pending outcomes need `async`, `x-fcp-options` needs `options`, triggers need `triggers`, conversational context needs `conversational`). Run it through this skill's wrapper, which needs a local clone of the FCP repository with `npm install` done:

```sh
node scripts/validate-manifest.mjs --fcp-repo /path/to/flow-connect-protocol manifest.json
node scripts/validate-manifest.mjs --fcp-repo /path/to/flow-connect-protocol https://api.example.com/.well-known/fcp
node scripts/validate-manifest.mjs --header "X-Api-Key: …" https://api.example.com/.well-known/fcp   # manifest varies by credentials
```

(`scripts/` is this skill's folder; inside the FCP repository `--fcp-repo` can be left out.) Every error is a **blocker**. Read every warning and decide; most are should-fix. The validator cannot see: whether `system.id` is under a domain the operator controls (M2), whether effects are true (FCP-SEC-029), whether outcomes are complete, or anything about the live HTTP behaviour.

If the wrapper cannot run (no clone, no Node.js), validate by hand against `schema/2026-12-22/manifest.schema.json` and `action.schema.json` with any JSON Schema 2020-12 validator, then go through M1–M14 in the checklist. Say in the report that the automated validator was not run.

### 3. Check the served headers (live manifests only)

For a URL, the wrapper also checks HTTPS (FCP-SEC-001), no redirect, `Content-Type: application/json`, `ETag` and `Cache-Control` with `max-age` (FCP-DISC-017), detail documents' `Content-Type`, `ETag` and `Cache-Control` with `max-age` (FCP-DISC-023), and the 1 MiB limit (FCP-DISC-022). By hand: a request with `If-None-Match` set to the ETag returns 304 (FCP-DISC-018); if the manifest varies by credentials or `Accept-Language`, `Vary` names them and `Cache-Control` is `private` when it varies by credentials (FCP-DISC-029).

### 4. Review by hand

Work through [references/review-checklist.md](references/review-checklist.md): the M1–M14 table (what the validator covers and what needs a person), then outcomes, outputs, inputs, effects, latency, context and privacy, security and origins, triggers, internationalisation, examples, and the level and profile claims. Read every action as a flow author would: can every way this action ends be told apart by outcome name alone, and is there an output field for every value a flow needs?

### 5. Classify changes (two versions)

```sh
node scripts/diff-manifests.mjs old.json new.json [--today YYYY-MM-DD]
```

The script compares every action and trigger by `id` and `revision`, tags each change `breaking`, `compatible`, `check` or `info` under §11.2, and reports verdicts: a breaking change inside an existing revision (FCP-VER-005), a revision removed before the end of its sunset date (FCP-VER-008), a revision number not higher than published ones (FCP-VER-006), a deprecated revision without `sunset` (M13) or `replaced_by` (FCP-VER-007), a sunset less than 12 months after the deprecation is first published (FCP-VER-008), a sunset moved earlier (FCP-VER-008), and a new revision that did not need to exist (nit). It reads detail documents from an `actions/` folder next to each file. An enum value added to an output or a trigger payload is `breaking` (for a trigger payload, it always needs a new trigger revision). Judge every `check` line yourself: the script compares structure and cannot prove that a pattern or a range only widened. To check a sandbox against its live manifest (FCP-PROF-037), diff the two: only `capabilities`, `auth` and `base_url` lines should appear. The rules in full: [references/breaking-changes.md](references/breaking-changes.md).

Also review the new version as a whole (steps 2 to 4): a compatible change can still add a new problem.

### 6. Write the report

Use [templates/review-report.md](templates/review-report.md). Rules:

- One finding per problem, ordered blockers first. Each has: severity, location (JSON Pointer into the manifest, such as `/actions/2/outcomes/1`), what is wrong, the rule (requirement ID, M-check or §), and the concrete fix.
- Quote the requirement only when the exact wording matters; otherwise cite its ID.
- Say what you could not check (live headers, domain control, actual system behaviour) and how to check it.
- Do not invent rules. If something looks wrong but no requirement covers it, make it a nit or a question and say there is no rule. If the spec itself looks ambiguous, say so instead of guessing.
- End with a verdict: **ready**, **ready after should-fixes**, or **not ready (blockers)**.

## Common findings

| Finding | Severity | Rule |
|---|---|---|
| Missing record answered as 404 problem instead of a negative outcome (seen in docs or examples) | blocker | FCP-OUT-001, Appendix A.4 |
| An action declared `["reads"]` that sends a message or changes state | blocker | FCP-SEC-029 |
| `money` effect missing on an action that charges or refunds | blocker | FCP-SEC-029, §2.9 |
| Output money as a number or decimal string | blocker | FCP-DISC-011 |
| Phone without `format: e164`, date-time without offset | blocker | FCP-DISC-011 |
| `latency: deferred` without a pending outcome | blocker | FCP-OUT-005 |
| A pending action whose operation takes hours or days declared `instant`, `interactive` or `slow` (the class counts to the final outcome, not the 202) | blocker | FCP-DISC-012, §2.10 |
| A pending outcome whose `resolves_to` misses a way the operation can end (e.g. expiry) | should-fix | §5.3, FCP-OUT-002 |
| Outcome with no example | should-fix | FCP-DISC-025 |
| Personal data (names, phones, IDs, addresses, tokens) without `x-fcp-sensitive` | should-fix | FCP-SEC-026 |
| A context field requested `required` that the action could do without | should-fix | FCP-CALL-016, FCP-SEC-025 |
| `contact.phone` requested where `contact.ref` would do | should-fix | FCP-PROF-006 |
| An optional outcome that flows must handle for correctness (payment failed) | should-fix | §5.5 |
| `additionalProperties: false` on outputs | nit (explain the cache risk) | FCP-VER-013, FCP-DISC-021 |
| Short title over 20 characters | blocker | M8 |
| Text in a language not listed in `languages` | blocker | M5 |
