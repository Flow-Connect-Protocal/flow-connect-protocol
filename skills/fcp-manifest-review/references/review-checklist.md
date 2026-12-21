# Manifest review checklist

For FCP `2026-12-22`. "Validator" means the repository's `scripts/validate.mjs`, run through this skill's `scripts/validate-manifest.mjs`. Anything marked **person** needs your judgement.

## Contents

- [Manifest checks M1 to M14](#manifest-checks-m1-to-m14)
- [Level and profile claims](#level-and-profile-claims)
- [Outcomes](#outcomes)
- [Outputs](#outputs)
- [Inputs](#inputs)
- [Effects](#effects)
- [Latency and real-time fit](#latency-and-real-time-fit)
- [Context and privacy](#context-and-privacy)
- [Security and origins](#security-and-origins)
- [Triggers](#triggers)
- [Internationalisation](#internationalisation)
- [Examples](#examples)
- [Lifecycle](#lifecycle)
- [Serving](#serving)

## Manifest checks M1 to M14

§3.7. A failed check is a blocker; hosts reject the whole document (FCP-DISC-026).

| Check | Rule | Who checks |
|---|---|---|
| M1 | Action ids and outcome names match `^[a-z][a-z0-9_]{0,63}$` | validator (schema) |
| M2 | `system.id` reverse-DNS under a domain the operator controls; every trigger `type` starts with `system.id` + `.` | validator (prefix); **person** (domain: does the operator own the domain the id reverses? `example.*` ids are for examples only) |
| M3 | `fcp` is the protocol version followed; `capabilities` contains `core` | validator |
| M4 | `base_url` absolute https, no query, fragment or trailing slash | validator (schema) |
| M5 | Every language map has the default language; keys listed in `languages` | validator |
| M6 | `input`, `output`, `payload` roots are `type: object`; `$ref`s local or into the shared definitions | validator |
| M7 | `input` and `filter` use only the input subset (§2.4): no `$schema` or `$id`; every `oneOf` branch a labelled constant (`const`, `title`, optional `x-fcp-short-title`, nothing else) | validator (schema) |
| M8 | `x-fcp-*` only where allowed, valid values (`x-fcp-secret` and `x-fcp-static` only as `true`); short titles ≤ 20 characters in every language | validator |
| M9 | ≥ 1 outcome; names unique; none named `error` or `timeout`; each has `name`, `class`, `title`, `output` | validator |
| M10 | `per_item_of` → array of strings or objects with string `id`, never on pending; `enabled_by` → boolean | validator |
| M11 | `connection_test` names a current action, effects exactly `["reads"]`, no required input | validator |
| M12 | ≥ 1 example per action; each names a declared outcome; input and output validate | validator |
| M13 | Deprecated revision has `sunset`; `id` + `revision` unique | validator (uniqueness, warns on sunset without deprecated) and `diff-manifests.mjs` (missing sunset); **person** |
| M14 | Every action `href` on the origin of `base_url` | validator |

## Level and profile claims

- `capabilities` lists exactly what the system implements (FCP-CONF-001).
- Without `test_mode`, the system answers a call or subscription with `mode: "test"` with `invalid_input` and never runs it live (FCP-PROF-038, level `core`). **Person**: ask how it handles one.
- A sandbox on its own `base_url`: same `system.id` and identical action ids, revisions, outcomes and triggers as the live manifest; only `capabilities` and `auth` differ (FCP-PROF-037). Compare the two with `scripts/diff-manifests.mjs`: expect only `capabilities` and `auth` lines. The sandbox answers live or mode-less requests with `forbidden`, never reading an absent `mode` as test (FCP-PROF-039). **Person**: ask whether each listed level is really served (subscriptions endpoint for `triggers`, options endpoint for `options`, status URLs for `async`).
- Validator: pending outcome needs `async` (FCP-RES-001); `x-fcp-options` needs `options` (FCP-OPT-001); triggers need `triggers` (FCP-TRG-001); conversational context fields need `conversational` (FCP-PROF-001); auth `none` needs `test_mode` (FCP-SEC-010); `http_signatures` block and capability go together (§13.5). It warns when `async` or `options` is listed but unused.
- `http_signatures.required: true` locks out hosts without that provisional profile (FCP-CONF-007): should-fix unless the operator means it.
- Extension values (effects, capabilities, context fields, auth types) are reverse-DNS names and extensions are declared in `extensions` (FCP-VER-016, FCP-VER-017); `fcp` and `org.flowconnectprotocol` names are reserved (FCP-VER-020).

## Outcomes

**Person**, for every action:

- Every result a flow author could branch on is its own outcome (FCP-OUT-001). Look for outcomes that hide several cases behind a field (`status: "failed" | "expired"` on one `done` outcome); the author then branches on data, and the builder cannot show exits. Should-fix, or blocker when it hides a business refusal.
- Actions that read a state (§5.2, "Actions that read a state") are the exception that is not one: when flows only report the state, one success outcome with a `status` enum is right, and authors branch with the builder's own switch. When flows act differently per state, expect one outcome per state, with rare states `optional`. Either way every state is listed up front; a later value needs a new revision (§11.2).
- Business refusals and "not found" are negative outcomes, not problems (Appendix A.4). If docs or examples show a 404 for a missing account, that is a blocker (FCP-OUT-001).
- Outcome classes are right: `success` for the thing asked for happening, `negative` for a known business refusal, `pending` only when the result truly comes later.
- Pending outcomes list every final outcome the operation can end in, including expiry or abandonment if those are real (`payment_expired`) (FCP-OUT-004). Missing endings force the host's `timeout` exit to carry business meaning: should-fix.
- `optional: true` only on rare outcomes a flow can reasonably ignore (§5.5). A payment failure is not optional. Too many non-optional outcomes are friction: authors must wire every one (FCP-OUT-007).
- `per_item_of` and `enabled_by` are used where exits really depend on the step's configuration (§5.6), and the referenced input members are fine as static values (hosts treat them as static, FCP-OUT-011).
- Names are stable, specific and in the system's domain language (`slot_taken`, not `fail2`).

## Outputs

- Each outcome's output declares `properties` for every value a flow may map (FCP-DISC-006); `required` lists what is always present.
- Money uses the shared `money` object, phones `format: e164`, instants RFC 3339 with an offset, dates full-dates, time zones IANA names (FCP-DISC-011). The validator cannot see a money amount typed as `number` or a phone without a format: **person**, blocker.
- `amount_minor` uses the ISO 4217 minor unit even where it is not used day to day (TZS has 2; JPY has 0) (§2.6). Check the examples.
- Lists meant for a person to pick use the shared `choices` definition (FCP-PROF-008) with titles within 24 characters (FCP-PROF-009).
- No free text meant to be shown to people where a typed field would do; the flow owns wording (§1.6). Nit or should-fix.
- `additionalProperties: false` on an output makes hosts reject new members until they revalidate the manifest (FCP-VER-013 exception, FCP-DISC-021). Note the trade-off (nit).
- Responses stay under 64 KiB (FCP-REL-019): unbounded arrays (`maxItems` missing) on outputs are a should-fix.

## Inputs

- Only what the action needs (FCP-SEC-025 limits what hosts send; a system should not ask for more).
- Required members are really required; defaults sensible.
- Constraints help authors: `pattern`, `minLength`, `maximum`, `enum` or labelled `oneOf`. Over-tight patterns (names, addresses) reject real people: should-fix.
- `x-fcp-secret` on any credential an author enters (FCP-DISC-007); never ask for a person's PIN or password as an input.
- `x-fcp-static` on configuration that must not vary per run (FCP-DISC-008).
- `x-fcp-options` fields have `depends_on` listing every member the options depend on (FCP-OPT-002, validator checks resolution).
- Data the action works on (payer phone, account number) is an input; data about the conversation is context (§4.3).

## Effects

**Person**. Effects are claims hosts show to authors and use to require confirmation (FCP-SEC-028).

- `["reads"]` only when no call can change state another call could observe (FCP-SEC-029): sending an SMS code, logging a lead, reserving stock are not reads. Blocker.
- Short-lived drafts that a later call consumes (a quote, a cart, a hold) are `writes`, not `reads`. Do not push back on `writes` for them: hosts do not ask the person to confirm `writes` alone; `money`, `irreversible` and `notifies_person` carry that weight (§2.9).
- `money` on anything that charges, refunds, reserves funds or prompts a payment. `notifies_person` when the system itself contacts someone. `shares_data` when data leaves to a third party. `irreversible` when it cannot be undone (a sent payment, a deleted record). Missing effects: blocker. Over-declared effects: nit.
- The connection-test action has effects exactly `["reads"]` (M11).

## Latency and real-time fit

- The class is the time until the **final outcome** is known, at p99 from receiving the call (§2.10, FCP-DISC-012). For an action with a pending outcome, that is the operation's final outcome, not the 202. Ask for measurements; under `realtime`, published p99 per action is a SHOULD (FCP-PROF-017).
- **Person**: an action with a pending outcome declared `instant` or `interactive` is suspect, since the operation would then end within seconds; an action that waits hours or days for a person (an inspection, an underwriter) is `deferred`, one that waits seconds to minutes (a payer's PIN) is `slow`. A class faster than the truth is a blocker (FCP-DISC-012).
- `deferred` requires a pending outcome (FCP-OUT-005, validator). `slow` without a pending outcome cannot run on real-time channels (FCP-PROF-015, validator warns): should-fix if the system serves USSD or voice.
- The synchronous answer is bounded separately: within `context.deadline_ms` (FCP-CALL-010, FCP-RES-003). Under `realtime`: `instant` ≤ 1 s and `interactive` ≤ 3 s at p99 (FCP-PROF-013); pending results within 3 s (FCP-PROF-014).

## Context and privacy

- Each extra context field has a `purpose` that a tenant can understand, and `required` only if the action cannot run without it (FCP-CALL-016).
- `contact.ref` instead of `contact.phone` or `contact.name` when the system only needs to recognise a returning person (FCP-PROF-006). An action that requests `contact.phone` or `contact.name` always receives `contact.ref` too (FCP-CALL-015, FCP-PROF-004).
- `contact.phone` always arrives with `contact.phone_attestation` (FCP-PROF-040); it is never requested on its own. An action with `money` or `irreversible` effects that identifies the person by `contact.phone` needs a step-up beyond the attestation, such as a PIN prompt or one-time code sent to the number (FCP-PROF-042). **Person**: ask how it proves control; should-fix if it relies on the number alone.
- Personal data in inputs, outputs and payloads marked `x-fcp-sensitive` (`redact`, or `last4` for phones, cards, tokens) (FCP-SEC-026). Names, phones, national IDs, addresses, dates of birth, health data, tokens. Should-fix.
- `privacy_url` and `terms_url` present for systems handling personal data (nit, no rule).

## Security and origins

- `base_url`, every `href`, and (in docs and examples) `status_url` and subscription `Location` on the same origin (FCP-SEC-015; M14 for `href`). Blocker.
- Served over HTTPS only (FCP-SEC-001, FCP-DISC-014).
- `auth` methods are ones hosts know; `none` only with `test_mode` (FCP-SEC-010). `oauth2_client_credentials` with an `audience` or a token issued for this system only (FCP-SEC-011).
- `setup_url` explains how to obtain credentials and the signing secret (needed for `async` and `triggers`, FCP-SEC-019, FCP-SEC-034).
- No secrets, internal hostnames or real personal data in descriptions or examples (examples are public).
- Manifest text contains no markup or instructions aimed at people or AI assistants; hosts treat it as untrusted data (FCP-SEC-030), so such text is at best useless and at worst a red flag. Should-fix.

## Triggers

- `type` prefixed with `system.id` (M2, validator); `delivery` contains `webhook` (FCP-TRG-001, schema).
- `subject` and every `correlation` pointer resolve to scalar payload members (FCP-TRG-002, validator).
- **Person**: each correlation member is also returned by some action output, so a flow can store it and wait (§7.5); each identifies one case (a tracking number, not an area) or the docs explain the shared-value limit (FCP-TRG-028).
- Payloads carry the full current state of the subject (FCP-TRG-016) and stay thin, with personal data marked (FCP-TRG-017).
- In docs and examples, every event's `source` is the system's `base_url` exactly as the manifest gives it (FCP-TRG-015; the validator checks the repository's example messages). Hosts deduplicate by `source` and `id`, so a `source` that varies breaks deduplication.
- Examples validate against the payload (FCP-TRG-003, validator).
- `profiles.conversational.contact` pointers resolve to an E.164 `phone` and string `name`/`ref` (FCP-PROF-011).

## Internationalisation

- `languages` lists every language the system's texts are in, default first (§2.3); the default fits most users of the system.
- Titles and descriptions exist in every listed language for user-facing items; missing non-default translations are legal (fallback to default, FCP-DISC-002) but worth a nit.
- `x-fcp-short-title` on inputs and outputs shown on USSD, IVR or buttons (FCP-DISC-010).
- If schema `title`s are localised by `Accept-Language`, the server sends `Vary: Accept-Language` (FCP-DISC-029).

## Examples

- At least one per outcome (FCP-DISC-025, validator warns). Hosts simulate from them (FCP-CONF-008).
- Realistic but fictional: example phone ranges, `example` domains, no real customer data.
- Money and dates in the examples use the right minor units and offsets.
- Where output text follows `context.locale` (`choices` titles, FCP-PROF-009), one example per language with `context.locale` (§3.4); the validator warns when a locale matches no entry of `languages`.

## Lifecycle

- A deprecated revision has `sunset` (M13) and `replaced_by` (FCP-VER-007); the sunset is at least 12 months after the day the revision was first published as deprecated, never moved earlier, and the revision is served through it (FCP-VER-008).
- After the sunset date, calls get `unknown_revision` listing the revisions still served in `supported_revisions` (FCP-VER-009); the revision can then leave the manifest.
- Revision numbers only increase (FCP-VER-006). For a change review, use `scripts/diff-manifests.mjs` and [breaking-changes.md](breaking-changes.md).

## Serving

Live manifests (the wrapper checks the first four):

- HTTPS, no redirect (FCP-DISC-014, FCP-SEC-001).
- `Content-Type: application/json`, `ETag`, `Cache-Control` with `max-age` (FCP-DISC-017).
- Detail documents with `Content-Type: application/json`, `ETag` and `Cache-Control` with `max-age`, like the manifest (FCP-DISC-023).
- At most 1 MiB, else an action index with `href`s (FCP-DISC-022).
- 304 on a matching `If-None-Match` (FCP-DISC-018).
- Stable array order across fetches (FCP-DISC-019): fetch twice and compare.
- `Vary` and `Cache-Control: private` when the manifest varies by credentials (FCP-DISC-029).
