# Writing the manifest

Rules from chapters 2, 3, 9 and 11 of FCP `2026-12-22`, for the system side. Section numbers (§) and IDs refer to https://github.com/Flow-Connect-Protocal/flow-connect-protocol/tree/main/spec/2026-12-22.

## Contents

- [Top-level members](#top-level-members)
- [Authentication](#authentication)
- [Languages](#languages)
- [Actions](#actions)
- [Context requests](#context-requests)
- [Examples](#examples)
- [Size and the action index](#size-and-the-action-index)
- [Latency classes](#latency-classes)
- [Versioning](#versioning)
- [Extensions](#extensions)
- [Manifest checks M1 to M14](#manifest-checks-m1-to-m14)

## Top-level members

§2.7. Validate against `manifest.schema.json` (FCP-DISC-016).

| Member | Required | Notes |
|---|---|---|
| `fcp` | yes | `"2026-12-22"` (M3). |
| `system` | yes | `id` (reverse-DNS name under a domain you control, M2; it names the system, not a deployment, so a test and a live manifest of the same system share it, FCP-PROF-037), `name` (language map); optional `description`, `docs_url`, `icon_url`, `terms_url`, `privacy_url`, `support` (`url`, `email`). |
| `base_url` | yes | Absolute https URL, no query, no fragment, no trailing slash (M4). Calls go to `{base_url}/actions/{id}`, options to `{base_url}/options`, subscriptions to `{base_url}/subscriptions`, poll delivery to `{base_url}/events`. |
| `languages` | yes | BCP 47 tags; the first is the default (§2.3). |
| `capabilities` | yes | Levels and profiles implemented, always `core` (M3, FCP-CONF-001): `core`, `async`, `triggers`, `options`, `conversational`, `realtime`, `test_mode`, `worker_pull`, `http_signatures`, or reverse-DNS extension values. |
| `auth` | yes | Accepted methods, in order of preference (§9.4). |
| `connection_test` | yes | Id of a current action with effects exactly `["reads"]` and no required input (M11). |
| `actions` | yes | Full declarations, or summaries with `href` (§3.3). |
| `triggers` | no | Trigger declarations (§7.1); requires `triggers` in `capabilities` (FCP-TRG-001). |
| `http_signatures` | no | `algorithms` (`ed25519`, `hmac-sha256`), `required`, `key_registration_url` (§13.5, provisional). |
| `extensions`, `ext` | no | §11.4. |

## Authentication

§9.4. Credentials belong to one connection, which belongs to one tenant of a host.

| `type` | Host sends | Members |
|---|---|---|
| `api_key` | `{name}: {prefix}{key}` | `in` (always `"header"`), `name`, `prefix`, `setup_url` |
| `oauth2_client_credentials` | `Authorization: Bearer {access token}` from the client credentials grant | `token_url`, `scopes`, `audience`, `client_auth` (`client_secret_basic` default, or `client_secret_post`), `setup_url` |
| `none` | nothing | test mode only |

- Accept only credentials you issued (for OAuth, only access tokens issued with you as the audience) and scope each credential to one account (FCP-SEC-011).
- `none` only for test-mode calls, and only if you list `test_mode` (FCP-SEC-010).
- Let account owners rotate credentials and signing secrets without downtime (FCP-SEC-014).
- Issue the signing secret (needed for `async` and `triggers`) together with the credentials, per connection, as `whsec_` plus the base64 of at least 24 random bytes, and show it only once (FCP-SEC-019). `setup_url` is where an owner gets both.
- An optional `title` (language map) labels the method in a host's connection dialog.

## Languages

- Text shown to people at manifest level (`name`, `title`, `description`, `purpose`) is a **language map**: BCP 47 tag → text. Every map contains the default language (the first entry of `languages`) and only tags listed in `languages` (M5).
- Inside JSON Schemas, `title` and `description` stay plain strings. To localise them, vary the whole manifest by `Accept-Language` and send `Vary: Accept-Language` (FCP-DISC-029).
- `x-fcp-short-title` is at most 20 characters in every language (M8). Hosts use it for USSD menus, IVR prompts and buttons (FCP-DISC-010).
- Hosts pick text by the run's locale: exact tag, then primary subtag, then default (FCP-DISC-002), so `sw` serves `sw-TZ` and `sw-KE`.

## Actions

§2.8. Validate each against `action.schema.json`.

| Member | Required | Notes |
|---|---|---|
| `id` | yes | `^[a-z][a-z0-9_]{0,63}$`, stable across revisions. |
| `revision` | yes | Integer ≥ 1; `id` + `revision` unique in the manifest (M13). |
| `title`, `description` | `title` | Language maps, shown in the host's step picker. |
| `effects` | yes | `reads`, `writes`, `money`, `notifies_person`, `shares_data`, `irreversible`, or reverse-DNS extension effects (§2.9). Truthful (FCP-SEC-029). |
| `latency` | yes | `instant`, `interactive`, `slow`, `deferred`: how long until the final outcome is known, at p99 (§2.10, FCP-DISC-012; see [Latency classes](#latency-classes)). |
| `input` | yes | Input-subset schema, root `type: object` (M6, M7). |
| `outcomes` | yes | §5.2; at least one (M9). |
| `examples` | yes | `{ title?, input, outcome, item?, output, context? }`; at least one (M12). `context.locale` names the locale the example shows (§3.4). |
| `context` | no | Requested context fields (below). |
| `deprecated`, `sunset`, `replaced_by` | no | Lifecycle (below). |
| `ext` | no | Extension data. |

Effects drive host behaviour: an author or administrator must confirm before publishing a flow that uses `money`, `irreversible` or an unknown effect (FCP-SEC-028), and the MCP binding maps effects to tool annotations (§14.4). Hosts treat effects as advisory; their own policy wins (FCP-SEC-027). A short-lived draft that a later call consumes (a quote, a cart, a hold) is `writes`, not `reads` (FCP-SEC-029); `writes` alone does not make hosts ask the person for confirmation (§2.9).

## Context requests

The core context (`run_id`, `step_id`, `visit`, `locale`, `timezone`, `deadline_ms`, `mode`) always arrives (§4.3). It carries no channel, contact, conversation or tenant identity. Anything more is requested per action:

```json
"context": [
  { "field": "contact.ref", "purpose": { "en": "Links repeat bookings without sharing the patient's identity." } }
]
```

- Request each extra field with a `purpose`; mark it `required` only if the action cannot run without it (FCP-CALL-016). Never fail a call because a field that is not `required` is missing (FCP-CALL-017). Hosts that cannot send a `required` field do not offer the action (FCP-CALL-018).
- The `conversational` profile defines `channel` (`sms`, `ussd`, `voice`, `chat`, `email`, `web`, `app`, `other`), `contact.ref` (opaque, pairwise per connection), `contact.phone` (E.164) and `contact.name`. Requesting any of them means listing `conversational` in `capabilities` (FCP-PROF-001). Prefer `contact.ref` when you only need to recognise a returning person (FCP-PROF-006). `contact` travels as one object that always includes `ref`: requesting `contact.phone` or `contact.name` also brings `contact.ref` (FCP-CALL-015, FCP-PROF-004). `contact.phone` always comes with `contact.phone_attestation` (`channel`, `host` or `none`); you never request it separately (FCP-PROF-040).
- A phone number is not a login. Treat `contact.phone` as proof that the person controls the number only when `contact.phone_attestation` is `channel` or `host` and you have chosen to trust that connection for the claim; `none`, a missing value or an unknown value is unverified (FCP-PROF-041). For `money` or `irreversible` actions, prove control yourself as well (a mobile-money PIN prompt to the number, a one-time code) and guard against recycled numbers and SIM swaps (FCP-PROF-042, §9.11).
- Data that the action works on (a payer's phone number, an account number) is an **input**, not context.

## Examples

- Every action has at least one example; each names a declared outcome, and its `input` and `output` validate against the input schema and that outcome's output schema (M12). For `per_item_of` outcomes, `item` names one of the input's items.
- Give at least one example per outcome (FCP-DISC-025). Hosts let authors simulate a step offline from them (FCP-CONF-008).
- When an output's text follows `context.locale` (for example `choices` titles, FCP-PROF-009), give one example per language and add `"context": { "locale": "sw-TZ" }` to each (§3.4). A host simulating a run picks the example whose locale matches, as it does for language maps. The validator warns when a locale matches no entry of `languages`.
- Use fictional data. Examples are public.

## Size and the action index

- A manifest is at most 1 MiB (1,048,576 bytes). Above that, list actions as **summaries**: `id`, `revision`, `title`, optional `description`, `effects`, `latency`, `deprecated`, `sunset`, and `href` (FCP-DISC-022, §3.3).
- Each `href` is on the origin of `base_url` (M14, FCP-SEC-015). The detail document validates against `action.schema.json`, passes the action checks, carries the same `id` and `revision` as its summary, and is served like the manifest, with `Content-Type: application/json`, an `ETag` and `Cache-Control` with `max-age` (FCP-DISC-023).
- Hosts fetch the detail before rendering the step and treat it as part of the manifest (FCP-DISC-024).

## Latency classes

The class is the time, at p99 from receiving the call, until the **final outcome** is known (§2.10, FCP-DISC-012). For an action that answers at once, that is the 200 answer. For an action with a pending outcome, it is the operation's final outcome, not the 202.

| Class | Final outcome within (p99) | Typical action |
|---|---|---|
| `instant` | under 1 s | a balance or meter lookup |
| `interactive` | under 5 s | a booking that answers at once |
| `slow` | seconds to minutes | a prepaid electricity purchase that waits for the payer's PIN |
| `deferred` | hours to days; must declare a pending outcome (FCP-OUT-005) | loan underwriting, resident consent, a leak report waiting for an inspection |

The synchronous answer is a separate limit: every answer, the 202 with a pending result included, comes within `context.deadline_ms` (FCP-CALL-010, FCP-RES-003), and within 3 s if you claim `realtime` (FCP-PROF-014). Real-time hosts offer `slow` and `deferred` actions only when they have a pending outcome (FCP-PROF-015). Slowing the class is a breaking change (§11.2).

## Versioning

§11.2. Saved flows pin revisions; never change an existing revision in a breaking way (FCP-VER-005).

| Area | Breaking (needs a new revision) |
|---|---|
| Input | a new required member; a member removed or renamed; a type, format or pattern narrowed; an enum value removed; a default changed; `x-fcp-static` or `x-fcp-secret` added |
| Outcomes | an outcome added that is not `optional`; an outcome removed or renamed; a class changed; `resolves_to` changed; `per_item_of` or `enabled_by` changed |
| Output | a member removed or renamed; a type changed; a required member made optional; an enum value added to a member flows branch on |
| Behaviour | `effects` widened (for example a read-only action now writes); latency class slowed; a context field becomes `required` |
| Triggers | the payload changes as Output does, including an enum value added to a payload member; `subject` or `correlation` changed; `filter` narrowed |

A new enum value in a trigger payload needs a new trigger revision, exactly as for an action output. List every value up front, or declare one trigger per kind of event.

Compatible (same revision): new optional input members; new output members; new `optional` outcomes; text and translations; new examples; looser input constraints; new context requests that are not `required`.

Lifecycle:

```json
{ "id": "reserve_item", "revision": 1, "deprecated": true, "sunset": "2028-06-30",
  "replaced_by": { "id": "reserve_item", "revision": 2 }, "...": "" }
```

- Revision numbers increase and are never reused for a different declaration (FCP-VER-006).
- A deprecated revision carries `sunset` (M13) and should name `replaced_by` (FCP-VER-007).
- Set `sunset` at least 12 months after the day you first publish the revision as deprecated; never move an announced sunset earlier (moving it later is fine); keep serving the revision through the sunset date (FCP-VER-008).
- After the sunset, answer `unknown_revision` (404) listing the revisions you still serve in `supported_revisions` (FCP-VER-009); the revision can then leave the manifest.
- Protocol versions: after a new FCP version is published, keep supporting the previous one for at least 12 months (FCP-VER-004).

## Extensions

§11.4. Extension data lives only in `ext` objects keyed by your reverse-DNS extension id; extension vocabulary values (effects, capabilities, context fields, auth types) are reverse-DNS names (FCP-VER-016). Declare each extension in `extensions` with `id`, `version` and `stage` (`experimental`, `beta`, `stable`) (FCP-VER-017). An extension never changes the meaning of a core member, and your system answers correctly when a host ignores all extension data (FCP-VER-018). The names `fcp` and `org.flowconnectprotocol` are reserved (FCP-VER-020).

## Manifest checks M1 to M14

§3.7. Schemas cannot see these; `npm run validate` (and this skill's `scripts/validate-manifest.mjs`) runs every one that can be tested offline. M2's domain control and the truth of effects need a person.

| Check | Rule |
|---|---|
| M1 | Action ids and outcome names match `^[a-z][a-z0-9_]{0,63}$`. |
| M2 | `system.id` is a reverse-DNS name under a domain the operator controls; every trigger `type` starts with `system.id` and a dot. |
| M3 | `fcp` is the protocol version the manifest follows; `capabilities` contains `core`. |
| M4 | `base_url` is absolute https, no query, no fragment, no trailing slash. |
| M5 | Every language map contains the default language; its keys are listed in `languages`. |
| M6 | Every `input`, `output` and `payload` schema has root `"type": "object"`; every `$ref` is local or into the FCP shared definitions. |
| M7 | Every `input` and `filter` schema uses only the input subset: no `$schema` or `$id`, and every `oneOf` branch is a labelled constant. |
| M8 | `x-fcp-*` keywords only where allowed, with valid values (`x-fcp-secret` and `x-fcp-static` only as `true`); every `x-fcp-short-title` at most 20 characters in every language. |
| M9 | At least one outcome per action; names unique; none named `error` or `timeout`; each has `name`, `class`, `title`, `output`. |
| M10 | `per_item_of` points into the input to an array of strings or of objects with a string `id`, never on a pending outcome; `enabled_by` points into the input to a boolean. |
| M11 | `connection_test` names a current action with effects exactly `["reads"]` and no required input. |
| M12 | At least one example per action; each names a declared outcome; its `input` and `output` validate. |
| M13 | A deprecated revision carries `sunset`; `id` + `revision` unique in the manifest. |
| M14 | Every action `href` has the same origin as `base_url`. |

Level-specific checks live with their requirements: pending outcomes in §5.3 (FCP-OUT-004, FCP-OUT-005), triggers in §7.1 (FCP-TRG-001 to FCP-TRG-003), options in §8.1 (FCP-OPT-001, FCP-OPT-002), profiles in chapter 13.
