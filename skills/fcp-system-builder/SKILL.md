---
name: fcp-system-builder
description: Turns an existing API, OpenAPI document or backend into a Flow Connect Protocol (FCP) system that any flow builder can discover and call. Chooses actions, designs named outcomes (success, negative, pending with resolves_to) with a typed output per outcome, writes the manifest served at /.well-known/fcp, and implements POST {base_url}/actions/{id} with the result envelope, Idempotency-Key storage, RFC 9457 problems, 202 pending results with status_url and signed resume callbacks, and CloudEvents triggers. Use when asked to "make my API an FCP system", "expose this service to flow builders", "write an FCP manifest", "add /.well-known/fcp", "implement an FCP action endpoint", "add a pending outcome or trigger", or when working on outcomes, effects, latency classes, x-fcp-* annotations, connection_test or revisions on the system side.
---

# FCP system builder

You are turning the developer's API into an FCP **system**: one JSON manifest that declares actions, and one HTTP handler that answers every call with exactly one declared outcome or one technical problem. Work in the developer's language and framework. No FCP SDK exists yet (SDKs are coming); everything here is plain HTTPS, JSON and a JSON Schema 2020-12 validator.

The specification is the authority. Every rule below cites its requirement ID (`FCP-XXX-nnn`), manifest check (`M1`–`M14`) or section (§) of FCP version `2026-12-22` (Preview). If this file and the spec ever disagree, follow the spec and tell the developer.

- Spec: https://github.com/Flow-Connect-Protocal/flow-connect-protocol/blob/main/spec/2026-12-22/index.md
- Requirements, machine-readable: https://raw.githubusercontent.com/Flow-Connect-Protocal/flow-connect-protocol/main/spec/2026-12-22/requirements.json
- Schemas: https://github.com/Flow-Connect-Protocal/flow-connect-protocol/tree/main/schema/2026-12-22
- Nine example manifests: https://github.com/Flow-Connect-Protocal/flow-connect-protocol/tree/main/examples/manifests

## Constants

| What | Value |
|---|---|
| Protocol version | `2026-12-22`: manifest member `"fcp"`, header `FCP-Version` |
| Manifest location | `/.well-known/fcp` on the origin of `base_url` (FCP-DISC-015; any stable https URL is allowed, FCP-DISC-014) |
| Call | `POST {base_url}/actions/{action_id}` (FCP-CALL-005) |
| Problem type URI | `https://flowconnectprotocol.org/problems/` + short name |
| Shared definitions | `https://flowconnectprotocol.org/schema/2026-12-22/defs.schema.json#/$defs/` + `money`, `e164`, `dateTime`, `date`, `timezone`, `choices` |

Levels (§12.1): `core` = manifest + call handler + idempotency store. `async` adds pending outcomes. `triggers` adds subscriptions and signed events. `options` adds dynamic pickers. List exactly what you implement in `capabilities`, always including `core` (FCP-CONF-001).

## Workflow

Copy this checklist into your notes and tick it off:

```
- [ ] 1 Inventory the API          - [ ] 7 Write and serve the manifest
- [ ] 2 Choose actions             - [ ] 8 Implement the call handler
- [ ] 3 Design outcomes            - [ ] 9 Pending outcomes (async)
- [ ] 4 Type each outcome's output - [ ] 10 Triggers (triggers)
- [ ] 5 Write the input schemas    - [ ] 11 Plan versioning
- [ ] 6 Declare effects, latency   - [ ] 12 Validate the manifest
```

### 1. Inventory the existing API

Read the routes, controllers or OpenAPI document. For every operation a flow author might need, note: what it reads or changes; whether it moves money, contacts a person, shares data with a third party or cannot be undone; how long it takes at the 99th percentile; and **every distinct way it can end**, including each error status it returns today.

### 2. Choose actions

- One action is one step a flow author would draw ("Check a meter", "Book an appointment"), not one CRUD endpoint. Combine calls a flow should not orchestrate; split operations whose effects differ.
- Action ids and outcome names match `^[a-z][a-z0-9_]{0,63}$` (M1). An id is stable across revisions (§2.8).
- Add a connection-test action (by convention `whoami`) with effects exactly `["reads"]` and no required input, and name it in `connection_test` (M11). Hosts call it before saving a connection (FCP-DISC-027).
- Ask only for what the action needs: hosts send only declared inputs and requested context (FCP-SEC-025).

### 3. Design outcomes

The core rule (FCP-OUT-001): every result a flow author could want to branch on is a **declared outcome**, returned with HTTP 200 (202 when pending). HTTP error statuses are only for technical problems.

| What the API does today | In FCP |
|---|---|
| 200 with the data | `success` outcome (`found`, `booked`) |
| 404 for a missing account, order or patient | `negative` outcome such as `account_not_found` (Appendix A.4) |
| 402/409/422 business refusal (declined, slot taken, too late, insufficient funds) | `negative` outcome whose output helps the flow go on (alternatives, a minimum amount) |
| 202 accepted, queued, or waiting for a person | `pending` outcome with `resolves_to` (level `async`, step 9) |
| 400 malformed or schema-invalid request | problem `invalid_input` |
| 401 / 403 | problem `unauthorized` / `forbidden`; `quota_exceeded` for a used-up contractual quota |
| 429 / 5xx | problem `rate_limited` / `unavailable` with `Retry-After`; `partial_failure` if some effects happened |

Rules for each outcome:

- Members: `name`, `class` (`success`, `negative` or `pending`), `title` (language map), `output`; optional `description`, `optional`, `resolves_to`, `per_item_of`, `enabled_by`. At least one outcome per action; names unique within the action and never `error` or `timeout`, which are the host's reserved exits (M9).
- `optional: true` only for an ending that is rare and that an author may reasonably leave unwired (§5.5). Hosts refuse to publish a flow while a non-optional exit is unwired (FCP-OUT-007), so an unneeded required outcome is friction.
- A pending outcome declares `resolves_to`: a non-empty list of `success` or `negative` outcomes of the same action; no other outcome declares `resolves_to` (FCP-OUT-004). An action with latency `deferred` declares a pending outcome (FCP-OUT-005). `per_item_of` never appears on a pending outcome (M10).
- `per_item_of`: a JSON Pointer into the input to an array of strings or of objects with a string `id`; the outcome becomes one exit per item and the result must carry `item` (M10, FCP-OUT-009).
- `enabled_by`: a JSON Pointer into the input to a boolean; never return that outcome unless the member is `true`, or absent with schema `default: true` (M10, FCP-OUT-010).
- Choose the outcome from data and rules only. Same input and same system state, same outcome. Never let a model or text parsing pick it.
- An action that reads a state (a bill, an order, a ride) takes one of two shapes (§5.2, "Actions that read a state"). If flows act differently per state, declare one outcome per state, and mark rare states `optional`. If flows only report the state, declare one success outcome whose output has a `status` enum, and authors branch with the builder's own switch. Either way, list every state in the first revision: a new non-optional outcome or a new enum value needs a new revision (§11.2).

### 4. Type each outcome's output

- Root `"type": "object"`; every `$ref` local (`#…`) or into the shared definitions (M6). Output schemas may use any JSON Schema 2020-12 keyword (§2.4).
- Declare `properties` for every member a flow author may want to map into a variable (FCP-DISC-006); hosts map only through JSON Pointers into validated output (FCP-OUT-014).
- Money is the shared `money` object `{ "amount_minor": integer, "currency": "ISO 4217" }`, never a float; phone numbers E.164 with `"format": "e164"`; instants RFC 3339 date-times with an offset; dates RFC 3339 full-dates; time zones IANA names (FCP-DISC-011). `amount_minor` counts the ISO 4217 minor unit even where it is unused day to day: TZS 20,000.00 is `2000000` (§2.6).
- Mark personal data `x-fcp-sensitive: "redact"` or `"last4"` (FCP-SEC-026). Keep responses under 64 KiB (FCP-REL-019).
- A list a person will pick from uses the shared `choices` definition if you claim `conversational` (FCP-PROF-008).
- Think twice before `additionalProperties: false` on an output: receivers then reject members they do not know (FCP-VER-013), so adding a member later fails on hosts still holding the old cached manifest.

### 5. Write the input schemas

Inputs use the **input subset** so every host can render a form (§2.4, M7): `type` (may be a list), `title`, `description`, `default`, `examples`, `deprecated`, `readOnly`, `$comment`; `properties`, `required`, `additionalProperties`; `items`, `minItems`, `maxItems`, `uniqueItems`; `minLength`, `maxLength`, `pattern`, `format`; `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`; `enum`, `const`; `oneOf` only as labelled constants `{ "const": …, "title": … }`, each branch optionally with an `x-fcp-short-title` and nothing else; local `$ref`/`$defs` or refs into the shared definitions; `x-` annotations. Nothing else: no `if`, `allOf`, `anyOf`, `patternProperties`, and not even `$schema` or `$id`.

FCP field annotations (§2.5, M8):

| Keyword | Value | Use for | Allowed in |
|---|---|---|---|
| `x-fcp-secret` | `true` only | a credential the author enters once (host vaults it, FCP-DISC-007) | input |
| `x-fcp-static` | `true` only | a value fixed at design time, never templated (FCP-DISC-008) | input, filter |
| `x-fcp-sensitive` | `"redact"` or `"last4"` | personal data, masked in host logs (FCP-DISC-009) | input, output, payload |
| `x-fcp-options` | `{ "searchable"?, "depends_on"? }` | values from `POST {base_url}/options` (level `options`, FCP-OPT-001) | input, filter |
| `x-fcp-short-title` | string or language map, at most 20 characters each | USSD menus, IVR prompts, buttons | input, filter, output, payload |

`x-fcp-secret` and `x-fcp-static` are written only as `true`; leave the keyword out for a member that is neither (M8). Static lists need no options endpoint: use `enum` or labelled-constant `oneOf` (§8).

### 6. Declare effects and latency honestly

Effects (§2.9) are claims hosts show to authors and use for confirmation (FCP-SEC-028): `reads`, `writes`, `money`, `notifies_person`, `shares_data`, `irreversible`, or a reverse-DNS extension effect. Declare them truthfully; an action declared exactly `["reads"]` changes no state that another call could observe (FCP-SEC-029). A lookup that texts a one-time code is `notifies_person`, not `reads`. A short-lived draft that a later call consumes (a quote, a cart, a hold) is `writes`, not `reads`. That is not alarming: hosts ask a person to confirm `money`, `irreversible` and `notifies_person`, not `writes` alone (§2.9).

Latency classes (§2.10, FCP-DISC-012) say how long, at p99 from receiving the call, until the **final outcome** is known: `instant` (under 1 s, safe on voice and USSD), `interactive` (under 5 s), `slow` (seconds to minutes; needs a pending outcome on real-time channels, FCP-PROF-015), `deferred` (hours to days; must declare a pending outcome, FCP-OUT-005). For an action with a pending outcome, measure to the operation's final outcome, not to the 202: a payment that waits a minute for the payer's PIN is `slow`, a loan that waits for an underwriter is `deferred`. The synchronous answer itself, 202 included, always comes within `context.deadline_ms` (FCP-CALL-010, FCP-RES-003). If you claim `realtime`: `instant` within 1 s and `interactive` within 3 s at p99 (FCP-PROF-013), and the pending result within 3 s (FCP-PROF-014).

### 7. Write and serve the manifest

Start from [assets/manifest.template.json](assets/manifest.template.json) (valid as is; replace the example shop). Member by member rules, languages, examples and size limits: [references/manifest.md](references/manifest.md). Essentials:

- `fcp`, `system` (`id` reverse-DNS under a domain you control, M2; it names the system, not a deployment), `base_url` (absolute https, no query, fragment or trailing slash, M4), `languages` (first is the default; every language map contains it, M5), `capabilities`, `auth`, `connection_test`, `actions`; optional `triggers`, `http_signatures`, `extensions`, `ext` (§2.7).
- Every action has at least one example whose input and output validate (M12); give one per outcome (FCP-DISC-025). Hosts simulate steps offline from them. An example may carry `context.locale` to show the output for one language, for example `choices` titles (§3.4).
- Test and live on different `base_url`s (a sandbox)? Use the same `system.id` and identical action ids, revisions, outcomes and triggers in both manifests; only `capabilities` (the sandbox lists `test_mode`) and `auth` differ (FCP-PROF-037). Hosts move a flow from the test connection to the live one only when they match (FCP-DISC-031).
- Serve it over HTTPS (FCP-DISC-014, FCP-SEC-001) with `Content-Type: application/json`, an `ETag` and `Cache-Control` with `max-age` (FCP-DISC-017); answer a matching `If-None-Match` with 304 (FCP-DISC-018); keep array order stable (FCP-DISC-019). If the manifest varies by credentials or `Accept-Language`, send `Vary` naming them, and `Cache-Control: private` when it varies by credentials (FCP-DISC-029).
- At most 1 MiB; beyond that, list actions as summaries with an `href` on the origin of `base_url` (FCP-DISC-022, M14, FCP-SEC-015), each detail document served like the manifest, with `Content-Type: application/json`, an `ETag` and `Cache-Control` with `max-age` (FCP-DISC-023).

### 8. Implement the call handler

Order of work (§4.2): check `FCP-Version` (`unsupported_version`, listing `supported_versions`, FCP-VER-002), credentials (`unauthorized`, `forbidden`), `context.mode` (`invalid_input` for `"test"` if you do not list `test_mode`, never run it live, FCP-PROF-038; `forbidden` for live at a test-only `base_url`, FCP-PROF-039), action id (`unknown_action`) and revision (`unknown_revision`, FCP-CALL-007); then the `Idempotency-Key`; then validate `input` (`invalid_input`, FCP-CALL-006); do the work within `context.deadline_ms` where possible (FCP-CALL-010); answer once.

Answers (FCP-CALL-008): `200` + `{ "outcome", "output", "item"? }` for success or negative; `202` + `{ "outcome", "output", "operation" }` for pending; 4xx/5xx + a problem. Results are `application/json`, problems `application/problem+json`. Send `FCP-Version` on every response (FCP-CALL-009). The outcome must be declared by the requested revision and enabled for the input (FCP-OUT-002); the output must validate against that outcome's schema (FCP-OUT-003). Ignore request members you do not recognise (FCP-VER-013).

Problems (Appendix A; closed list, FCP-ERR-001): body `{ "type", "title", "status", "retryable", "detail"?, … }` with the fixed status:

| Type | Status | Retryable | Type | Status | Retryable |
|---|---|---|---|---|---|
| `invalid_input` | 400 | no | `in_flight` | 409 | yes |
| `unsupported_version` | 400 | no | `gone` | 410 | no |
| `unauthorized` | 401 | no | `idempotency_mismatch` | 422 | no |
| `forbidden` | 403 | no | `rate_limited` | 429 | yes |
| `quota_exceeded` | 403 | no | `partial_failure` | 500 | no |
| `unknown_action` | 404 | no | `unavailable` | 503 | yes |
| `unknown_revision` | 404 | no | | | |

`rate_limited` and `unavailable` carry `Retry-After` (FCP-ERR-002); `unsupported_version` lists `supported_versions`, `unknown_revision` lists every revision you serve in `supported_revisions`, and `partial_failure` lists every effect that happened and was not undone in `not_undone` (FCP-ERR-003); `invalid_input` should list `errors` with JSON Pointers (FCP-ERR-004). An unexpected internal failure is `unavailable` only when nothing of the request remains, so a retry with the same key is safe; if an effect may have been partly applied it is `partial_failure` (FCP-ERR-005). Never invent a type. Problem text is for operators, not the people a flow talks to (Appendix A.1). Catch framework errors (HTML 500 pages, default 422 bodies) and turn them into problems.

Idempotency (§10.2), for every action that is not read-only:

- No `Idempotency-Key` header: answer `invalid_input` (FCP-REL-009). The header is a quoted structured-field string; store the unquoted value.
- Store the first **final** response (status and body) per key, with a fingerprint of the request, for at least 24 hours, scoped to the credential's account (FCP-REL-005); test-mode and live responses apart (FCP-PROF-021). Final means a result (200 or 202) or a non-retryable problem raised after the checks of step 1 of §4.2.
- The fingerprint covers action id, `revision` and `input`, never `context` or `resume` (FCP-REL-006).
- Same key + same fingerprint: replay the stored response; the effect does not happen again (FCP-REL-007). Key still in flight: `in_flight` (409). Same key + different fingerprint: `idempotency_mismatch` (422) (FCP-REL-008).
- Never store a retryable problem (`unavailable`, `rate_limited`, `in_flight`) or a step-1 problem (`unsupported_version`, `unauthorized`, `forbidden`, `invalid_input` for a refused `mode`, `unknown_action`, `unknown_revision`) against the key: release it, so the next request with that key is processed as new (FCP-REL-027). That is what lets a host retry after `unavailable`, or after refreshing an OAuth token.
- Read-only actions may ignore the key (FCP-REL-010).

A language-neutral sketch: [assets/call-handler-pseudocode.md](assets/call-handler-pseudocode.md). Full details: [references/call-handler.md](references/call-handler.md).

### 9. Pending outcomes (level `async`)

Only when an action truly cannot finish while the host waits (a payer must approve on their phone, an underwriter must decide). List `async` in `capabilities` (FCP-RES-001). Answer 202 with the pending outcome, its output, and `operation` `{ id, status_url, poll_after_s, expires_at }` (FCP-RES-002), before `context.deadline_ms` runs out (FCP-RES-003); `status_url` is https on the origin of `base_url` (FCP-RES-004). Serve `GET {status_url}`: 202 + `Retry-After` + the pending result while pending (FCP-RES-009); 200 + `{ operation_id, outcome, output, item? }` once final, with an outcome from `resolves_to` (FCP-RES-010), the same every time after (FCP-RES-011); 410 `gone` when unknown, cancelled or expired (FCP-RES-013). Answer `DELETE {status_url}` with 204 (cancelled) or 405 (cannot cancel) while pending, and with 410 `gone` once the operation has a final result, which you keep and keep serving on `GET` (FCP-RES-025, FCP-RES-026, FCP-RES-035). When the call carried `resume`, push the final envelope to `resume.url`, after the egress checks (live mode: port 443 only, FCP-SEC-006), signed with Standard Webhooks and the connection's signing secret (FCP-RES-015, FCP-RES-016, FCP-SEC-017). Signing, retries, heartbeats, cancellation and egress checks: [references/async-and-triggers.md](references/async-and-triggers.md).

### 10. Triggers (level `triggers`)

Declare event types with a `payload` schema, a `subject` pointer, `correlation` pointers to scalar members that an earlier action output also carries (so a waiting run can be woken), `delivery` including `webhook`, and valid examples (FCP-TRG-001 to FCP-TRG-003; every `type` starts with `system.id` and a dot, M2). Serve `POST {base_url}/subscriptions`, renew and delete (FCP-TRG-004 to FCP-TRG-009), and POST each event as a signed CloudEvent whose `source` is your `base_url` exactly as the manifest gives it (FCP-TRG-012 to FCP-TRG-020, FCP-SEC-018); the signing-secret rules of `async` apply to events too (FCP-SEC-034). Details: [references/async-and-triggers.md](references/async-and-triggers.md#triggers).

### 11. Plan versioning

Every action and trigger has an integer `revision`; flows pin it (FCP-VER-010). A breaking change (§11.2: new required input, removed or renamed member, narrowed type or pattern, a new non-optional outcome, a changed class or `resolves_to`, widened effects, slower latency, an output member removed or made optional, a new enum value on a member flows branch on, a new enum value in a trigger payload…) needs a new revision (FCP-VER-005); numbers only increase and are never reused (FCP-VER-006). Mark the old revision `deprecated` with a `sunset` date (M13) and `replaced_by` (FCP-VER-007). The sunset date is at least 12 months after the day you first publish the revision as deprecated, never moves earlier once announced, and you serve the revision through it (FCP-VER-008); after it, answer `unknown_revision` listing the revisions you still serve in `supported_revisions` (FCP-VER-009). Full table: [references/manifest.md](references/manifest.md#versioning).

### 12. Validate the manifest

Run this repository's validator against your manifest (schemas plus every offline check of §3.7). It needs a local clone of the FCP repository with `npm install` done:

```sh
node scripts/validate-manifest.mjs --fcp-repo /path/to/flow-connect-protocol path/to/manifest.json
node scripts/validate-manifest.mjs --fcp-repo /path/to/flow-connect-protocol https://api.example.com/.well-known/fcp
```

(`scripts/` is inside this skill's folder; inside the FCP repository itself `--fcp-repo` can be left out.) For a URL it also checks `Content-Type`, `ETag` and `Cache-Control` with `max-age` on the manifest (FCP-DISC-017) and on detail documents (FCP-DISC-023), and the 1 MiB limit (FCP-DISC-022). Fix every error; read every warning. Then smoke-test the live endpoint: call `connection_test`, one example per outcome, a replay with the same key (identical answer, no second effect), the same key with a different input (422), no `FCP-Version` (400 `unsupported_version`). For a deeper review, use the `fcp-manifest-review` skill.

## Requirement checklist

Every `MUST` that binds a system, level by level, generated from `requirements.json`: [references/system-checklist.md](references/system-checklist.md). Core IDs: FCP-DISC-001, 011, 012, 014, 016, 017, 019, 022, 023, 029 · FCP-CALL-005, 006, 007, 008, 016, 017 · FCP-OUT-001, 002, 003, 009, 010 · FCP-ERR-001, 002, 003, 005 · FCP-SEC-001, 010, 011, 014, 015, 029 · FCP-REL-001, 005, 006, 007, 008, 009, 027 · FCP-VER-002, 003, 005, 006, 008, 009, 013, 014, 016, 017, 018, 020 · FCP-CONF-001, 002. Before calling the work done, go through the core list and each level you claim, and say which items you verified and how.

## Language notes

Concrete notes for Laravel/PHP, Node.js/TypeScript and Python (validators, JSON pitfalls, idempotency storage, signing): [references/language-notes.md](references/language-notes.md).

## Mistakes to avoid

- Returning 404, 402 or 409 for a business answer instead of a negative outcome (FCP-OUT-001).
- Money as a float or a string (FCP-DISC-011); an empty output serialised as `[]` instead of `{}`.
- Putting `context` or `resume` in the idempotency fingerprint, so retries become `idempotency_mismatch` (FCP-REL-006).
- Claiming `["reads"]` for an action with side effects (FCP-SEC-029), or listing capabilities you do not implement (FCP-CONF-001).
- `status_url`, `href` or a subscription `Location` on another origin (FCP-SEC-015).
- Changing an existing revision's outcomes or inputs instead of adding a revision (FCP-VER-005).
- Free-text messages for people in outputs where a typed field would do; the flow owns the wording (§1.6).
