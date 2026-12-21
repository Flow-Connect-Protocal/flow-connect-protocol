# 12. Conformance

FCP is meant to be adopted in pieces. A system with one read-only action can be conformant at `core`; a flow builder can support `core` and `async` before it supports triggers. This chapter says what a claim means, how levels and profiles depend on each other, and lists, per level, every `MUST` that binds a system and every `MUST` that binds a host. The lists at the end are generated from the requirement lines of chapters 2 to 14 and are identical to [`requirements.json`](requirements.json).

## 12.1 Levels and profiles

| Name | Kind | Depends on | In short |
|---|---|---|---|
| `core` | level | — | Manifest, calls, declared outcomes, problems, idempotency, security baseline, versioning. |
| `async` | level | `core` | Pending outcomes; polling; signed resume push; heartbeat; cancel. |
| `triggers` | level | `core` | Subscriptions; signed CloudEvents; start, wake or ignore; optional poll delivery. |
| `options` | level | `core` | Dynamic pickers with explicit dependencies. |
| `conversational` | profile | `core` | Channel and person context on request; `choices`; person pointers on triggers. |
| `realtime` | profile | `core` | Tight deadlines for voice, USSD and live screens. |
| `test_mode` | profile | `core` | No-effect calls, forced outcomes, test events. |
| `worker_pull` | profile (provisional) | `core` | Systems without inbound HTTPS fetch jobs from the host. |
| `http_signatures` | profile (provisional) | `core` | RFC 9421 signatures on host-to-system requests. |
| `mcp_binding` | binding | `core` | Exposing FCP actions as MCP tools ([chapter 14](14-mcp-binding.md)). |

A system claims levels and profiles in its manifest's `capabilities`. A host states the levels and profiles it implements in its documentation and in its implementation report. Provisional profiles may change incompatibly before the first final version.

## 12.2 Claims

- **[FCP-CONF-001]** _(system · core)_ A system MUST list in `capabilities` every level and profile it implements, always including `core`, and MUST NOT list one it does not implement.
- **[FCP-CONF-002]** _(both · core)_ An implementation that claims a level or profile MUST meet every MUST requirement of the `core` level and of the claimed level or profile that applies to its role.
- **[FCP-CONF-003]** _(both · core)_ An implementation SHOULD publish, for every SHOULD requirement of a level it claims that it does not meet, which one and why.
- **[FCP-CONF-004]** _(host · core)_ A host MUST publish which levels and profiles it implements.

## 12.3 Hosts and the levels they lack

A host meets systems that implement more than it does. It degrades predictably instead of failing at run time.

| What the system declares | A host without that level or profile |
|---|---|
| An action with a pending outcome | does not offer the action. |
| A trigger | does not offer the trigger. |
| A field with `x-fcp-options` | lets the author type a value, validated against the field's schema. |
| A required conversational context field | does not offer the action ([FCP-CALL-018](04-call.md#43-context)). |
| `http_signatures.required: true` | does not create the connection. |

- **[FCP-CONF-005]** _(host · core)_ A host MUST NOT offer for use an action that declares a pending outcome unless it implements `async`, nor a trigger unless it implements `triggers`.
- **[FCP-CONF-006]** _(host · core)_ A host that does not implement `options` MUST let authors enter values for fields marked `x-fcp-options` by hand, validated against the field's schema.
- **[FCP-CONF-007]** _(host · core)_ A host MUST NOT create a connection to a system whose manifest sets `http_signatures.required` to `true` unless the host implements the `http_signatures` profile.

## 12.4 Authoring support

The examples in every manifest exist so a flow can be tried without touching the system: a host can simulate any step offline by replaying an example's outcome and output.

- **[FCP-CONF-008]** _(host · core)_ A host SHOULD let authors simulate an action step without calling the system, choosing among the action's examples.
- **[FCP-CONF-009]** _(host · core)_ A host SHOULD show, for each action, its effects, latency class and requested context fields with their purposes before the author adds it to a flow.

## 12.5 Conformance tests and the compatibility mark

A conformance test suite is planned but not yet built. Under the [contribution process](../../CONTRIBUTING.md), FCP can publish a final version only when every `MUST` and `SHOULD` requirement is mapped to at least one test. Implementations that pass the suite for the levels they claim may describe themselves as "FCP compatible" under the terms of [TRADEMARK.md](../../TRADEMARK.md); until the suite exists, no implementation can make that claim. Implementers are invited to file an implementation report using the repository's issue template.

`npm run validate` already checks a large part of what a system can get wrong in its manifest and messages: schema validity, unique outcome names, `resolves_to` targets, `per_item_of` and `enabled_by` pointers, example validity, trigger pointers, origins, signatures and problem statuses. Systems can run it against their own manifests while the suite is being built.

## 12.6 Example claims

```json
{ "capabilities": ["core", "async", "options", "test_mode", "http_signatures"] }
```

A lender that answers some applications only after an underwriter reviews them (`async`), offers its loan products as a picker (`options`), lets builders try flows without opening real applications (`test_mode`) and requires signed requests (`http_signatures`).

## 12.7 Requirement lists

Generated by `npm run requirements`; do not edit by hand. `SHOULD` and `MAY` requirements are counted here but listed only in the chapters and in `requirements.json`.

<!-- BEGIN GENERATED: requirement lists (npm run requirements) -->

| Level | System MUST | Host MUST | SHOULD | MAY | Total |
|---|---:|---:|---:|---:|---:|
| `core` | 53 | 82 | 24 | 2 | 151 |
| `async` | 20 | 17 | 6 | 3 | 46 |
| `triggers` | 18 | 11 | 6 | 3 | 38 |
| `options` | 6 | 3 | 1 | 1 | 11 |
| `conversational` | 4 | 8 | 3 | 0 | 15 |
| `realtime` | 2 | 3 | 1 | 0 | 6 |
| `test_mode` | 8 | 2 | 0 | 1 | 11 |
| `worker_pull` | 2 | 4 | 0 | 0 | 6 |
| `http_signatures` | 2 | 2 | 0 | 0 | 4 |
| `mcp_binding` | 0 | 15 | 1 | 1 | 17 |

Requirements that apply to both roles appear in both lists.

### Level `core`

#### System MUST (53)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-DISC-001 | [02-data-model](02-data-model.md) | Every FCP document and message body MUST be JSON ([RFC 8259](https://www.rfc-editor.org/rfc/rfc8259)) encoded as UTF-8. |
| FCP-DISC-011 | [02-data-model](02-data-model.md) | In input, output and payload schemas, amounts of money MUST use the shared `money` object (never a floating-point number), phone numbers MUST be E.164 strings with `"format": "e164"`, instants MUST be RFC 3339 date-times with an offset, calendar dates RFC 3339 full-dates, and time zones IANA names. |
| FCP-DISC-012 | [02-data-model](02-data-model.md) | Every action MUST declare the latency class within which its final outcome is known at the 99th percentile, measured from receiving the call; for an action that answers with a pending outcome, this is the time until the operation's final outcome, not the time to the HTTP 202 answer. |
| FCP-DISC-014 | [03-discover](03-discover.md) | A system MUST serve its manifest over HTTPS at a stable URL. |
| FCP-DISC-016 | [03-discover](03-discover.md) | A manifest MUST validate against `manifest.schema.json` and pass every manifest check of section 3.7. |
| FCP-DISC-017 | [03-discover](03-discover.md) | The manifest response MUST carry `Content-Type: application/json`, an `ETag` and a `Cache-Control` header with `max-age`. |
| FCP-DISC-019 | [03-discover](03-discover.md) | Arrays in the manifest MUST keep the same order across fetches while their content is unchanged. |
| FCP-DISC-022 | [03-discover](03-discover.md) | A manifest MUST NOT exceed 1 MiB (1,048,576 bytes); a system whose full declarations would exceed it MUST list actions as summaries with `href`. |
| FCP-DISC-023 | [03-discover](03-discover.md) | A detail document served at `href` MUST validate against `action.schema.json`, pass the manifest checks that apply to an action, carry the same `id` and `revision` as its summary, and be served, like the manifest, with `Content-Type: application/json`, an `ETag` and a `Cache-Control` header with `max-age`. |
| FCP-DISC-029 | [03-discover](03-discover.md) | When the manifest varies by credentials or by `Accept-Language`, the response MUST include a `Vary` header naming those request headers, and when it varies by credentials it MUST be marked `Cache-Control: private`. |
| FCP-CALL-005 | [04-call](04-call.md) | A system MUST accept calls at `POST {base_url}/actions/{action_id}` for every action revision its manifest lists. |
| FCP-CALL-006 | [04-call](04-call.md) | A system MUST validate `input` against the requested revision's input schema and answer `invalid_input` when it does not validate. |
| FCP-CALL-007 | [04-call](04-call.md) | A system MUST answer `unknown_action` for an action id it does not serve and `unknown_revision` for a revision of a known action that it does not serve. |
| FCP-CALL-008 | [04-call](04-call.md) | A system MUST answer every call with exactly one of: HTTP 200 and a result carrying a success or negative outcome; HTTP 202 and a pending result; or an HTTP 4xx or 5xx status and a problem; results MUST be sent as `application/json` and problems as `application/problem+json`. |
| FCP-CALL-016 | [04-call](04-call.md) | An action that needs context beyond the core members MUST request each field in its `context` list with a `purpose`, and MUST mark it `required` only if the action cannot run without it. |
| FCP-CALL-017 | [04-call](04-call.md) | A system MUST NOT fail a call because a requested field that is not marked `required` is absent. |
| FCP-OUT-001 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A system MUST express every result a flow author could want to branch on as a declared outcome, and MUST NOT signal a declared result with an HTTP error status. |
| FCP-OUT-002 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | The `outcome` of a result MUST name an outcome that the requested revision declares and that is enabled for the request's input. |
| FCP-OUT-003 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | The `output` of a result MUST validate against the output schema of its outcome. |
| FCP-OUT-009 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A result whose outcome declares `per_item_of` MUST include `item`, set to the key of one item of that array in the request: the string itself, or the object's `id`. |
| FCP-OUT-010 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A system MUST NOT return an outcome declared with `enabled_by` unless the member it points to is `true` in the request, or absent with a schema `default` of `true`. |
| FCP-ERR-001 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A system MUST report each technical problem as `application/problem+json` with a body that validates against `problem.schema.json`, whose `type` is one of the system problem types of Appendix A, and with the HTTP status Appendix A fixes for that type. |
| FCP-ERR-002 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A system MUST send `Retry-After` with `rate_limited` and `unavailable`. |
| FCP-ERR-003 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | `unsupported_version` MUST list `supported_versions`, `unknown_revision` MUST list in `supported_revisions` every revision of the action that the system serves, and `partial_failure` MUST list in `not_undone` every effect that happened and was not undone. |
| FCP-ERR-005 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A system MUST report an unexpected internal failure as `unavailable` only when a retry with the same Idempotency-Key is safe because no effect of the request remains, and MUST report it as `partial_failure` when an effect may have been partly applied. |
| FCP-SEC-001 | [09-security](09-security.md) | Every FCP request and delivery MUST use HTTPS with TLS 1.2 or later and certificate validation, and plaintext HTTP MUST NOT be used. |
| FCP-SEC-010 | [09-security](09-security.md) | Auth type `none` MUST be used only for test-mode calls to a system that lists `test_mode`. |
| FCP-SEC-011 | [09-security](09-security.md) | A system MUST accept only credentials it issued (for OAuth, only access tokens issued for itself as the audience), and MUST scope each credential to one account. |
| FCP-SEC-014 | [09-security](09-security.md) | A system MUST let an account owner rotate credentials and signing secrets without downtime. |
| FCP-SEC-015 | [09-security](09-security.md) | Every URL a system gives a host for a connection (`status_url`, subscription `Location`, action `href`) MUST have the same origin as `base_url`. |
| FCP-SEC-029 | [09-security](09-security.md) | A system MUST declare effects truthfully, and an action declared `["reads"]` MUST NOT change any state that another call could observe. |
| FCP-REL-001 | [10-reliability](10-reliability.md) | Both roles MUST assume at-least-once delivery of calls, resumes and events, and receivers MUST deduplicate them by Idempotency-Key, `webhook-id`, or event `source` and `id`. |
| FCP-REL-005 | [10-reliability](10-reliability.md) | For every action that is not read-only, a system MUST store the first final response (status and body, as defined in section 10.2) to each key, with a fingerprint of the request, for at least 24 hours, scoped to the account of the credential. |
| FCP-REL-006 | [10-reliability](10-reliability.md) | The fingerprint MUST cover the action id, `revision` and `input`, and MUST NOT cover `context` or `resume`, which may differ between attempts. |
| FCP-REL-007 | [10-reliability](10-reliability.md) | A request with a stored key and the same fingerprint MUST receive the stored response, and the effect MUST NOT happen again. |
| FCP-REL-008 | [10-reliability](10-reliability.md) | A request whose key belongs to a request still being processed MUST receive `in_flight` (409), and a request whose key was stored with a different fingerprint MUST receive `idempotency_mismatch` (422). |
| FCP-REL-009 | [10-reliability](10-reliability.md) | A system MUST answer `invalid_input` (400) to a call of an action that is not read-only when the call has no `Idempotency-Key`, or when its `Idempotency-Key` breaks the format of FCP-REL-002. |
| FCP-REL-027 | [10-reliability](10-reliability.md) | A system MUST NOT store against a key a problem whose `retryable` is `true` or a problem of step 1 of section 4.2, so that a later request with that key and the same fingerprint is processed as if the key had not been seen. |
| FCP-VER-002 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A system MUST answer `unsupported_version` (400), listing every version it supports in `supported_versions`, when a request's `FCP-Version` is missing or not supported. |
| FCP-VER-003 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | Resumes and event deliveries MUST carry the `FCP-Version` of the connection. |
| FCP-VER-005 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A system MUST publish a new revision for any breaking change listed in section 11.2, and MUST NOT make such a change to an existing revision. |
| FCP-VER-006 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | Revision numbers MUST increase, and a revision number MUST NOT be reused for a different declaration. |
| FCP-VER-008 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A system MUST set the `sunset` date of a deprecated revision at least 12 months after the day it first published the revision as deprecated, MUST NOT move an announced sunset date earlier, and MUST keep serving the revision through its sunset date. |
| FCP-VER-009 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | After the sunset date a system MUST answer calls to the retired revision with `unknown_revision`, listing in `supported_revisions` the revisions of the action it still serves. |
| FCP-VER-013 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A receiver MUST ignore object members it does not recognise in manifests, messages and problem details; this does not apply to an instance checked against a schema its sender declared closed, such as an output whose outcome schema sets `additionalProperties` to `false`. |
| FCP-VER-014 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A receiver MUST NOT fail on an unknown value of an open vocabulary (effects, capabilities, context fields, auth types), and a host MUST NOT offer an auth type it does not know. |
| FCP-VER-016 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | Extension data MUST be placed only in `ext` objects, keyed by the extension's reverse-DNS id, and extension vocabulary values (effects, capabilities, context fields, auth types) MUST be reverse-DNS names. |
| FCP-VER-017 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A system that uses an extension MUST declare it in the manifest's `extensions` with its id, version and stage. |
| FCP-VER-018 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | An extension MUST NOT change the meaning of a core member, and a system MUST answer correctly when a host ignores all extension data. |
| FCP-VER-020 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | Implementers other than this project MUST NOT define extension ids under `org.flowconnectprotocol`. |
| FCP-CONF-001 | [12-conformance](12-conformance.md) | A system MUST list in `capabilities` every level and profile it implements, always including `core`, and MUST NOT list one it does not implement. |
| FCP-CONF-002 | [12-conformance](12-conformance.md) | An implementation that claims a level or profile MUST meet every MUST requirement of the `core` level and of the claimed level or profile that applies to its role. |
| FCP-PROF-038 | [13-profiles](13-profiles.md) | A system whose manifest does not list `test_mode` MUST answer `invalid_input` to a call or subscription request whose `mode` is `"test"`, and MUST NOT perform it as a live request. |

#### Host MUST (82)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-DISC-001 | [02-data-model](02-data-model.md) | Every FCP document and message body MUST be JSON ([RFC 8259](https://www.rfc-editor.org/rfc/rfc8259)) encoded as UTF-8. |
| FCP-DISC-002 | [02-data-model](02-data-model.md) | A host MUST choose text from a language map by the run's locale: the exact tag first, then the primary language subtag, then the manifest's default language. |
| FCP-DISC-003 | [02-data-model](02-data-model.md) | A host MUST resolve FCP shared definitions from a local copy and MUST NOT dereference any `$ref` over the network. |
| FCP-DISC-004 | [02-data-model](02-data-model.md) | A host MUST be able to render a form for any schema that uses only the input subset. |
| FCP-DISC-005 | [02-data-model](02-data-model.md) | A host MUST validate instances with full JSON Schema 2020-12 semantics and MUST treat the formats `e164`, `date`, `date-time` and `uri` as assertions. |
| FCP-DISC-007 | [02-data-model](02-data-model.md) | For an input member marked `x-fcp-secret: true`, a host MUST store the value in its secret vault, MUST NOT show, log or echo it after entry, and MUST NOT let authors compose it from flow variables. |
| FCP-DISC-008 | [02-data-model](02-data-model.md) | For an input member marked `x-fcp-static: true`, a host MUST require a literal value at design time and MUST refuse a templated or runtime value. |
| FCP-DISC-009 | [02-data-model](02-data-model.md) | A host MUST mask every value marked `x-fcp-sensitive` in logs, traces, run inspectors and audit records: `redact` hides the whole value and `last4` keeps only its last four characters. |
| FCP-DISC-013 | [02-data-model](02-data-model.md) | A host MUST create a connection once per tenant and system account and reuse it for every step that uses that system, and MUST NOT store URLs or credentials in individual steps. |
| FCP-DISC-031 | [02-data-model](02-data-model.md) | A host MUST NOT move a flow's steps or subscriptions from one connection to another unless both manifests carry the same `system.id` and the other manifest serves every action and trigger the flow uses at the revision the flow pins; when they do, it MAY move them. |
| FCP-DISC-020 | [03-discover](03-discover.md) | A host MUST send `FCP-Version` when fetching a manifest or an action detail document. |
| FCP-DISC-021 | [03-discover](03-discover.md) | A host MUST revalidate a cached manifest no later than when its `max-age` expires, sending `If-None-Match` when it holds an `ETag`. |
| FCP-DISC-024 | [03-discover](03-discover.md) | A host MUST fetch the detail document of a summarised action before rendering it as a step, and MUST treat it as part of the manifest for caching, validation and pinning. |
| FCP-DISC-026 | [03-discover](03-discover.md) | A host MUST validate every fetched manifest and detail document against its schema and the manifest checks of section 3.7, and MUST reject an invalid document as a whole. |
| FCP-DISC-027 | [03-discover](03-discover.md) | When creating a connection, a host MUST call the `connection_test` action with the new credentials and show its result to the user before saving the connection. |
| FCP-DISC-028 | [03-discover](03-discover.md) | When a manifest cannot be fetched or fails validation, a host MUST keep live flows running on the last good copy, MUST alert the connection owner, and, once `max-age` plus a grace period of at least 24 hours has passed, MUST block publishing flow versions that use the connection until a valid manifest is fetched. |
| FCP-DISC-030 | [03-discover](03-discover.md) | A host that sends credentials when fetching a manifest MUST cache the result per connection, never across tenants. |
| FCP-CALL-001 | [04-call](04-call.md) | A host MUST invoke an action with `POST {base_url}/actions/{action_id}` and a body that validates against `call-request.schema.json`. |
| FCP-CALL-002 | [04-call](04-call.md) | Every call MUST carry `FCP-Version`, `Content-Type: application/json`, `Idempotency-Key`, `traceparent`, and the credentials of the connection's auth method. |
| FCP-CALL-003 | [04-call](04-call.md) | `revision` MUST be the revision of the action that the running flow version was published against. |
| FCP-CALL-004 | [04-call](04-call.md) | `input` MUST contain only members declared in the action's input schema and MUST validate against that schema before the request is sent. |
| FCP-CALL-011 | [04-call](04-call.md) | `context` MUST contain `run_id`, `step_id`, `visit`, `locale`, `timezone`, `deadline_ms` and `mode`. |
| FCP-CALL-012 | [04-call](04-call.md) | `visit` MUST be 1 on a run's first entry into a step and MUST increase by one on every later entry into the same step in the same run. |
| FCP-CALL-013 | [04-call](04-call.md) | `run_id` and `step_id` MUST be opaque identifiers that contain no personal data and no secrets. |
| FCP-CALL-014 | [04-call](04-call.md) | `deadline_ms` MUST be the time left, when the request is sent, before the host stops waiting for this call. |
| FCP-CALL-015 | [04-call](04-call.md) | A host MUST NOT include any context member other than the core members and the fields the action requests that the host's policy permits it to send; `contact.ref` counts as requested whenever the action requests any `contact` field, and `contact.phone_attestation` whenever `contact.phone` is sent. |
| FCP-CALL-018 | [04-call](04-call.md) | A host MUST NOT offer an action for use in a flow when it cannot send a context field that the action marks `required`. |
| FCP-OUT-006 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A host MUST render every action as a step whose exits are its effective outcomes plus the reserved exits `error` and `timeout`. |
| FCP-OUT-007 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A host MUST NOT allow a flow version to be published while the exit of a non-optional effective outcome is unwired. |
| FCP-OUT-008 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A host MUST route an optional outcome whose exit is unwired to a flow-level handler for the outcome's class, and MUST document that behaviour. |
| FCP-OUT-011 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A host MUST treat input members referenced by `per_item_of` or `enabled_by` as static, requiring literal values at design time. |
| FCP-OUT-012 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A host MUST apply the checks of section 5.7, in order, to every result before following any exit. |
| FCP-OUT-013 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A host MUST NOT guess an exit: a result that fails a check MUST take the `error` exit with `undeclared_outcome` or `invalid_response`, and MUST NOT be retried. |
| FCP-OUT-014 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A host MUST map output members into flow variables only through JSON Pointers ([RFC 6901](https://www.rfc-editor.org/rfc/rfc6901)) into the validated output. |
| FCP-OUT-015 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | On the `error` exit a host MUST make the problem type's short name available to the flow, and on the `timeout` exit of an action that is not read-only it MUST indicate that the effect may have happened. |
| FCP-ERR-006 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A host MUST handle a response that is neither a result (section 5.7) nor a recognised problem body (section 5.9) as the table of section 5.9 specifies. |
| FCP-ERR-008 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A host MUST expose host-side problem types only on the `error` exit and MUST NOT send them to a system. |
| FCP-SEC-001 | [09-security](09-security.md) | Every FCP request and delivery MUST use HTTPS with TLS 1.2 or later and certificate validation, and plaintext HTTP MUST NOT be used. |
| FCP-SEC-002 | [09-security](09-security.md) | A host MUST send every outbound FCP request (manifest, detail document, call, options, status, cancel, subscription, OAuth token) through egress controls that resolve every A and AAAA record of the destination and refuse the request if any resolved address, after canonicalising IPv4-mapped, IPv4-compatible and NAT64 forms, falls in a blocked range of section 9.3. |
| FCP-SEC-003 | [09-security](09-security.md) | A host MUST connect only to an address it validated, without a second name lookup, and MUST NOT follow HTTP redirects. |
| FCP-SEC-004 | [09-security](09-security.md) | In live mode a host MUST connect only to port 443, and MUST give systems a `resume.url` or subscription `url` only on port 443. |
| FCP-SEC-005 | [09-security](09-security.md) | A host MUST refuse to create a connection whose manifest or `base_url` fails egress controls, and MUST report a call refused by egress controls as `destination_blocked` on the `error` exit. |
| FCP-SEC-008 | [09-security](09-security.md) | For `api_key`, a host MUST send the key only in the declared header, preceded by `prefix` when one is declared. |
| FCP-SEC-009 | [09-security](09-security.md) | For `oauth2_client_credentials`, a host MUST obtain access tokens from `token_url` with the client credentials grant and the declared scopes, MUST cache each token until shortly before it expires, and MUST use it only with the system whose manifest declared that `token_url`. |
| FCP-SEC-010 | [09-security](09-security.md) | Auth type `none` MUST be used only for test-mode calls to a system that lists `test_mode`. |
| FCP-SEC-012 | [09-security](09-security.md) | A host MUST keep credentials, signing secrets and access tokens per connection, MUST NOT share them across tenants, and MUST store them encrypted in a vault from which users cannot read them back after entry. |
| FCP-SEC-013 | [09-security](09-security.md) | A host MUST NOT place credentials, signing secrets, `x-fcp-secret` values or resume tokens in flow definitions, URLs, logs, traces, idempotency keys or exported flows. |
| FCP-SEC-016 | [09-security](09-security.md) | A host MUST send connection credentials only to the origin of `base_url`, to the manifest URL, and, for OAuth, to `token_url`, and MUST refuse a URL returned by a system whose origin differs from that of `base_url`. |
| FCP-SEC-025 | [09-security](09-security.md) | A host MUST send only the action's declared inputs and the context the action requested and the host permits, and MUST NOT send whole sessions, conversations, contact records or undeclared variables. |
| FCP-SEC-027 | [09-security](09-security.md) | A host MUST treat `effects`, latency classes and all manifest text as advisory claims, and its local policy MUST take precedence over them. |
| FCP-SEC-028 | [09-security](09-security.md) | A host MUST require explicit confirmation by the flow author or an administrator before publishing a flow version that uses an action whose effects include `money`, `irreversible`, or an effect value the host does not recognise. |
| FCP-SEC-030 | [09-security](09-security.md) | A host MUST display manifest text as plain text, never as markup, and MUST treat it as untrusted data rather than as instructions to any person or automated assistant. |
| FCP-SEC-031 | [09-security](09-security.md) | A host MUST keep an append-only audit record of every call, resume and event, holding at least the time, tenant, connection, action or trigger and its revision, run and step, Idempotency-Key or event id, outcome or problem type, signature verification result, and trace id. |
| FCP-SEC-032 | [09-security](09-security.md) | Audit records MUST NOT contain request or response bodies unless an administrator enables it, and then MUST apply `x-fcp-sensitive` masking. |
| FCP-REL-001 | [10-reliability](10-reliability.md) | Both roles MUST assume at-least-once delivery of calls, resumes and events, and receivers MUST deduplicate them by Idempotency-Key, `webhook-id`, or event `source` and `id`. |
| FCP-REL-002 | [10-reliability](10-reliability.md) | A host MUST send an `Idempotency-Key` header on every call, as a structured-field string ([RFC 9651](https://www.rfc-editor.org/rfc/rfc9651)) holding 1 to 255 characters between its quotes, each a printable ASCII character other than `"` and `\`, so that the key needs no escaping. |
| FCP-REL-003 | [10-reliability](10-reliability.md) | The key MUST be derived deterministically from the connection, `run_id`, `step_id` and `visit`, so that it is identical for every attempt of one visit and different for every other visit. |
| FCP-REL-004 | [10-reliability](10-reliability.md) | The key MUST NOT contain or reveal secrets or personal data. |
| FCP-REL-011 | [10-reliability](10-reliability.md) | A host MUST retry only transport failures and problems whose `retryable` is `true`, and MUST NOT retry a call that returned a declared outcome. |
| FCP-REL-012 | [10-reliability](10-reliability.md) | Every retry of a call MUST carry the same `Idempotency-Key` and the same body, except for `context.deadline_ms`. |
| FCP-REL-013 | [10-reliability](10-reliability.md) | A host MUST wait at least the `Retry-After` delay when a response gives one. |
| FCP-REL-015 | [10-reliability](10-reliability.md) | A host MUST NOT start a retry that cannot complete before the step's deadline. |
| FCP-REL-016 | [10-reliability](10-reliability.md) | A host MUST stop waiting for a call when its deadline passes and take the `timeout` exit. |
| FCP-REL-017 | [10-reliability](10-reliability.md) | When transport failures of an action that is not read-only exhaust the retries, so that the effect may or may not have happened, a host MUST take the `error` exit with `effect_unknown`. |
| FCP-REL-018 | [10-reliability](10-reliability.md) | A host MUST accept response bodies of at least 64 KiB (65,536 bytes), and MAY refuse larger ones with `response_too_large` on the `error` exit. |
| FCP-REL-020 | [10-reliability](10-reliability.md) | A host MUST implement the failure behaviours of the table in section 10.6. |
| FCP-REL-024 | [10-reliability](10-reliability.md) | A host MUST send a W3C `traceparent` header on every call, and SHOULD send `tracestate` when it has one. |
| FCP-VER-001 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A host MUST send `FCP-Version` on every request it makes to a system, set to the protocol version the connection uses. |
| FCP-VER-003 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | Resumes and event deliveries MUST carry the `FCP-Version` of the connection. |
| FCP-VER-010 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A host MUST pin every published flow version to the revisions of the actions and triggers it uses, and MUST NOT move a published flow version to a new revision automatically. |
| FCP-VER-011 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A host MUST warn the owners of flow versions that use a deprecated revision, and SHOULD show the `sunset` date and `replaced_by` target. |
| FCP-VER-012 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | When an author upgrades a step to a new revision, a host MUST show which input members and outcomes changed, and MUST require every new non-optional outcome to be wired before publishing. |
| FCP-VER-013 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A receiver MUST ignore object members it does not recognise in manifests, messages and problem details; this does not apply to an instance checked against a schema its sender declared closed, such as an output whose outcome schema sets `additionalProperties` to `false`. |
| FCP-VER-014 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A receiver MUST NOT fail on an unknown value of an open vocabulary (effects, capabilities, context fields, auth types), and a host MUST NOT offer an auth type it does not know. |
| FCP-VER-015 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | A host MUST NOT pass values from unrecognised members of a result into flow variables. |
| FCP-VER-016 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | Extension data MUST be placed only in `ext` objects, keyed by the extension's reverse-DNS id, and extension vocabulary values (effects, capabilities, context fields, auth types) MUST be reverse-DNS names. |
| FCP-VER-020 | [11-versioning-and-extensions](11-versioning-and-extensions.md) | Implementers other than this project MUST NOT define extension ids under `org.flowconnectprotocol`. |
| FCP-CONF-002 | [12-conformance](12-conformance.md) | An implementation that claims a level or profile MUST meet every MUST requirement of the `core` level and of the claimed level or profile that applies to its role. |
| FCP-CONF-004 | [12-conformance](12-conformance.md) | A host MUST publish which levels and profiles it implements. |
| FCP-CONF-005 | [12-conformance](12-conformance.md) | A host MUST NOT offer for use an action that declares a pending outcome unless it implements `async`, nor a trigger unless it implements `triggers`. |
| FCP-CONF-006 | [12-conformance](12-conformance.md) | A host that does not implement `options` MUST let authors enter values for fields marked `x-fcp-options` by hand, validated against the field's schema. |
| FCP-CONF-007 | [12-conformance](12-conformance.md) | A host MUST NOT create a connection to a system whose manifest sets `http_signatures.required` to `true` unless the host implements the `http_signatures` profile. |

### Level `async`

#### System MUST (20)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-OUT-004 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | A pending outcome MUST declare `resolves_to`, a non-empty list of success or negative outcomes of the same action, and no other outcome may declare `resolves_to`; a system MUST NOT add `resolves_to` to a success or negative outcome. |
| FCP-OUT-005 | [05-outcomes-and-errors](05-outcomes-and-errors.md) | An action whose latency class is `deferred`, meaning its final outcome can take hours or days ([2.10](02-data-model.md#210-latency-classes)), MUST declare a pending outcome. |
| FCP-RES-001 | [06-resume](06-resume.md) | A system that declares any pending outcome MUST list `async` in its `capabilities`. |
| FCP-RES-002 | [06-resume](06-resume.md) | A pending result MUST include `operation` with `id`, `status_url`, `poll_after_s` and `expires_at`. |
| FCP-RES-003 | [06-resume](06-resume.md) | When a system cannot reach a final outcome within `context.deadline_ms` for an action that declares a pending outcome, it MUST return the pending result before the deadline. |
| FCP-RES-004 | [06-resume](06-resume.md) | `status_url` MUST be an https URL with the same origin as `base_url`. |
| FCP-RES-008 | [06-resume](06-resume.md) | A system MUST return `resume.token` exactly as received and MUST NOT use it for any other purpose. |
| FCP-RES-009 | [06-resume](06-resume.md) | While an operation is pending, `GET {status_url}` MUST answer 202 with `Retry-After` and the pending result. |
| FCP-RES-010 | [06-resume](06-resume.md) | Once an operation has a final outcome, `GET {status_url}` MUST answer 200 with the final envelope, whose `outcome` is one of the pending outcome's `resolves_to` and whose `output` validates against that outcome's schema. |
| FCP-RES-011 | [06-resume](06-resume.md) | Once an operation has a final outcome, every later poll answer and push for it MUST carry the same outcome and output. |
| FCP-RES-013 | [06-resume](06-resume.md) | For an operation that is unknown, cancelled, or expired without a final outcome, `GET {status_url}` MUST answer 410 with the problem `gone`. |
| FCP-RES-016 | [06-resume](06-resume.md) | A resume POST MUST carry `FCP-Version`, `Content-Type: application/json`, a Standard Webhooks signature, and a body that validates against `resume-request.schema.json#/$defs/final`. |
| FCP-RES-017 | [06-resume](06-resume.md) | A system MUST NOT send a resume after `resume.expires_at`, as extended by heartbeats the host granted. |
| FCP-RES-018 | [06-resume](06-resume.md) | Retries of one resume delivery MUST reuse its `webhook-id`, and a system MUST stop retrying on any 2xx, 400, 401, 403, 404 or 410 reply, and no later than 72 hours after the first attempt. |
| FCP-RES-026 | [06-resume](06-resume.md) | A system that does not support cancellation MUST answer `DELETE {status_url}` for a pending operation with 405, and after a cancellation it accepted MUST NOT deliver a resume for that operation. |
| FCP-RES-035 | [06-resume](06-resume.md) | After an operation has reached a final result, a system MUST answer `DELETE {status_url}` with 410 and the problem `gone`, MUST NOT undo or change that result, and MUST keep answering `GET {status_url}` with the same final envelope at least until the operation's `expires_at`. |
| FCP-SEC-006 | [09-security](09-security.md) | A system MUST apply the egress controls of section 9.3, including port 443 only in live mode, before sending anything to a host-supplied `resume.url`. |
| FCP-SEC-017 | [09-security](09-security.md) | A system MUST sign every resume and heartbeat with Standard Webhooks v1: `webhook-id`, `webhook-timestamp` in Unix seconds, and `webhook-signature` holding `v1,` plus the base64 HMAC-SHA256 of `{webhook-id}.{webhook-timestamp}.{raw body}` keyed with the connection's signing secret. |
| FCP-SEC-019 | [09-security](09-security.md) | A signing secret MUST consist of at least 24 random bytes, written `whsec_` followed by their base64 encoding, and MUST be issued per connection and shown to the account owner only once. |
| FCP-SEC-020 | [09-security](09-security.md) | While a signing secret is being rotated, a system MUST sign each message with both the old and the new secret, as space-separated signatures, for an overlap of at most 7 days. |

#### Host MUST (17)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-RES-005 | [06-resume](06-resume.md) | A host MUST include `resume` in every call to an action that declares a pending outcome. |
| FCP-RES-006 | [06-resume](06-resume.md) | A host MUST mint a new resume token for every wait, with at least 128 bits of entropy, bound to the tenant, connection, run, step and visit, valid for one final result only, expiring with the wait, and never accepted as a credential for anything else. |
| FCP-RES-007 | [06-resume](06-resume.md) | `resume.url` MUST be an https endpoint of the host dedicated to the connection. |
| FCP-RES-014 | [06-resume](06-resume.md) | A host MUST support polling `status_url` and, except for the polls at the wait's expiry (section 6.7) and after a cancel answered 410 (FCP-RES-036), MUST NOT poll before `poll_after_s`, or the latest `Retry-After`, has elapsed. |
| FCP-RES-033 | [06-resume](06-resume.md) | When `GET {status_url}` answers 410 `gone` before the wait has reached its expiry, a host MUST end the wait on the `error` exit with the problem type `gone`. |
| FCP-RES-020 | [06-resume](06-resume.md) | A host MUST accept resume POSTs at `resume.url` and answer them as the table of section 6.4 specifies. |
| FCP-RES-021 | [06-resume](06-resume.md) | The first final result a host accepts for a wait, by poll or by push, MUST decide the exit; later results MUST NOT change the run. |
| FCP-RES-032 | [06-resume](06-resume.md) | A host MUST check every final result it receives for a wait, by poll or by push, in this order: the envelope validates against its schema (`operation-status.schema.json#/$defs/final` for a poll, `resume-request.schema.json#/$defs/final` for a push), the outcome is in the pending outcome's `resolves_to`, and the output validates against that outcome's schema; when a check fails it MUST end the wait on the `error` exit with `undeclared_outcome` for the second check and `invalid_response` for the others, and MUST answer such a push with 400 `invalid_input`. |
| FCP-RES-023 | [06-resume](06-resume.md) | A host MUST answer a valid heartbeat with 200 and the expiry it granted, which MUST NOT exceed the host's maximum wait. |
| FCP-RES-034 | [06-resume](06-resume.md) | A host MUST answer a heartbeat whose signature or timestamp fails verification with 401 `unauthorized`, and one whose token is unknown, expired, cancelled or already used for a final result with 410 `gone`, checking the signature first and changing nothing in either case. |
| FCP-RES-036 | [06-resume](06-resume.md) | When `DELETE {status_url}` answers 410, a host MUST poll `status_url` at once, without waiting for `Retry-After`; when the poll returns a final result and the run is still at the step, the host MUST check it as FCP-RES-032 requires and follow its outcome's exit instead of `timeout`, and when the run has already left the step it MUST record the result in its audit log without changing the run. |
| FCP-RES-027 | [06-resume](06-resume.md) | A host MUST store waits and their timers durably, so that a restart neither loses a wait nor skips its expiry. |
| FCP-RES-028 | [06-resume](06-resume.md) | A host MUST take the `timeout` exit when a wait reaches its expiry without a final result. |
| FCP-RES-030 | [06-resume](06-resume.md) | A host MUST support holding a step on a pending result until a final outcome or the expiry, with the pending outcome's `resolves_to` outcomes as the step's exits. |
| FCP-SEC-021 | [09-security](09-security.md) | A host MUST verify signatures over the raw received bytes with a constant-time comparison, MUST accept a message when any `v1` signature verifies with any active secret of the connection, and MUST ignore signature versions it does not know. |
| FCP-SEC-022 | [09-security](09-security.md) | A host MUST reject, with 401 and no change of state, a message whose `webhook-timestamp` differs from its clock by more than 5 minutes. |
| FCP-SEC-023 | [09-security](09-security.md) | A host MUST hold at least two active signing secrets per connection so that rotation needs no downtime. |

### Level `triggers`

#### System MUST (18)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-TRG-001 | [07-triggers](07-triggers.md) | A system that declares triggers MUST list `triggers` in its `capabilities`, and every trigger MUST list `webhook` in `delivery`. |
| FCP-TRG-002 | [07-triggers](07-triggers.md) | `subject` and every entry of `correlation` MUST be JSON Pointers to scalar members of the payload schema. |
| FCP-TRG-003 | [07-triggers](07-triggers.md) | Every trigger example MUST validate against its payload schema. |
| FCP-TRG-004 | [07-triggers](07-triggers.md) | A system MUST accept `POST {base_url}/subscriptions` with a body that validates against `subscription.schema.json#/$defs/request`, and answer 201 with a `Location` header on the origin of `base_url` and a body that validates against `subscription.schema.json#/$defs/response`. |
| FCP-TRG-005 | [07-triggers](07-triggers.md) | A system MUST validate a subscription's `filter` against the trigger's filter schema and check its `url` with the egress controls of [9.3](09-security.md#93-egress-controls), answering `invalid_input` when either check fails. |
| FCP-TRG-006 | [07-triggers](07-triggers.md) | A system MUST support `POST {Location}/renew`, answering 200 with the subscription and its new `expires_at`, and `DELETE {Location}`, answering 204. |
| FCP-TRG-009 | [07-triggers](07-triggers.md) | A system MUST NOT deliver events for a subscription after it expired or was deleted, and MUST answer `gone` to renew requests for such a subscription. |
| FCP-TRG-012 | [07-triggers](07-triggers.md) | A system MUST deliver each event with `POST` to the subscription `url`, as `Content-Type: application/cloudevents+json`, with `FCP-Version`, a Standard Webhooks signature, and a body that validates against `event.schema.json#/$defs/webhook`. |
| FCP-TRG-013 | [07-triggers](07-triggers.md) | In each event, `type` MUST be the trigger type, `fcprevision` the subscribed revision, `fcpsubscription` the subscription id, `data` MUST validate against that revision's payload schema, and `subject` MUST be the string form of the payload member named by the trigger's `subject` pointer. |
| FCP-TRG-014 | [07-triggers](07-triggers.md) | An event `id` MUST be unique per `source` and stable across delivery retries, and the `webhook-id` header MUST equal it. |
| FCP-TRG-015 | [07-triggers](07-triggers.md) | An event's `source` MUST be the system's `base_url`, exactly as the manifest gives it. |
| FCP-TRG-019 | [07-triggers](07-triggers.md) | A system MUST NOT retry a delivery more than 72 hours after its first attempt, or after a 400, 401, 403, 404 or 410 reply. |
| FCP-TRG-020 | [07-triggers](07-triggers.md) | On a 410 reply a system MUST delete the subscription. |
| FCP-TRG-031 | [07-triggers](07-triggers.md) | For a trigger that lists `poll`, a system MUST serve `GET {base_url}/events?trigger={type}&cursor={cursor}&limit={n}` with a body that validates against `event-page.schema.json`. |
| FCP-TRG-032 | [07-triggers](07-triggers.md) | The poll endpoint MUST return `next_cursor` even when no events are available, and MUST return the same events for the same cursor while it retains them. |
| FCP-SEC-007 | [09-security](09-security.md) | A system MUST apply the egress controls of section 9.3, including port 443 only in live mode, before sending anything to a host-supplied subscription `url`. |
| FCP-SEC-018 | [09-security](09-security.md) | A system MUST sign every event delivery as FCP-SEC-017 specifies for resumes. |
| FCP-SEC-034 | [09-security](09-security.md) | A system that delivers events MUST meet FCP-SEC-019 and FCP-SEC-020 for the signing secrets it signs them with. |

#### Host MUST (11)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-TRG-010 | [07-triggers](07-triggers.md) | A host MUST subscribe to each trigger a published flow uses, with a `url` unique to the connection and the subscription, and MUST renew the subscription before its `expires_at`. |
| FCP-TRG-021 | [07-triggers](07-triggers.md) | A host MUST verify each delivery's signature and timestamp ([9.7](09-security.md#97-signing-system-to-host-messages)) before any other check of section 7.4 and before acting on it, and answer 401 when verification fails or the delivery URL belongs to no connection whose secrets it holds. |
| FCP-TRG-022 | [07-triggers](07-triggers.md) | A host MUST deduplicate deliveries by the pair of event `source` and `id`, separately for each subscription (for polled events, for each connection and trigger), for at least 72 hours, answering a duplicate of an accepted delivery with 200 and the original acknowledgement and acting on nothing. |
| FCP-TRG-023 | [07-triggers](07-triggers.md) | A host MUST validate `data` against the payload schema of the revision in `fcprevision`, answering 400 (`invalid_input`) and acting on nothing when it does not validate. |
| FCP-TRG-024 | [07-triggers](07-triggers.md) | A host MUST answer 410 (`gone`) to a delivery that passed verification but is for a subscription it no longer uses. |
| FCP-TRG-025 | [07-triggers](07-triggers.md) | A host MUST answer every accepted delivery with 200 and a body that validates against `event-ack.schema.json`, whose `result` is `woke` if it woke a waiting run, otherwise `started` if it started a run, otherwise `ignored`. |
| FCP-TRG-027 | [07-triggers](07-triggers.md) | A host MUST wake a waiting run only when the event's `type` equals the wait's trigger type and the value at the wait's correlation pointer in `data` equals the stored value (JSON equality). |
| FCP-TRG-028 | [07-triggers](07-triggers.md) | A host MUST either refuse to publish a flow that could hold two waits on the same trigger type, pointer and value at once, or wake only the earliest such wait and document that rule. |
| FCP-TRG-029 | [07-triggers](07-triggers.md) | A host MUST NOT assume that events arrive in the order they happened. |
| FCP-TRG-034 | [07-triggers](07-triggers.md) | A host that polls for events MUST apply the checks of section 7.4 to them, except signature verification and the subscription check. |
| FCP-SEC-035 | [09-security](09-security.md) | A host that receives events MUST meet FCP-SEC-021, FCP-SEC-022 and FCP-SEC-023 for event deliveries, and SHOULD meet FCP-SEC-024. |

### Level `options`

#### System MUST (6)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-OPT-001 | [08-options](08-options.md) | A system that marks any field with `x-fcp-options` MUST list `options` in its `capabilities` and serve `POST {base_url}/options`. |
| FCP-OPT-002 | [08-options](08-options.md) | `depends_on` MUST list every input member the options depend on, and every entry MUST resolve to a member of the same input schema. |
| FCP-OPT-003 | [08-options](08-options.md) | The options endpoint MUST accept bodies that validate against `options.schema.json#/$defs/request` and answer 200 with a body that validates against `options.schema.json#/$defs/response`. |
| FCP-OPT-004 | [08-options](08-options.md) | Every returned `value` MUST validate against the field's schema, or against its items schema when the field is an array. |
| FCP-OPT-005 | [08-options](08-options.md) | The options endpoint MUST NOT have side effects. |
| FCP-OPT-006 | [08-options](08-options.md) | A system MUST answer `invalid_input` when `field` does not name a member marked `x-fcp-options` in the given revision. |

#### Host MUST (3)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-OPT-008 | [08-options](08-options.md) | A host MUST send in `input` only the members named in the field's `depends_on`, and never a member marked `x-fcp-secret`. |
| FCP-OPT-009 | [08-options](08-options.md) | A host MUST fetch options again when a value named in `depends_on` changes, and SHOULD clear a selection that is no longer offered. |
| FCP-OPT-011 | [08-options](08-options.md) | A host MUST NOT reject a templated runtime value only because the options did not list it, unless the field is `x-fcp-static`. |

### Level `conversational`

#### System MUST (4)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-PROF-001 | [13-profiles](13-profiles.md) | A system whose actions request any conversational context field MUST list `conversational` in its `capabilities`. |
| FCP-PROF-041 | [13-profiles](13-profiles.md) | A system MUST NOT treat `contact.phone` as proof that the person controls the number unless `contact.phone_attestation` is `"channel"` or `"host"` and the system has chosen to trust that connection to make that claim, and MUST treat `"none"`, a missing attestation or a value it does not recognise as unverified. |
| FCP-PROF-008 | [13-profiles](13-profiles.md) | An output member intended to be offered to a person as a list of options MUST use the shared `choices` definition: an array of objects with a string `id`, a `title` and an optional `description`. |
| FCP-PROF-011 | [13-profiles](13-profiles.md) | The pointers in a trigger's `profiles.conversational.contact` MUST resolve in the payload schema to an E.164 string for `phone` and to strings for `name` and `ref`. |

#### Host MUST (8)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-PROF-002 | [13-profiles](13-profiles.md) | A host that implements `conversational` MUST be able to send `channel`, `contact.ref`, `contact.phone` and `contact.name` when an action requests them and the tenant's policy permits it. |
| FCP-PROF-003 | [13-profiles](13-profiles.md) | `contact.ref` MUST be stable for one person on one connection, MUST differ for the same person on different connections, and MUST NOT be derivable from the person's phone number or other personal data without a secret the host keeps. |
| FCP-PROF-004 | [13-profiles](13-profiles.md) | Whenever a host sends `contact`, it MUST include `contact.ref`, and it MUST include `contact.phone` or `contact.name` only when the action requested that field. |
| FCP-PROF-005 | [13-profiles](13-profiles.md) | A host MUST let tenants refuse to send `contact.phone` and `contact.name` to a connection, and MUST show each requested field's `purpose` when a tenant decides. |
| FCP-PROF-007 | [13-profiles](13-profiles.md) | `channel` MUST be the channel the person is using when the call is made. |
| FCP-PROF-040 | [13-profiles](13-profiles.md) | Whenever a host sends `contact.phone`, it MUST send `contact.phone_attestation` with it, MUST send `"channel"` or `"host"` only when that value's definition in section 13.1 holds and `"none"` in every other case, and in particular MUST NOT send `"channel"` for a voice caller ID that the network did not attest, nor for a number the person typed or that came from any other source. |
| FCP-PROF-010 | [13-profiles](13-profiles.md) | A host MUST be able to present a `choices` array on every channel it supports, and MUST make the `id` of the option the person picks available to the flow. |
| FCP-PROF-012 | [13-profiles](13-profiles.md) | Before a run started by an event contacts the person named by those pointers, a host MUST apply the tenant's consent, opt-out and messaging rules for that person and channel. |

### Level `realtime`

#### System MUST (2)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-PROF-013 | [13-profiles](13-profiles.md) | A system that claims `realtime` MUST answer calls to its `instant` actions within 1 second and to its `interactive` actions within 3 seconds at the 99th percentile, measured from receiving the request to sending the last byte of the response. |
| FCP-PROF-014 | [13-profiles](13-profiles.md) | For an action that declares a pending outcome, a system that claims `realtime` MUST return the pending result within 3 seconds whenever it cannot return a final outcome within that time. |

#### Host MUST (3)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-REL-028 | [10-reliability](10-reliability.md) | On a real-time channel, a host MUST make at most 3 attempts of a call in total, the first included, all within the step's deadline. |
| FCP-PROF-015 | [13-profiles](13-profiles.md) | On a real-time channel, a host MUST NOT offer an action whose latency class is `slow` or `deferred` unless the action declares a pending outcome. |
| FCP-PROF-016 | [13-profiles](13-profiles.md) | On a real-time channel, a host MUST set `deadline_ms` to at most 5000 for the whole step, retries included. |

### Level `test_mode`

#### System MUST (8)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-PROF-018 | [13-profiles](13-profiles.md) | A system that claims `test_mode` MUST accept `context.mode` `"test"` on every action, and a test-mode call MUST NOT cause any real-world effect: no money moved, no person contacted, no change visible to live calls. |
| FCP-PROF-019 | [13-profiles](13-profiles.md) | In test mode a system MUST validate input and answer outcomes, outputs and problems exactly as the live rules of this specification require. |
| FCP-PROF-020 | [13-profiles](13-profiles.md) | When `context.test_outcome` names an outcome that is enabled for the input, a system MUST answer with that outcome, or, when the outcome is in the `resolves_to` of a pending outcome, as FCP-PROF-036 specifies; when it names anything else, the system MUST answer `invalid_input`. |
| FCP-PROF-021 | [13-profiles](13-profiles.md) | A system MUST keep stored idempotency responses for test mode separate from those for live mode. |
| FCP-PROF-024 | [13-profiles](13-profiles.md) | Events of a subscription created with `mode` `"test"` MUST carry `fcpmode` `"test"`, and a system MUST NOT send test events to a live subscription. |
| FCP-PROF-036 | [13-profiles](13-profiles.md) | When `context.test_outcome` names an outcome that is enabled for the input and listed in the `resolves_to` of a pending outcome, a system MUST answer with that pending outcome and an operation whose `poll_after_s` is at most 10, and MUST give the operation the named final outcome within those seconds, so that the first poll after `poll_after_s`, and any resume push, carries it. |
| FCP-PROF-037 | [13-profiles](13-profiles.md) | A system that serves test mode and live mode from different `base_url`s MUST use the same `system.id` in both manifests and MUST keep their action ids, revisions, outcomes and triggers identical, so that only `capabilities` and `auth` differ between the two manifests, besides `base_url` and the URLs on its origin. |
| FCP-PROF-039 | [13-profiles](13-profiles.md) | At a `base_url` that serves only test mode, such as a sandbox whose credentials are valid only for test mode (FCP-PROF-022), a system MUST answer `forbidden` to every call and subscription request whose `mode` is absent or `"live"`, and MUST NOT treat an absent `mode` as `"test"`. |

#### Host MUST (2)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-PROF-023 | [13-profiles](13-profiles.md) | A host MUST send `mode` `"test"` only from test runs and only to systems that list `test_mode`, and MUST NOT send `test_outcome` in live mode. |
| FCP-PROF-025 | [13-profiles](13-profiles.md) | A host MUST NOT let a test-mode event start or wake a live run, nor a live event a test run. |

### Level `worker_pull`

#### System MUST (2)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-PROF-029 | [13-profiles](13-profiles.md) | A worker MUST apply the idempotency rules of chapter 10 to the job's `idempotency_key`, and MUST complete each job with a declared success or negative outcome or fail it with a problem. |
| FCP-PROF-030 | [13-profiles](13-profiles.md) | Actions served through worker pull MUST NOT declare pending outcomes; a worker that needs more time MUST extend the lock before it lapses. |

#### Host MUST (4)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-PROF-026 | [13-profiles](13-profiles.md) | A host that implements `worker_pull` MUST give each pull-mode connection its own `jobs_url` and worker credential, and MUST queue each call as a job instead of sending it. |
| FCP-PROF-027 | [13-profiles](13-profiles.md) | A job MUST validate against `worker-pull.schema.json#/$defs/job` and carry the action, revision, input, context and Idempotency-Key the call would have carried. |
| FCP-PROF-028 | [13-profiles](13-profiles.md) | A host MUST give a locked job to only one worker until its `locked_until`, and MAY give it to another worker after the lock lapses. |
| FCP-PROF-031 | [13-profiles](13-profiles.md) | A host MUST check completions as section 5.7 specifies for results, and MUST take the `timeout` exit when the step's deadline passes before the job completes. |

### Level `http_signatures`

#### System MUST (2)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-PROF-034 | [13-profiles](13-profiles.md) | A system that sets `required` to `true` MUST answer `unauthorized` to a request whose signature is missing or does not verify, whose `Content-Digest` does not match the body, or whose `created` time differs from its clock by more than 5 minutes. |
| FCP-PROF-035 | [13-profiles](13-profiles.md) | A system MUST still authenticate the request's credentials when its signature verifies. |

#### Host MUST (2)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-PROF-032 | [13-profiles](13-profiles.md) | For a connection whose system declares `http_signatures`, a host that implements the profile MUST generate a key pair per connection with an algorithm the system lists, keep the private key in its vault, and register the public key at `key_registration_url` or show it to the user to register. |
| FCP-PROF-033 | [13-profiles](13-profiles.md) | When the system sets `required` to `true`, a host MUST sign every request to it under RFC 9421 with the label `fcp`, covering `@method`, `@target-uri`, `fcp-version`, `content-digest` when the request has a body (with a `Content-Digest` header as RFC 9530 defines), and `idempotency-key` when present, with the `created`, `keyid` and `alg` parameters. |

### Level `mcp_binding`

#### System MUST (0)

None.

#### Host MUST (15)

| ID | Chapter | Requirement |
|---|---|---|
| FCP-MCP-001 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST expose each action it offers as one MCP tool whose `name` is the action `id`, optionally preceded by a prefix and an underscore in servers that aggregate several connections. |
| FCP-MCP-002 | [14-mcp-binding](14-mcp-binding.md) | The tool's `outputSchema` MUST be an object schema requiring `outcome` and `output`, with a `oneOf` holding one branch per outcome in which `outcome` is a `const` of the outcome name and `output` is the outcome's output schema. |
| FCP-MCP-003 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST return every validated result as `structuredContent` holding `outcome`, `output` and, when present, `item`, together with a text content block holding the same JSON, and MUST set `isError` to `false` for success, negative and pending outcomes. |
| FCP-MCP-004 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST report problems, including host-side problem types, as a tool result with `isError` set to `true` and the problem's `type`, `title` and `detail` as text, and MUST NOT turn a problem into an outcome. |
| FCP-MCP-005 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST apply the checks of section 5.7 to every result before returning it to the MCP client. |
| FCP-MCP-006 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST put the action's `revision`, `effects`, `latency` and outcome classes in the tool's `_meta` under the `org.flowconnectprotocol/` prefix. |
| FCP-MCP-007 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST remove from the `inputSchema` every member marked `x-fcp-secret` or `x-fcp-static` and every member referenced by an outcome's `per_item_of` or `enabled_by`, and supply their values from its own configuration of the connection. |
| FCP-MCP-008 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST build `context` itself, with a `run_id` per MCP session, a `step_id` per tool, and a `visit` that counts that tool's calls within the session, and MUST NOT accept context values from the model. |
| FCP-MCP-009 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST derive a new Idempotency-Key for every MCP tool call and reuse it for the gateway's own retries of that call. |
| FCP-MCP-010 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST send conversational context fields only under the rules of [13.1](13-profiles.md#131-conversational), as configured for the connection, never because a model asked for them. |
| FCP-MCP-011 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST set the tool `annotations` as the table of section 14.4 specifies. |
| FCP-MCP-013 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST pass manifest text into tool titles and descriptions as data, and SHOULD warn its operators that MCP clients treat annotations and descriptions from servers as untrusted. |
| FCP-MCP-014 | [14-mcp-binding](14-mcp-binding.md) | For an action that returns a pending outcome, a gateway MUST return the pending result as the tool result, with `structuredContent` holding `outcome`, `output` and an `operation` object with `id` and `expires_at`, and MUST NOT expose `status_url` or the resume token. |
| FCP-MCP-015 | [14-mcp-binding](14-mcp-binding.md) | A gateway that offers actions with pending outcomes MUST also offer a read-only tool named `fcp_get_operation`, taking an `operation_id`, which returns the pending result while the operation is pending and the final result once it exists. |
| FCP-MCP-017 | [14-mcp-binding](14-mcp-binding.md) | A gateway MUST NOT expose an action whose pending outcome it cannot follow, and MUST receive resumes or poll on behalf of the client as an FCP host does. |

<!-- END GENERATED -->
