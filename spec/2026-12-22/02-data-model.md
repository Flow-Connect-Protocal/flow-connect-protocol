# 2. Data model

This chapter defines the building blocks every other chapter uses: identifiers, human text, schemas, the field vocabulary, shared formats, and the shape of the manifest, action and trigger objects. The JSON Schemas in [`/schema/2026-12-22/`](../../schema/2026-12-22/) express the same structure; `defs.schema.json` holds the shared definitions.

## 2.1 Encoding

- **[FCP-DISC-001]** _(both · core)_ Every FCP document and message body MUST be JSON ([RFC 8259](https://www.rfc-editor.org/rfc/rfc8259)) encoded as UTF-8.

## 2.2 Identifiers

| Identifier | Form | Example |
|---|---|---|
| Action id, outcome name | `^[a-z][a-z0-9_]{0,63}$` | `book_appointment`, `slot_taken` |
| System id | reverse-DNS name under a domain the operator controls | `example.lakeside-clinic` |
| Trigger type | reverse-DNS name starting with the system id | `example.lakeside-clinic.appointment.cancelled_by_clinic` |
| Extension id | reverse-DNS name | `com.example.geo` |

Action ids and outcome names match `^[a-z][a-z0-9_]{0,63}$`. `system.id` is a reverse-DNS name under a domain the system operator controls, and every trigger `type` starts with `system.id` followed by a dot. Both are manifest checks ([3.7](03-discover.md#37-manifest-checks)).

`system.id` names the system, not a deployment of it. Two manifests can carry the same `system.id` when they describe the same system, for example its test and live deployments on different `base_url`s ([13.3](13-profiles.md#133-test_mode)). Each `base_url` is still reached through its own connection, with its own credentials and signing secret (2.11).

## 2.3 Human text and languages

Text shown to people at manifest level (names, titles, descriptions, purposes) is a **language map**: an object whose keys are BCP 47 tags and whose values are the text in that language.

```json
"title": { "en": "Book an appointment", "cy": "Archebu apwyntiad" }
```

The manifest's `languages` lists the languages it provides; the first entry is the default. Inside JSON Schemas, `title` and `description` stay plain strings, as JSON Schema defines them; a system that localises them does so through `Accept-Language` negotiation of the whole manifest ([3.6](03-discover.md#36-variation-by-credentials-and-language)).

Every language map contains the manifest's default language, and its keys are tags listed in `languages` (manifest check, [3.7](03-discover.md#37-manifest-checks)).

- **[FCP-DISC-002]** _(host · core)_ A host MUST choose text from a language map by the run's locale: the exact tag first, then the primary language subtag, then the manifest's default language.

## 2.4 Schemas

Inputs, outputs, trigger payloads and subscription filters are JSON Schema 2020-12. A schema embedded in a manifest has no `$id` of its own. It may reference the FCP shared definitions, for example `https://flowconnectprotocol.org/schema/2026-12-22/defs.schema.json#/$defs/money`.

**Input subset.** A host has to turn an action's `input` schema into a form an author can fill in. Arbitrary JSON Schema cannot always be rendered, so input schemas use a subset that every host supports:

| Allowed in input and filter schemas | Notes |
|---|---|
| `type`, `title`, `description`, `default`, `examples`, `deprecated`, `readOnly`, `$comment` | `type` may be a list. |
| `properties`, `required`, `additionalProperties` | |
| `items`, `minItems`, `maxItems`, `uniqueItems` | |
| `minLength`, `maxLength`, `pattern`, `format` | |
| `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf` | |
| `enum`, `const` | |
| `oneOf` | Only as a list of labelled constants: each branch is `{ "const": ..., "title": ... }`, optionally with an `x-fcp-short-title`, and nothing else. |
| `$ref`, `$defs` | Local references, or references into the FCP shared definitions. |
| Annotation keywords starting with `x-` | Including the FCP field vocabulary (2.5). |

No other keyword is allowed in input and filter schemas, not even `$schema` or `$id`: an embedded schema is always JSON Schema 2020-12 and has no identity of its own.

Output and payload schemas may use any JSON Schema 2020-12 keyword, because hosts only validate them and map from them.

The `input` of an action, the `output` of each outcome and the `payload` of each trigger are JSON Schema 2020-12 documents whose root has `"type": "object"`. A `$ref` inside them is either local (starting with `#`) or a reference into the FCP shared definitions by their `$id`. Input and filter schemas use only the input subset. All three rules are manifest checks ([3.7](03-discover.md#37-manifest-checks)).

- **[FCP-DISC-003]** _(host · core)_ A host MUST resolve FCP shared definitions from a local copy and MUST NOT dereference any `$ref` over the network.
- **[FCP-DISC-004]** _(host · core)_ A host MUST be able to render a form for any schema that uses only the input subset.
- **[FCP-DISC-005]** _(host · core)_ A host MUST validate instances with full JSON Schema 2020-12 semantics and MUST treat the formats `e164`, `date`, `date-time` and `uri` as assertions.
- **[FCP-DISC-006]** _(system · core)_ An output schema SHOULD declare `properties` for every member a flow author may want to map into a variable.

## 2.5 Field vocabulary

FCP adds a few annotation keywords to JSON Schema. They do not change validation. Each keyword appears only where the table allows it, with a value the table allows, and every `x-fcp-short-title` is at most 20 characters long in every language (manifest checks, [3.7](03-discover.md#37-manifest-checks)). `x-fcp-secret` and `x-fcp-static` are written only as `true`; a member that is neither secret nor static leaves the keyword out.

| Keyword | Value | Meaning | Allowed in |
|---|---|---|---|
| `x-fcp-secret` | `true` only | The value is a credential (for example a sub-account key). | input |
| `x-fcp-static` | `true` only | The value is fixed when the flow is designed; no templating. | input, filter |
| `x-fcp-sensitive` | `"redact"` or `"last4"` | Personal data: mask it in logs and traces. | input, output, payload |
| `x-fcp-options` | `{ "searchable"?: bool, "depends_on"?: [JSON Pointer] }` | Values come from the options endpoint ([chapter 8](08-options.md)). On an array schema, the options are for its items. | input, filter |
| `x-fcp-short-title` | string or language map, each at most 20 characters | Short label for USSD menus, IVR prompts and buttons. | input, filter, output, payload |

```json
"billing_account_key": { "type": "string", "x-fcp-secret": true, "x-fcp-static": true },
"patient_phone": { "type": "string", "format": "e164", "x-fcp-sensitive": "last4" },
"account_number": { "type": "string", "x-fcp-short-title": { "en": "Account no.", "sw": "Nambari ya akaunti" } }
```

- **[FCP-DISC-007]** _(host · core)_ For an input member marked `x-fcp-secret: true`, a host MUST store the value in its secret vault, MUST NOT show, log or echo it after entry, and MUST NOT let authors compose it from flow variables.
- **[FCP-DISC-008]** _(host · core)_ For an input member marked `x-fcp-static: true`, a host MUST require a literal value at design time and MUST refuse a templated or runtime value.
- **[FCP-DISC-009]** _(host · core)_ A host MUST mask every value marked `x-fcp-sensitive` in logs, traces, run inspectors and audit records: `redact` hides the whole value and `last4` keeps only its last four characters.
- **[FCP-DISC-010]** _(host · core)_ A host SHOULD use `x-fcp-short-title` instead of `title` where space is constrained, such as USSD menus, IVR prompts and buttons.

## 2.6 Shared formats

| Definition (`defs.schema.json#/$defs/…`) | Form | Example |
|---|---|---|
| `money` | `{ "amount_minor": integer, "currency": ISO 4217 code }`, no other members | `{ "amount_minor": 125050, "currency": "KES" }` is KES 1,250.50 |
| `e164` | string, `format: "e164"`, `^\+[1-9][0-9]{1,14}$` | `"+441632960123"` |
| `dateTime` | RFC 3339 date-time with offset | `"2027-04-06T09:15:00+01:00"` |
| `date` | RFC 3339 full-date | `"2027-04-02"` |
| `timezone` | IANA time-zone name, or `UTC` | `"Africa/Nairobi"` |
| `choices` | array of `{ id, title, description? }` | see [13.1](13-profiles.md#131-conversational) |

`amount_minor` counts the currency's minor unit as ISO 4217 defines it, even where the minor unit is not used in daily life: IDR 78,500.00 is `{ "amount_minor": 7850000, "currency": "IDR" }`.

- **[FCP-DISC-011]** _(system · core)_ In input, output and payload schemas, amounts of money MUST use the shared `money` object (never a floating-point number), phone numbers MUST be E.164 strings with `"format": "e164"`, instants MUST be RFC 3339 date-times with an offset, calendar dates RFC 3339 full-dates, and time zones IANA names.

## 2.7 The manifest object

| Member | Required | Type | Meaning |
|---|---|---|---|
| `fcp` | yes | string | Protocol version, `"2026-12-22"`. |
| `system` | yes | object | `id`, `name` (language map), optional `description`, `docs_url`, `icon_url`, `terms_url`, `privacy_url`, `support` (`url`, `email`). |
| `base_url` | yes | https URL | Paths of chapters 4, 7 and 8 are appended to it. |
| `languages` | yes | array of BCP 47 tags | First entry is the default language. |
| `capabilities` | yes | array | Levels and profiles implemented; always contains `core`. |
| `auth` | yes | array | Accepted authentication methods ([9.4](09-security.md#94-authentication)). |
| `connection_test` | yes | action id | A read-only action with no required input, used to test a connection. |
| `actions` | yes | array | Full action declarations, or summaries with `href` ([3.3](03-discover.md#33-size-and-the-action-index)). |
| `triggers` | no | array | Trigger declarations ([chapter 7](07-triggers.md)). |
| `http_signatures` | no | object | Settings of the `http_signatures` profile ([13.5](13-profiles.md#135-http_signatures-provisional)). |
| `extensions` | no | array | Extensions in use ([11.4](11-versioning-and-extensions.md#114-extensions)). |
| `ext` | no | object | Extension data. |

## 2.8 The action object

| Member | Required | Type | Meaning |
|---|---|---|---|
| `id` | yes | identifier | Stable across revisions. |
| `revision` | yes | integer ≥ 1 | Pinned by saved flows ([chapter 11](11-versioning-and-extensions.md)). |
| `title`, `description` | `title` yes | language map | Shown in the host's step picker. |
| `effects` | yes | array | Advisory effects (2.9). |
| `latency` | yes | string | Latency class (2.10). |
| `input` | yes | schema | Input subset (2.4). |
| `outcomes` | yes | array | Declared outcomes ([chapter 5](05-outcomes-and-errors.md)). |
| `examples` | yes | array | `{ title?, input, outcome, item?, output, context? }`; used for offline simulation. `context.locale` names the locale the example shows ([3.4](03-discover.md#34-connection-test-and-examples)). |
| `context` | no | array | Requested context fields: `{ field, required?, purpose }` ([4.3](04-call.md#43-context)). |
| `deprecated`, `sunset`, `replaced_by` | no | bool, date, `{ id, revision? }` | Lifecycle ([11.2](11-versioning-and-extensions.md#112-revisions)). |
| `ext` | no | object | Extension data. |

The trigger object is defined in [7.1](07-triggers.md#71-declaring-triggers).

## 2.9 Effects

Effects tell a host and a flow author what calling an action may do. They are claims by the system, not guarantees ([9.9](09-security.md#99-metadata-is-advisory)).

| Effect | Meaning |
|---|---|
| `reads` | Reads data. An action whose effects are exactly `["reads"]` is a **read-only action**. |
| `writes` | Creates, changes or deletes data held by the system. |
| `money` | Moves money or commits someone to pay. |
| `notifies_person` | Sends a message, call or notice to a person. |
| `shares_data` | Passes data to a third party. |
| `irreversible` | Cannot be undone, even by the system's operator. |

Extension effects are reverse-DNS names.

Every action declares its effects truthfully; one that changes nothing outside the call declares exactly `["reads"]` ([FCP-SEC-029](09-security.md#99-metadata-is-advisory)).

**Drafts.** A short-lived draft that a later call consumes, such as a quote, a cart or a hold on a seat, is `writes`, not `reads`, because the later call observes it ([FCP-SEC-029](09-security.md#99-metadata-is-advisory)). `writes` alone is no reason for a host to ask the person a flow talks with for confirmation; `money`, `irreversible` and `notifies_person` are the effects that carry that weight ([FCP-MCP-012](14-mcp-binding.md#144-effects-and-annotations)), and at publish time only `money`, `irreversible` and unrecognised effects need the author's confirmation ([FCP-SEC-028](09-security.md#99-metadata-is-advisory)).

## 2.10 Latency classes

The latency class says how long it takes, from the moment the system receives a call, until the **final outcome** is known: the HTTP 200 answer for an action that answers at once, or the final outcome of the operation for an action that answers with a pending outcome ([chapter 6](06-resume.md)).

| Class | Final outcome known within (99th percentile) | Use |
|---|---|---|
| `instant` | under 1 s | Safe on voice and USSD. |
| `interactive` | under 5 s | Safe on most live screens. |
| `slow` | seconds to minutes | Needs a pending outcome on real-time channels. |
| `deferred` | hours to days | Always declares a pending outcome ([FCP-OUT-005](05-outcomes-and-errors.md#53-outcome-classes-and-reserved-exits)). |

How quickly the system sends its synchronous answer is a separate limit. Every answer, including the HTTP 202 that carries a pending result, comes within `context.deadline_ms` ([FCP-CALL-010](04-call.md#42-what-a-system-does-with-a-call), [FCP-RES-003](06-resume.md#61-the-pending-result)), and a system that claims `realtime` meets the budgets of [13.2](13-profiles.md#132-realtime). A mobile-money purchase that waits a minute for the payer's PIN is `slow`; a loan that waits for an underwriter is `deferred`. Both answer the call itself within its deadline.

- **[FCP-DISC-012]** _(system · core)_ Every action MUST declare the latency class within which its final outcome is known at the 99th percentile, measured from receiving the call; for an action that answers with a pending outcome, this is the time until the operation's final outcome, not the time to the HTTP 202 answer.

## 2.11 Connections

A connection is the host's own record; it never travels on the wire. It holds the manifest URL, the chosen auth method and credentials, the signing secret or secrets ([9.7](09-security.md#97-signing-system-to-host-messages)), the cached manifest with its `ETag`, per-connection limits such as maximum concurrency, and any subscriptions. Steps refer to the connection; they never carry their own URL or credentials.

- **[FCP-DISC-013]** _(host · core)_ A host MUST create a connection once per tenant and system account and reuse it for every step that uses that system, and MUST NOT store URLs or credentials in individual steps.

A host reaches the test and live deployments of one system through two connections whose manifests share a `system.id` (2.2). A host may let an author move a flow from one to the other, for example from test to live once the flow works, but only when the flow will meet the same declarations on the other side.

- **[FCP-DISC-031]** _(host · core)_ A host MUST NOT move a flow's steps or subscriptions from one connection to another unless both manifests carry the same `system.id` and the other manifest serves every action and trigger the flow uses at the revision the flow pins; when they do, it MAY move them.
