# Host requirement checklist (FCP 2026-12-22)

Generated from [`requirements.json`](https://raw.githubusercontent.com/Flow-Connect-Protocal/flow-connect-protocol/main/spec/2026-12-22/requirements.json): every `MUST` that binds a host (role `host` or `both`), level by level, in the specification's own words. `core` is what every host needs; add the sections for each level or profile you claim (FCP-CONF-002, FCP-CONF-004). A gateway that serves FCP actions as MCP tools is a host too, so `core` plus `mcp_binding` apply to it. `SHOULD` and `MAY` requirements are in the chapters.

Regenerate from a clone of the repository (change `core` and `host` as needed):

```sh
node -e 'const r=require("./spec/2026-12-22/requirements.json").requirements;for(const x of r)if(x.level==="core"&&x.keyword==="MUST"&&x.applies_to!=="system")console.log(x.id,x.text)'
```

Core IDs at a glance: FCP-DISC-001, 002, 003, 004, 005, 007, 008, 009, 013, 020, 021, 024, 026, 027, 028, 030, 031 · FCP-CALL-001, 002, 003, 004, 011, 012, 013, 014, 015, 018 · FCP-OUT-006, 007, 008, 011, 012, 013, 014, 015 · FCP-ERR-006, 008 · FCP-SEC-001, 002, 003, 004, 005, 008, 009, 010, 012, 013, 016, 025, 027, 028, 030, 031, 032 · FCP-REL-001, 002, 003, 004, 011, 012, 013, 015, 016, 017, 018, 020, 024 · FCP-VER-001, 003, 010, 011, 012, 013, 014, 015, 016, 020 · FCP-CONF-002, 004, 005, 006, 007.

## Level `core`: host MUST (82)


### Data model (chapter 2)

- [ ] **FCP-DISC-001** Every FCP document and message body MUST be JSON ([RFC 8259](https://www.rfc-editor.org/rfc/rfc8259)) encoded as UTF-8.
- [ ] **FCP-DISC-002** A host MUST choose text from a language map by the run's locale: the exact tag first, then the primary language subtag, then the manifest's default language.
- [ ] **FCP-DISC-003** A host MUST resolve FCP shared definitions from a local copy and MUST NOT dereference any `$ref` over the network.
- [ ] **FCP-DISC-004** A host MUST be able to render a form for any schema that uses only the input subset.
- [ ] **FCP-DISC-005** A host MUST validate instances with full JSON Schema 2020-12 semantics and MUST treat the formats `e164`, `date`, `date-time` and `uri` as assertions.
- [ ] **FCP-DISC-007** For an input member marked `x-fcp-secret: true`, a host MUST store the value in its secret vault, MUST NOT show, log or echo it after entry, and MUST NOT let authors compose it from flow variables.
- [ ] **FCP-DISC-008** For an input member marked `x-fcp-static: true`, a host MUST require a literal value at design time and MUST refuse a templated or runtime value.
- [ ] **FCP-DISC-009** A host MUST mask every value marked `x-fcp-sensitive` in logs, traces, run inspectors and audit records: `redact` hides the whole value and `last4` keeps only its last four characters.
- [ ] **FCP-DISC-013** A host MUST create a connection once per tenant and system account and reuse it for every step that uses that system, and MUST NOT store URLs or credentials in individual steps.
- [ ] **FCP-DISC-031** A host MUST NOT move a flow's steps or subscriptions from one connection to another unless both manifests carry the same `system.id` and the other manifest serves every action and trigger the flow uses at the revision the flow pins; when they do, it MAY move them.

### Discover (chapter 3)

- [ ] **FCP-DISC-020** A host MUST send `FCP-Version` when fetching a manifest or an action detail document.
- [ ] **FCP-DISC-021** A host MUST revalidate a cached manifest no later than when its `max-age` expires, sending `If-None-Match` when it holds an `ETag`.
- [ ] **FCP-DISC-024** A host MUST fetch the detail document of a summarised action before rendering it as a step, and MUST treat it as part of the manifest for caching, validation and pinning.
- [ ] **FCP-DISC-026** A host MUST validate every fetched manifest and detail document against its schema and the manifest checks of section 3.7, and MUST reject an invalid document as a whole.
- [ ] **FCP-DISC-027** When creating a connection, a host MUST call the `connection_test` action with the new credentials and show its result to the user before saving the connection.
- [ ] **FCP-DISC-028** When a manifest cannot be fetched or fails validation, a host MUST keep live flows running on the last good copy, MUST alert the connection owner, and, once `max-age` plus a grace period of at least 24 hours has passed, MUST block publishing flow versions that use the connection until a valid manifest is fetched.
- [ ] **FCP-DISC-030** A host that sends credentials when fetching a manifest MUST cache the result per connection, never across tenants.

### Call (chapter 4)

- [ ] **FCP-CALL-001** A host MUST invoke an action with `POST {base_url}/actions/{action_id}` and a body that validates against `call-request.schema.json`.
- [ ] **FCP-CALL-002** Every call MUST carry `FCP-Version`, `Content-Type: application/json`, `Idempotency-Key`, `traceparent`, and the credentials of the connection's auth method.
- [ ] **FCP-CALL-003** `revision` MUST be the revision of the action that the running flow version was published against.
- [ ] **FCP-CALL-004** `input` MUST contain only members declared in the action's input schema and MUST validate against that schema before the request is sent.
- [ ] **FCP-CALL-011** `context` MUST contain `run_id`, `step_id`, `visit`, `locale`, `timezone`, `deadline_ms` and `mode`.
- [ ] **FCP-CALL-012** `visit` MUST be 1 on a run's first entry into a step and MUST increase by one on every later entry into the same step in the same run.
- [ ] **FCP-CALL-013** `run_id` and `step_id` MUST be opaque identifiers that contain no personal data and no secrets.
- [ ] **FCP-CALL-014** `deadline_ms` MUST be the time left, when the request is sent, before the host stops waiting for this call.
- [ ] **FCP-CALL-015** A host MUST NOT include any context member other than the core members and the fields the action requests that the host's policy permits it to send; `contact.ref` counts as requested whenever the action requests any `contact` field, and `contact.phone_attestation` whenever `contact.phone` is sent.
- [ ] **FCP-CALL-018** A host MUST NOT offer an action for use in a flow when it cannot send a context field that the action marks `required`.

### Outcomes and errors (chapter 5)

- [ ] **FCP-OUT-006** A host MUST render every action as a step whose exits are its effective outcomes plus the reserved exits `error` and `timeout`.
- [ ] **FCP-OUT-007** A host MUST NOT allow a flow version to be published while the exit of a non-optional effective outcome is unwired.
- [ ] **FCP-OUT-008** A host MUST route an optional outcome whose exit is unwired to a flow-level handler for the outcome's class, and MUST document that behaviour.
- [ ] **FCP-OUT-011** A host MUST treat input members referenced by `per_item_of` or `enabled_by` as static, requiring literal values at design time.
- [ ] **FCP-OUT-012** A host MUST apply the checks of section 5.7, in order, to every result before following any exit.
- [ ] **FCP-OUT-013** A host MUST NOT guess an exit: a result that fails a check MUST take the `error` exit with `undeclared_outcome` or `invalid_response`, and MUST NOT be retried.
- [ ] **FCP-OUT-014** A host MUST map output members into flow variables only through JSON Pointers ([RFC 6901](https://www.rfc-editor.org/rfc/rfc6901)) into the validated output.
- [ ] **FCP-OUT-015** On the `error` exit a host MUST make the problem type's short name available to the flow, and on the `timeout` exit of an action that is not read-only it MUST indicate that the effect may have happened.
- [ ] **FCP-ERR-006** A host MUST handle a response that is neither a result (section 5.7) nor a recognised problem body (section 5.9) as the table of section 5.9 specifies.
- [ ] **FCP-ERR-008** A host MUST expose host-side problem types only on the `error` exit and MUST NOT send them to a system.

### Security (chapter 9)

- [ ] **FCP-SEC-001** Every FCP request and delivery MUST use HTTPS with TLS 1.2 or later and certificate validation, and plaintext HTTP MUST NOT be used.
- [ ] **FCP-SEC-002** A host MUST send every outbound FCP request (manifest, detail document, call, options, status, cancel, subscription, OAuth token) through egress controls that resolve every A and AAAA record of the destination and refuse the request if any resolved address, after canonicalising IPv4-mapped, IPv4-compatible and NAT64 forms, falls in a blocked range of section 9.3.
- [ ] **FCP-SEC-003** A host MUST connect only to an address it validated, without a second name lookup, and MUST NOT follow HTTP redirects.
- [ ] **FCP-SEC-004** In live mode a host MUST connect only to port 443, and MUST give systems a `resume.url` or subscription `url` only on port 443.
- [ ] **FCP-SEC-005** A host MUST refuse to create a connection whose manifest or `base_url` fails egress controls, and MUST report a call refused by egress controls as `destination_blocked` on the `error` exit.
- [ ] **FCP-SEC-008** For `api_key`, a host MUST send the key only in the declared header, preceded by `prefix` when one is declared.
- [ ] **FCP-SEC-009** For `oauth2_client_credentials`, a host MUST obtain access tokens from `token_url` with the client credentials grant and the declared scopes, MUST cache each token until shortly before it expires, and MUST use it only with the system whose manifest declared that `token_url`.
- [ ] **FCP-SEC-010** Auth type `none` MUST be used only for test-mode calls to a system that lists `test_mode`.
- [ ] **FCP-SEC-012** A host MUST keep credentials, signing secrets and access tokens per connection, MUST NOT share them across tenants, and MUST store them encrypted in a vault from which users cannot read them back after entry.
- [ ] **FCP-SEC-013** A host MUST NOT place credentials, signing secrets, `x-fcp-secret` values or resume tokens in flow definitions, URLs, logs, traces, idempotency keys or exported flows.
- [ ] **FCP-SEC-016** A host MUST send connection credentials only to the origin of `base_url`, to the manifest URL, and, for OAuth, to `token_url`, and MUST refuse a URL returned by a system whose origin differs from that of `base_url`.
- [ ] **FCP-SEC-025** A host MUST send only the action's declared inputs and the context the action requested and the host permits, and MUST NOT send whole sessions, conversations, contact records or undeclared variables.
- [ ] **FCP-SEC-027** A host MUST treat `effects`, latency classes and all manifest text as advisory claims, and its local policy MUST take precedence over them.
- [ ] **FCP-SEC-028** A host MUST require explicit confirmation by the flow author or an administrator before publishing a flow version that uses an action whose effects include `money`, `irreversible`, or an effect value the host does not recognise.
- [ ] **FCP-SEC-030** A host MUST display manifest text as plain text, never as markup, and MUST treat it as untrusted data rather than as instructions to any person or automated assistant.
- [ ] **FCP-SEC-031** A host MUST keep an append-only audit record of every call, resume and event, holding at least the time, tenant, connection, action or trigger and its revision, run and step, Idempotency-Key or event id, outcome or problem type, signature verification result, and trace id.
- [ ] **FCP-SEC-032** Audit records MUST NOT contain request or response bodies unless an administrator enables it, and then MUST apply `x-fcp-sensitive` masking.

### Reliability (chapter 10)

- [ ] **FCP-REL-001** Both roles MUST assume at-least-once delivery of calls, resumes and events, and receivers MUST deduplicate them by Idempotency-Key, `webhook-id`, or event `source` and `id`.
- [ ] **FCP-REL-002** A host MUST send an `Idempotency-Key` header on every call, as a structured-field string ([RFC 9651](https://www.rfc-editor.org/rfc/rfc9651)) holding 1 to 255 characters between its quotes, each a printable ASCII character other than `"` and `\`, so that the key needs no escaping.
- [ ] **FCP-REL-003** The key MUST be derived deterministically from the connection, `run_id`, `step_id` and `visit`, so that it is identical for every attempt of one visit and different for every other visit.
- [ ] **FCP-REL-004** The key MUST NOT contain or reveal secrets or personal data.
- [ ] **FCP-REL-011** A host MUST retry only transport failures and problems whose `retryable` is `true`, and MUST NOT retry a call that returned a declared outcome.
- [ ] **FCP-REL-012** Every retry of a call MUST carry the same `Idempotency-Key` and the same body, except for `context.deadline_ms`.
- [ ] **FCP-REL-013** A host MUST wait at least the `Retry-After` delay when a response gives one.
- [ ] **FCP-REL-015** A host MUST NOT start a retry that cannot complete before the step's deadline.
- [ ] **FCP-REL-016** A host MUST stop waiting for a call when its deadline passes and take the `timeout` exit.
- [ ] **FCP-REL-017** When transport failures of an action that is not read-only exhaust the retries, so that the effect may or may not have happened, a host MUST take the `error` exit with `effect_unknown`.
- [ ] **FCP-REL-018** A host MUST accept response bodies of at least 64 KiB (65,536 bytes), and MAY refuse larger ones with `response_too_large` on the `error` exit.
- [ ] **FCP-REL-020** A host MUST implement the failure behaviours of the table in section 10.6.
- [ ] **FCP-REL-024** A host MUST send a W3C `traceparent` header on every call, and SHOULD send `tracestate` when it has one.

### Versioning and extensions (chapter 11)

- [ ] **FCP-VER-001** A host MUST send `FCP-Version` on every request it makes to a system, set to the protocol version the connection uses.
- [ ] **FCP-VER-003** Resumes and event deliveries MUST carry the `FCP-Version` of the connection.
- [ ] **FCP-VER-010** A host MUST pin every published flow version to the revisions of the actions and triggers it uses, and MUST NOT move a published flow version to a new revision automatically.
- [ ] **FCP-VER-011** A host MUST warn the owners of flow versions that use a deprecated revision, and SHOULD show the `sunset` date and `replaced_by` target.
- [ ] **FCP-VER-012** When an author upgrades a step to a new revision, a host MUST show which input members and outcomes changed, and MUST require every new non-optional outcome to be wired before publishing.
- [ ] **FCP-VER-013** A receiver MUST ignore object members it does not recognise in manifests, messages and problem details; this does not apply to an instance checked against a schema its sender declared closed, such as an output whose outcome schema sets `additionalProperties` to `false`.
- [ ] **FCP-VER-014** A receiver MUST NOT fail on an unknown value of an open vocabulary (effects, capabilities, context fields, auth types), and a host MUST NOT offer an auth type it does not know.
- [ ] **FCP-VER-015** A host MUST NOT pass values from unrecognised members of a result into flow variables.
- [ ] **FCP-VER-016** Extension data MUST be placed only in `ext` objects, keyed by the extension's reverse-DNS id, and extension vocabulary values (effects, capabilities, context fields, auth types) MUST be reverse-DNS names.
- [ ] **FCP-VER-020** Implementers other than this project MUST NOT define extension ids under `org.flowconnectprotocol`.

### Conformance (chapter 12)

- [ ] **FCP-CONF-002** An implementation that claims a level or profile MUST meet every MUST requirement of the `core` level and of the claimed level or profile that applies to its role.
- [ ] **FCP-CONF-004** A host MUST publish which levels and profiles it implements.
- [ ] **FCP-CONF-005** A host MUST NOT offer for use an action that declares a pending outcome unless it implements `async`, nor a trigger unless it implements `triggers`.
- [ ] **FCP-CONF-006** A host that does not implement `options` MUST let authors enter values for fields marked `x-fcp-options` by hand, validated against the field's schema.
- [ ] **FCP-CONF-007** A host MUST NOT create a connection to a system whose manifest sets `http_signatures.required` to `true` unless the host implements the `http_signatures` profile.

## Level `async`: host MUST (17)


### Resume (chapter 6)

- [ ] **FCP-RES-005** A host MUST include `resume` in every call to an action that declares a pending outcome.
- [ ] **FCP-RES-006** A host MUST mint a new resume token for every wait, with at least 128 bits of entropy, bound to the tenant, connection, run, step and visit, valid for one final result only, expiring with the wait, and never accepted as a credential for anything else.
- [ ] **FCP-RES-007** `resume.url` MUST be an https endpoint of the host dedicated to the connection.
- [ ] **FCP-RES-014** A host MUST support polling `status_url` and, except for the polls at the wait's expiry (section 6.7) and after a cancel answered 410 (FCP-RES-036), MUST NOT poll before `poll_after_s`, or the latest `Retry-After`, has elapsed.
- [ ] **FCP-RES-033** When `GET {status_url}` answers 410 `gone` before the wait has reached its expiry, a host MUST end the wait on the `error` exit with the problem type `gone`.
- [ ] **FCP-RES-020** A host MUST accept resume POSTs at `resume.url` and answer them as the table of section 6.4 specifies.
- [ ] **FCP-RES-021** The first final result a host accepts for a wait, by poll or by push, MUST decide the exit; later results MUST NOT change the run.
- [ ] **FCP-RES-032** A host MUST check every final result it receives for a wait, by poll or by push, in this order: the envelope validates against its schema (`operation-status.schema.json#/$defs/final` for a poll, `resume-request.schema.json#/$defs/final` for a push), the outcome is in the pending outcome's `resolves_to`, and the output validates against that outcome's schema; when a check fails it MUST end the wait on the `error` exit with `undeclared_outcome` for the second check and `invalid_response` for the others, and MUST answer such a push with 400 `invalid_input`.
- [ ] **FCP-RES-023** A host MUST answer a valid heartbeat with 200 and the expiry it granted, which MUST NOT exceed the host's maximum wait.
- [ ] **FCP-RES-034** A host MUST answer a heartbeat whose signature or timestamp fails verification with 401 `unauthorized`, and one whose token is unknown, expired, cancelled or already used for a final result with 410 `gone`, checking the signature first and changing nothing in either case.
- [ ] **FCP-RES-036** When `DELETE {status_url}` answers 410, a host MUST poll `status_url` at once, without waiting for `Retry-After`; when the poll returns a final result and the run is still at the step, the host MUST check it as FCP-RES-032 requires and follow its outcome's exit instead of `timeout`, and when the run has already left the step it MUST record the result in its audit log without changing the run.
- [ ] **FCP-RES-027** A host MUST store waits and their timers durably, so that a restart neither loses a wait nor skips its expiry.
- [ ] **FCP-RES-028** A host MUST take the `timeout` exit when a wait reaches its expiry without a final result.
- [ ] **FCP-RES-030** A host MUST support holding a step on a pending result until a final outcome or the expiry, with the pending outcome's `resolves_to` outcomes as the step's exits.

### Security (chapter 9)

- [ ] **FCP-SEC-021** A host MUST verify signatures over the raw received bytes with a constant-time comparison, MUST accept a message when any `v1` signature verifies with any active secret of the connection, and MUST ignore signature versions it does not know.
- [ ] **FCP-SEC-022** A host MUST reject, with 401 and no change of state, a message whose `webhook-timestamp` differs from its clock by more than 5 minutes.
- [ ] **FCP-SEC-023** A host MUST hold at least two active signing secrets per connection so that rotation needs no downtime.

## Level `triggers`: host MUST (11)


### Triggers (chapter 7)

- [ ] **FCP-TRG-010** A host MUST subscribe to each trigger a published flow uses, with a `url` unique to the connection and the subscription, and MUST renew the subscription before its `expires_at`.
- [ ] **FCP-TRG-021** A host MUST verify each delivery's signature and timestamp ([9.7](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/blob/main/spec/2026-12-22/09-security.md#97-signing-system-to-host-messages)) before any other check of section 7.4 and before acting on it, and answer 401 when verification fails or the delivery URL belongs to no connection whose secrets it holds.
- [ ] **FCP-TRG-022** A host MUST deduplicate deliveries by the pair of event `source` and `id`, separately for each subscription (for polled events, for each connection and trigger), for at least 72 hours, answering a duplicate of an accepted delivery with 200 and the original acknowledgement and acting on nothing.
- [ ] **FCP-TRG-023** A host MUST validate `data` against the payload schema of the revision in `fcprevision`, answering 400 (`invalid_input`) and acting on nothing when it does not validate.
- [ ] **FCP-TRG-024** A host MUST answer 410 (`gone`) to a delivery that passed verification but is for a subscription it no longer uses.
- [ ] **FCP-TRG-025** A host MUST answer every accepted delivery with 200 and a body that validates against `event-ack.schema.json`, whose `result` is `woke` if it woke a waiting run, otherwise `started` if it started a run, otherwise `ignored`.
- [ ] **FCP-TRG-027** A host MUST wake a waiting run only when the event's `type` equals the wait's trigger type and the value at the wait's correlation pointer in `data` equals the stored value (JSON equality).
- [ ] **FCP-TRG-028** A host MUST either refuse to publish a flow that could hold two waits on the same trigger type, pointer and value at once, or wake only the earliest such wait and document that rule.
- [ ] **FCP-TRG-029** A host MUST NOT assume that events arrive in the order they happened.
- [ ] **FCP-TRG-034** A host that polls for events MUST apply the checks of section 7.4 to them, except signature verification and the subscription check.

### Security (chapter 9)

- [ ] **FCP-SEC-035** A host that receives events MUST meet FCP-SEC-021, FCP-SEC-022 and FCP-SEC-023 for event deliveries, and SHOULD meet FCP-SEC-024.

## Level `options`: host MUST (3)


### Options (chapter 8)

- [ ] **FCP-OPT-008** A host MUST send in `input` only the members named in the field's `depends_on`, and never a member marked `x-fcp-secret`.
- [ ] **FCP-OPT-009** A host MUST fetch options again when a value named in `depends_on` changes, and SHOULD clear a selection that is no longer offered.
- [ ] **FCP-OPT-011** A host MUST NOT reject a templated runtime value only because the options did not list it, unless the field is `x-fcp-static`.

## Level `conversational`: host MUST (8)


### Profiles (chapter 13)

- [ ] **FCP-PROF-002** A host that implements `conversational` MUST be able to send `channel`, `contact.ref`, `contact.phone` and `contact.name` when an action requests them and the tenant's policy permits it.
- [ ] **FCP-PROF-003** `contact.ref` MUST be stable for one person on one connection, MUST differ for the same person on different connections, and MUST NOT be derivable from the person's phone number or other personal data without a secret the host keeps.
- [ ] **FCP-PROF-004** Whenever a host sends `contact`, it MUST include `contact.ref`, and it MUST include `contact.phone` or `contact.name` only when the action requested that field.
- [ ] **FCP-PROF-005** A host MUST let tenants refuse to send `contact.phone` and `contact.name` to a connection, and MUST show each requested field's `purpose` when a tenant decides.
- [ ] **FCP-PROF-007** `channel` MUST be the channel the person is using when the call is made.
- [ ] **FCP-PROF-040** Whenever a host sends `contact.phone`, it MUST send `contact.phone_attestation` with it, MUST send `"channel"` or `"host"` only when that value's definition in section 13.1 holds and `"none"` in every other case, and in particular MUST NOT send `"channel"` for a voice caller ID that the network did not attest, nor for a number the person typed or that came from any other source.
- [ ] **FCP-PROF-010** A host MUST be able to present a `choices` array on every channel it supports, and MUST make the `id` of the option the person picks available to the flow.
- [ ] **FCP-PROF-012** Before a run started by an event contacts the person named by those pointers, a host MUST apply the tenant's consent, opt-out and messaging rules for that person and channel.

## Level `realtime`: host MUST (3)


### Reliability (chapter 10)

- [ ] **FCP-REL-028** On a real-time channel, a host MUST make at most 3 attempts of a call in total, the first included, all within the step's deadline.

### Profiles (chapter 13)

- [ ] **FCP-PROF-015** On a real-time channel, a host MUST NOT offer an action whose latency class is `slow` or `deferred` unless the action declares a pending outcome.
- [ ] **FCP-PROF-016** On a real-time channel, a host MUST set `deadline_ms` to at most 5000 for the whole step, retries included.

## Level `test_mode`: host MUST (2)


### Profiles (chapter 13)

- [ ] **FCP-PROF-023** A host MUST send `mode` `"test"` only from test runs and only to systems that list `test_mode`, and MUST NOT send `test_outcome` in live mode.
- [ ] **FCP-PROF-025** A host MUST NOT let a test-mode event start or wake a live run, nor a live event a test run.

## Level `mcp_binding`: host MUST (15)


### MCP binding (chapter 14)

- [ ] **FCP-MCP-001** A gateway MUST expose each action it offers as one MCP tool whose `name` is the action `id`, optionally preceded by a prefix and an underscore in servers that aggregate several connections.
- [ ] **FCP-MCP-002** The tool's `outputSchema` MUST be an object schema requiring `outcome` and `output`, with a `oneOf` holding one branch per outcome in which `outcome` is a `const` of the outcome name and `output` is the outcome's output schema.
- [ ] **FCP-MCP-003** A gateway MUST return every validated result as `structuredContent` holding `outcome`, `output` and, when present, `item`, together with a text content block holding the same JSON, and MUST set `isError` to `false` for success, negative and pending outcomes.
- [ ] **FCP-MCP-004** A gateway MUST report problems, including host-side problem types, as a tool result with `isError` set to `true` and the problem's `type`, `title` and `detail` as text, and MUST NOT turn a problem into an outcome.
- [ ] **FCP-MCP-005** A gateway MUST apply the checks of section 5.7 to every result before returning it to the MCP client.
- [ ] **FCP-MCP-006** A gateway MUST put the action's `revision`, `effects`, `latency` and outcome classes in the tool's `_meta` under the `org.flowconnectprotocol/` prefix.
- [ ] **FCP-MCP-007** A gateway MUST remove from the `inputSchema` every member marked `x-fcp-secret` or `x-fcp-static` and every member referenced by an outcome's `per_item_of` or `enabled_by`, and supply their values from its own configuration of the connection.
- [ ] **FCP-MCP-008** A gateway MUST build `context` itself, with a `run_id` per MCP session, a `step_id` per tool, and a `visit` that counts that tool's calls within the session, and MUST NOT accept context values from the model.
- [ ] **FCP-MCP-009** A gateway MUST derive a new Idempotency-Key for every MCP tool call and reuse it for the gateway's own retries of that call.
- [ ] **FCP-MCP-010** A gateway MUST send conversational context fields only under the rules of [13.1](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/blob/main/spec/2026-12-22/13-profiles.md#131-conversational), as configured for the connection, never because a model asked for them.
- [ ] **FCP-MCP-011** A gateway MUST set the tool `annotations` as the table of section 14.4 specifies.
- [ ] **FCP-MCP-013** A gateway MUST pass manifest text into tool titles and descriptions as data, and SHOULD warn its operators that MCP clients treat annotations and descriptions from servers as untrusted.
- [ ] **FCP-MCP-014** For an action that returns a pending outcome, a gateway MUST return the pending result as the tool result, with `structuredContent` holding `outcome`, `output` and an `operation` object with `id` and `expires_at`, and MUST NOT expose `status_url` or the resume token.
- [ ] **FCP-MCP-015** A gateway that offers actions with pending outcomes MUST also offer a read-only tool named `fcp_get_operation`, taking an `operation_id`, which returns the pending result while the operation is pending and the final result once it exists.
- [ ] **FCP-MCP-017** A gateway MUST NOT expose an action whose pending outcome it cannot follow, and MUST receive resumes or poll on behalf of the client as an FCP host does.

## Level `worker_pull`: host MUST (4)


### Profiles (chapter 13)

- [ ] **FCP-PROF-026** A host that implements `worker_pull` MUST give each pull-mode connection its own `jobs_url` and worker credential, and MUST queue each call as a job instead of sending it.
- [ ] **FCP-PROF-027** A job MUST validate against `worker-pull.schema.json#/$defs/job` and carry the action, revision, input, context and Idempotency-Key the call would have carried.
- [ ] **FCP-PROF-028** A host MUST give a locked job to only one worker until its `locked_until`, and MAY give it to another worker after the lock lapses.
- [ ] **FCP-PROF-031** A host MUST check completions as section 5.7 specifies for results, and MUST take the `timeout` exit when the step's deadline passes before the job completes.

## Level `http_signatures`: host MUST (2)


### Profiles (chapter 13)

- [ ] **FCP-PROF-032** For a connection whose system declares `http_signatures`, a host that implements the profile MUST generate a key pair per connection with an algorithm the system lists, keep the private key in its vault, and register the public key at `key_registration_url` or show it to the user to register.
- [ ] **FCP-PROF-033** When the system sets `required` to `true`, a host MUST sign every request to it under RFC 9421 with the label `fcp`, covering `@method`, `@target-uri`, `fcp-version`, `content-digest` when the request has a body (with a `Content-Digest` header as RFC 9530 defines), and `idempotency-key` when present, with the `created`, `keyid` and `alg` parameters.

