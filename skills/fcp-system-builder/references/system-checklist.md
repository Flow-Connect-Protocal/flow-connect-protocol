# System requirement checklist (FCP 2026-12-22)

Generated from [`requirements.json`](https://raw.githubusercontent.com/Flow-Connect-Protocal/flow-connect-protocol/main/spec/2026-12-22/requirements.json): every `MUST` that binds a system (role `system` or `both`), level by level, in the specification's own words. `core` is what every system needs; add the sections for each level or profile you list in `capabilities` (FCP-CONF-002). `SHOULD` and `MAY` requirements are in the chapters.

Regenerate from a clone of the repository (change `core` and `system` as needed):

```sh
node -e 'const r=require("./spec/2026-12-22/requirements.json").requirements;for(const x of r)if(x.level==="core"&&x.keyword==="MUST"&&x.applies_to!=="host")console.log(x.id,x.text)'
```

Core IDs at a glance: FCP-DISC-001, 011, 012, 014, 016, 017, 019, 022, 023, 029 · FCP-CALL-005, 006, 007, 008, 016, 017 · FCP-OUT-001, 002, 003, 009, 010 · FCP-ERR-001, 002, 003, 005 · FCP-SEC-001, 010, 011, 014, 015, 029 · FCP-REL-001, 005, 006, 007, 008, 009, 027 · FCP-VER-002, 003, 005, 006, 008, 009, 013, 014, 016, 017, 018, 020 · FCP-CONF-001, 002 · FCP-PROF-038.

## Level `core`: system MUST (53)


### Data model (chapter 2)

- [ ] **FCP-DISC-001** Every FCP document and message body MUST be JSON ([RFC 8259](https://www.rfc-editor.org/rfc/rfc8259)) encoded as UTF-8.
- [ ] **FCP-DISC-011** In input, output and payload schemas, amounts of money MUST use the shared `money` object (never a floating-point number), phone numbers MUST be E.164 strings with `"format": "e164"`, instants MUST be RFC 3339 date-times with an offset, calendar dates RFC 3339 full-dates, and time zones IANA names.
- [ ] **FCP-DISC-012** Every action MUST declare the latency class within which its final outcome is known at the 99th percentile, measured from receiving the call; for an action that answers with a pending outcome, this is the time until the operation's final outcome, not the time to the HTTP 202 answer.

### Discover (chapter 3)

- [ ] **FCP-DISC-014** A system MUST serve its manifest over HTTPS at a stable URL.
- [ ] **FCP-DISC-016** A manifest MUST validate against `manifest.schema.json` and pass every manifest check of section 3.7.
- [ ] **FCP-DISC-017** The manifest response MUST carry `Content-Type: application/json`, an `ETag` and a `Cache-Control` header with `max-age`.
- [ ] **FCP-DISC-019** Arrays in the manifest MUST keep the same order across fetches while their content is unchanged.
- [ ] **FCP-DISC-022** A manifest MUST NOT exceed 1 MiB (1,048,576 bytes); a system whose full declarations would exceed it MUST list actions as summaries with `href`.
- [ ] **FCP-DISC-023** A detail document served at `href` MUST validate against `action.schema.json`, pass the manifest checks that apply to an action, carry the same `id` and `revision` as its summary, and be served, like the manifest, with `Content-Type: application/json`, an `ETag` and a `Cache-Control` header with `max-age`.
- [ ] **FCP-DISC-029** When the manifest varies by credentials or by `Accept-Language`, the response MUST include a `Vary` header naming those request headers, and when it varies by credentials it MUST be marked `Cache-Control: private`.

### Call (chapter 4)

- [ ] **FCP-CALL-005** A system MUST accept calls at `POST {base_url}/actions/{action_id}` for every action revision its manifest lists.
- [ ] **FCP-CALL-006** A system MUST validate `input` against the requested revision's input schema and answer `invalid_input` when it does not validate.
- [ ] **FCP-CALL-007** A system MUST answer `unknown_action` for an action id it does not serve and `unknown_revision` for a revision of a known action that it does not serve.
- [ ] **FCP-CALL-008** A system MUST answer every call with exactly one of: HTTP 200 and a result carrying a success or negative outcome; HTTP 202 and a pending result; or an HTTP 4xx or 5xx status and a problem; results MUST be sent as `application/json` and problems as `application/problem+json`.
- [ ] **FCP-CALL-016** An action that needs context beyond the core members MUST request each field in its `context` list with a `purpose`, and MUST mark it `required` only if the action cannot run without it.
- [ ] **FCP-CALL-017** A system MUST NOT fail a call because a requested field that is not marked `required` is absent.

### Outcomes and errors (chapter 5)

- [ ] **FCP-OUT-001** A system MUST express every result a flow author could want to branch on as a declared outcome, and MUST NOT signal a declared result with an HTTP error status.
- [ ] **FCP-OUT-002** The `outcome` of a result MUST name an outcome that the requested revision declares and that is enabled for the request's input.
- [ ] **FCP-OUT-003** The `output` of a result MUST validate against the output schema of its outcome.
- [ ] **FCP-OUT-009** A result whose outcome declares `per_item_of` MUST include `item`, set to the key of one item of that array in the request: the string itself, or the object's `id`.
- [ ] **FCP-OUT-010** A system MUST NOT return an outcome declared with `enabled_by` unless the member it points to is `true` in the request, or absent with a schema `default` of `true`.
- [ ] **FCP-ERR-001** A system MUST report each technical problem as `application/problem+json` with a body that validates against `problem.schema.json`, whose `type` is one of the system problem types of Appendix A, and with the HTTP status Appendix A fixes for that type.
- [ ] **FCP-ERR-002** A system MUST send `Retry-After` with `rate_limited` and `unavailable`.
- [ ] **FCP-ERR-003** `unsupported_version` MUST list `supported_versions`, `unknown_revision` MUST list in `supported_revisions` every revision of the action that the system serves, and `partial_failure` MUST list in `not_undone` every effect that happened and was not undone.
- [ ] **FCP-ERR-005** A system MUST report an unexpected internal failure as `unavailable` only when a retry with the same Idempotency-Key is safe because no effect of the request remains, and MUST report it as `partial_failure` when an effect may have been partly applied.

### Security (chapter 9)

- [ ] **FCP-SEC-001** Every FCP request and delivery MUST use HTTPS with TLS 1.2 or later and certificate validation, and plaintext HTTP MUST NOT be used.
- [ ] **FCP-SEC-010** Auth type `none` MUST be used only for test-mode calls to a system that lists `test_mode`.
- [ ] **FCP-SEC-011** A system MUST accept only credentials it issued (for OAuth, only access tokens issued for itself as the audience), and MUST scope each credential to one account.
- [ ] **FCP-SEC-014** A system MUST let an account owner rotate credentials and signing secrets without downtime.
- [ ] **FCP-SEC-015** Every URL a system gives a host for a connection (`status_url`, subscription `Location`, action `href`) MUST have the same origin as `base_url`.
- [ ] **FCP-SEC-029** A system MUST declare effects truthfully, and an action declared `["reads"]` MUST NOT change any state that another call could observe.

### Reliability (chapter 10)

- [ ] **FCP-REL-001** Both roles MUST assume at-least-once delivery of calls, resumes and events, and receivers MUST deduplicate them by Idempotency-Key, `webhook-id`, or event `source` and `id`.
- [ ] **FCP-REL-005** For every action that is not read-only, a system MUST store the first final response (status and body, as defined in section 10.2) to each key, with a fingerprint of the request, for at least 24 hours, scoped to the account of the credential.
- [ ] **FCP-REL-006** The fingerprint MUST cover the action id, `revision` and `input`, and MUST NOT cover `context` or `resume`, which may differ between attempts.
- [ ] **FCP-REL-007** A request with a stored key and the same fingerprint MUST receive the stored response, and the effect MUST NOT happen again.
- [ ] **FCP-REL-008** A request whose key belongs to a request still being processed MUST receive `in_flight` (409), and a request whose key was stored with a different fingerprint MUST receive `idempotency_mismatch` (422).
- [ ] **FCP-REL-009** A system MUST answer `invalid_input` (400) to a call of an action that is not read-only when the call has no `Idempotency-Key`, or when its `Idempotency-Key` breaks the format of FCP-REL-002.
- [ ] **FCP-REL-027** A system MUST NOT store against a key a problem whose `retryable` is `true` or a problem of step 1 of section 4.2, so that a later request with that key and the same fingerprint is processed as if the key had not been seen.

### Versioning and extensions (chapter 11)

- [ ] **FCP-VER-002** A system MUST answer `unsupported_version` (400), listing every version it supports in `supported_versions`, when a request's `FCP-Version` is missing or not supported.
- [ ] **FCP-VER-003** Resumes and event deliveries MUST carry the `FCP-Version` of the connection.
- [ ] **FCP-VER-005** A system MUST publish a new revision for any breaking change listed in section 11.2, and MUST NOT make such a change to an existing revision.
- [ ] **FCP-VER-006** Revision numbers MUST increase, and a revision number MUST NOT be reused for a different declaration.
- [ ] **FCP-VER-008** A system MUST set the `sunset` date of a deprecated revision at least 12 months after the day it first published the revision as deprecated, MUST NOT move an announced sunset date earlier, and MUST keep serving the revision through its sunset date.
- [ ] **FCP-VER-009** After the sunset date a system MUST answer calls to the retired revision with `unknown_revision`, listing in `supported_revisions` the revisions of the action it still serves.
- [ ] **FCP-VER-013** A receiver MUST ignore object members it does not recognise in manifests, messages and problem details; this does not apply to an instance checked against a schema its sender declared closed, such as an output whose outcome schema sets `additionalProperties` to `false`.
- [ ] **FCP-VER-014** A receiver MUST NOT fail on an unknown value of an open vocabulary (effects, capabilities, context fields, auth types), and a host MUST NOT offer an auth type it does not know.
- [ ] **FCP-VER-016** Extension data MUST be placed only in `ext` objects, keyed by the extension's reverse-DNS id, and extension vocabulary values (effects, capabilities, context fields, auth types) MUST be reverse-DNS names.
- [ ] **FCP-VER-017** A system that uses an extension MUST declare it in the manifest's `extensions` with its id, version and stage.
- [ ] **FCP-VER-018** An extension MUST NOT change the meaning of a core member, and a system MUST answer correctly when a host ignores all extension data.
- [ ] **FCP-VER-020** Implementers other than this project MUST NOT define extension ids under `org.flowconnectprotocol`.

### Conformance (chapter 12)

- [ ] **FCP-CONF-001** A system MUST list in `capabilities` every level and profile it implements, always including `core`, and MUST NOT list one it does not implement.
- [ ] **FCP-CONF-002** An implementation that claims a level or profile MUST meet every MUST requirement of the `core` level and of the claimed level or profile that applies to its role.

### Profiles (chapter 13)

- [ ] **FCP-PROF-038** A system whose manifest does not list `test_mode` MUST answer `invalid_input` to a call or subscription request whose `mode` is `"test"`, and MUST NOT perform it as a live request.

## Level `async`: system MUST (20)


### Outcomes and errors (chapter 5)

- [ ] **FCP-OUT-004** A pending outcome MUST declare `resolves_to`, a non-empty list of success or negative outcomes of the same action, and no other outcome may declare `resolves_to`; a system MUST NOT add `resolves_to` to a success or negative outcome.
- [ ] **FCP-OUT-005** An action whose latency class is `deferred`, meaning its final outcome can take hours or days ([2.10](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/blob/main/spec/2026-12-22/02-data-model.md#210-latency-classes)), MUST declare a pending outcome.

### Resume (chapter 6)

- [ ] **FCP-RES-001** A system that declares any pending outcome MUST list `async` in its `capabilities`.
- [ ] **FCP-RES-002** A pending result MUST include `operation` with `id`, `status_url`, `poll_after_s` and `expires_at`.
- [ ] **FCP-RES-003** When a system cannot reach a final outcome within `context.deadline_ms` for an action that declares a pending outcome, it MUST return the pending result before the deadline.
- [ ] **FCP-RES-004** `status_url` MUST be an https URL with the same origin as `base_url`.
- [ ] **FCP-RES-008** A system MUST return `resume.token` exactly as received and MUST NOT use it for any other purpose.
- [ ] **FCP-RES-009** While an operation is pending, `GET {status_url}` MUST answer 202 with `Retry-After` and the pending result.
- [ ] **FCP-RES-010** Once an operation has a final outcome, `GET {status_url}` MUST answer 200 with the final envelope, whose `outcome` is one of the pending outcome's `resolves_to` and whose `output` validates against that outcome's schema.
- [ ] **FCP-RES-011** Once an operation has a final outcome, every later poll answer and push for it MUST carry the same outcome and output.
- [ ] **FCP-RES-013** For an operation that is unknown, cancelled, or expired without a final outcome, `GET {status_url}` MUST answer 410 with the problem `gone`.
- [ ] **FCP-RES-016** A resume POST MUST carry `FCP-Version`, `Content-Type: application/json`, a Standard Webhooks signature, and a body that validates against `resume-request.schema.json#/$defs/final`.
- [ ] **FCP-RES-017** A system MUST NOT send a resume after `resume.expires_at`, as extended by heartbeats the host granted.
- [ ] **FCP-RES-018** Retries of one resume delivery MUST reuse its `webhook-id`, and a system MUST stop retrying on any 2xx, 400, 401, 403, 404 or 410 reply, and no later than 72 hours after the first attempt.
- [ ] **FCP-RES-026** A system that does not support cancellation MUST answer `DELETE {status_url}` for a pending operation with 405, and after a cancellation it accepted MUST NOT deliver a resume for that operation.
- [ ] **FCP-RES-035** After an operation has reached a final result, a system MUST answer `DELETE {status_url}` with 410 and the problem `gone`, MUST NOT undo or change that result, and MUST keep answering `GET {status_url}` with the same final envelope at least until the operation's `expires_at`.

### Security (chapter 9)

- [ ] **FCP-SEC-006** A system MUST apply the egress controls of section 9.3, including port 443 only in live mode, before sending anything to a host-supplied `resume.url`.
- [ ] **FCP-SEC-017** A system MUST sign every resume and heartbeat with Standard Webhooks v1: `webhook-id`, `webhook-timestamp` in Unix seconds, and `webhook-signature` holding `v1,` plus the base64 HMAC-SHA256 of `{webhook-id}.{webhook-timestamp}.{raw body}` keyed with the connection's signing secret.
- [ ] **FCP-SEC-019** A signing secret MUST consist of at least 24 random bytes, written `whsec_` followed by their base64 encoding, and MUST be issued per connection and shown to the account owner only once.
- [ ] **FCP-SEC-020** While a signing secret is being rotated, a system MUST sign each message with both the old and the new secret, as space-separated signatures, for an overlap of at most 7 days.

## Level `triggers`: system MUST (18)


### Triggers (chapter 7)

- [ ] **FCP-TRG-001** A system that declares triggers MUST list `triggers` in its `capabilities`, and every trigger MUST list `webhook` in `delivery`.
- [ ] **FCP-TRG-002** `subject` and every entry of `correlation` MUST be JSON Pointers to scalar members of the payload schema.
- [ ] **FCP-TRG-003** Every trigger example MUST validate against its payload schema.
- [ ] **FCP-TRG-004** A system MUST accept `POST {base_url}/subscriptions` with a body that validates against `subscription.schema.json#/$defs/request`, and answer 201 with a `Location` header on the origin of `base_url` and a body that validates against `subscription.schema.json#/$defs/response`.
- [ ] **FCP-TRG-005** A system MUST validate a subscription's `filter` against the trigger's filter schema and check its `url` with the egress controls of [9.3](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/blob/main/spec/2026-12-22/09-security.md#93-egress-controls), answering `invalid_input` when either check fails.
- [ ] **FCP-TRG-006** A system MUST support `POST {Location}/renew`, answering 200 with the subscription and its new `expires_at`, and `DELETE {Location}`, answering 204.
- [ ] **FCP-TRG-009** A system MUST NOT deliver events for a subscription after it expired or was deleted, and MUST answer `gone` to renew requests for such a subscription.
- [ ] **FCP-TRG-012** A system MUST deliver each event with `POST` to the subscription `url`, as `Content-Type: application/cloudevents+json`, with `FCP-Version`, a Standard Webhooks signature, and a body that validates against `event.schema.json#/$defs/webhook`.
- [ ] **FCP-TRG-013** In each event, `type` MUST be the trigger type, `fcprevision` the subscribed revision, `fcpsubscription` the subscription id, `data` MUST validate against that revision's payload schema, and `subject` MUST be the string form of the payload member named by the trigger's `subject` pointer.
- [ ] **FCP-TRG-014** An event `id` MUST be unique per `source` and stable across delivery retries, and the `webhook-id` header MUST equal it.
- [ ] **FCP-TRG-015** An event's `source` MUST be the system's `base_url`, exactly as the manifest gives it.
- [ ] **FCP-TRG-019** A system MUST NOT retry a delivery more than 72 hours after its first attempt, or after a 400, 401, 403, 404 or 410 reply.
- [ ] **FCP-TRG-020** On a 410 reply a system MUST delete the subscription.
- [ ] **FCP-TRG-031** For a trigger that lists `poll`, a system MUST serve `GET {base_url}/events?trigger={type}&cursor={cursor}&limit={n}` with a body that validates against `event-page.schema.json`.
- [ ] **FCP-TRG-032** The poll endpoint MUST return `next_cursor` even when no events are available, and MUST return the same events for the same cursor while it retains them.

### Security (chapter 9)

- [ ] **FCP-SEC-007** A system MUST apply the egress controls of section 9.3, including port 443 only in live mode, before sending anything to a host-supplied subscription `url`.
- [ ] **FCP-SEC-018** A system MUST sign every event delivery as FCP-SEC-017 specifies for resumes.
- [ ] **FCP-SEC-034** A system that delivers events MUST meet FCP-SEC-019 and FCP-SEC-020 for the signing secrets it signs them with.

## Level `options`: system MUST (6)


### Options (chapter 8)

- [ ] **FCP-OPT-001** A system that marks any field with `x-fcp-options` MUST list `options` in its `capabilities` and serve `POST {base_url}/options`.
- [ ] **FCP-OPT-002** `depends_on` MUST list every input member the options depend on, and every entry MUST resolve to a member of the same input schema.
- [ ] **FCP-OPT-003** The options endpoint MUST accept bodies that validate against `options.schema.json#/$defs/request` and answer 200 with a body that validates against `options.schema.json#/$defs/response`.
- [ ] **FCP-OPT-004** Every returned `value` MUST validate against the field's schema, or against its items schema when the field is an array.
- [ ] **FCP-OPT-005** The options endpoint MUST NOT have side effects.
- [ ] **FCP-OPT-006** A system MUST answer `invalid_input` when `field` does not name a member marked `x-fcp-options` in the given revision.

## Level `conversational`: system MUST (4)


### Profiles (chapter 13)

- [ ] **FCP-PROF-001** A system whose actions request any conversational context field MUST list `conversational` in its `capabilities`.
- [ ] **FCP-PROF-041** A system MUST NOT treat `contact.phone` as proof that the person controls the number unless `contact.phone_attestation` is `"channel"` or `"host"` and the system has chosen to trust that connection to make that claim, and MUST treat `"none"`, a missing attestation or a value it does not recognise as unverified.
- [ ] **FCP-PROF-008** An output member intended to be offered to a person as a list of options MUST use the shared `choices` definition: an array of objects with a string `id`, a `title` and an optional `description`.
- [ ] **FCP-PROF-011** The pointers in a trigger's `profiles.conversational.contact` MUST resolve in the payload schema to an E.164 string for `phone` and to strings for `name` and `ref`.

## Level `realtime`: system MUST (2)


### Profiles (chapter 13)

- [ ] **FCP-PROF-013** A system that claims `realtime` MUST answer calls to its `instant` actions within 1 second and to its `interactive` actions within 3 seconds at the 99th percentile, measured from receiving the request to sending the last byte of the response.
- [ ] **FCP-PROF-014** For an action that declares a pending outcome, a system that claims `realtime` MUST return the pending result within 3 seconds whenever it cannot return a final outcome within that time.

## Level `test_mode`: system MUST (8)


### Profiles (chapter 13)

- [ ] **FCP-PROF-018** A system that claims `test_mode` MUST accept `context.mode` `"test"` on every action, and a test-mode call MUST NOT cause any real-world effect: no money moved, no person contacted, no change visible to live calls.
- [ ] **FCP-PROF-019** In test mode a system MUST validate input and answer outcomes, outputs and problems exactly as the live rules of this specification require.
- [ ] **FCP-PROF-020** When `context.test_outcome` names an outcome that is enabled for the input, a system MUST answer with that outcome, or, when the outcome is in the `resolves_to` of a pending outcome, as FCP-PROF-036 specifies; when it names anything else, the system MUST answer `invalid_input`.
- [ ] **FCP-PROF-021** A system MUST keep stored idempotency responses for test mode separate from those for live mode.
- [ ] **FCP-PROF-024** Events of a subscription created with `mode` `"test"` MUST carry `fcpmode` `"test"`, and a system MUST NOT send test events to a live subscription.
- [ ] **FCP-PROF-036** When `context.test_outcome` names an outcome that is enabled for the input and listed in the `resolves_to` of a pending outcome, a system MUST answer with that pending outcome and an operation whose `poll_after_s` is at most 10, and MUST give the operation the named final outcome within those seconds, so that the first poll after `poll_after_s`, and any resume push, carries it.
- [ ] **FCP-PROF-037** A system that serves test mode and live mode from different `base_url`s MUST use the same `system.id` in both manifests and MUST keep their action ids, revisions, outcomes and triggers identical, so that only `capabilities` and `auth` differ between the two manifests, besides `base_url` and the URLs on its origin.
- [ ] **FCP-PROF-039** At a `base_url` that serves only test mode, such as a sandbox whose credentials are valid only for test mode (FCP-PROF-022), a system MUST answer `forbidden` to every call and subscription request whose `mode` is absent or `"live"`, and MUST NOT treat an absent `mode` as `"test"`.

## Level `worker_pull`: system MUST (2)


### Profiles (chapter 13)

- [ ] **FCP-PROF-029** A worker MUST apply the idempotency rules of chapter 10 to the job's `idempotency_key`, and MUST complete each job with a declared success or negative outcome or fail it with a problem.
- [ ] **FCP-PROF-030** Actions served through worker pull MUST NOT declare pending outcomes; a worker that needs more time MUST extend the lock before it lapses.

## Level `http_signatures`: system MUST (2)


### Profiles (chapter 13)

- [ ] **FCP-PROF-034** A system that sets `required` to `true` MUST answer `unauthorized` to a request whose signature is missing or does not verify, whose `Content-Digest` does not match the body, or whose `created` time differs from its clock by more than 5 minutes.
- [ ] **FCP-PROF-035** A system MUST still authenticate the request's credentials when its signature verifies.

