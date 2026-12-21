---
name: fcp-host-builder
description: Adds Flow Connect Protocol (FCP) support to a flow builder or workflow engine (WhatsApp, SMS, USSD, IVR, chatbot or automation builders) - connections with vaulted credentials, manifest discovery with ETag caching, one generic FCP step whose exits are the declared outcomes plus the reserved error and timeout exits, input forms from the input-schema subset, output mapping by JSON Pointer, idempotency keys, deadlines and retries, pending waits with polling and a signed resume endpoint, a trigger inbox for signed CloudEvents with correlation, SSRF-safe egress, an audit log and an optional MCP gateway. Use when asked to "add FCP to our flow builder", "build an FCP step" or external-action node, "consume FCP manifests", "receive FCP resumes or events", "wake a waiting run by correlation", "expose FCP actions as MCP tools", or to implement or test the host side of FCP.
---

# FCP host builder

You are adding FCP to a **host**: a flow builder together with the runner that executes its flows. Implement it once and every conformant system works in every flow. FCP standardises only the seam between a step and a system; the canvas, flow format, templating, channel rendering and wording stay the builder's own (§1.6). Work in the project's language and framework; no FCP SDK exists yet (SDKs are coming).

The specification is the authority. Rules below cite requirement IDs (`FCP-XXX-nnn`) and sections (§) of FCP `2026-12-22` (Preview); when in doubt, read the spec and follow it.

- Spec: https://github.com/Flow-Connect-Protocal/flow-connect-protocol/blob/main/spec/2026-12-22/index.md
- Requirements: https://raw.githubusercontent.com/Flow-Connect-Protocal/flow-connect-protocol/main/spec/2026-12-22/requirements.json
- Schemas (use local copies; never fetch `$ref`s at run time, FCP-DISC-003): https://github.com/Flow-Connect-Protocal/flow-connect-protocol/tree/main/schema/2026-12-22
- Example manifests and 44 example exchanges for tests: https://github.com/Flow-Connect-Protocal/flow-connect-protocol/tree/main/examples

## Components and build order

| # | Component | Does | Spec |
|---|---|---|---|
| 1 | Egress client | Every outbound request: SSRF rules, TLS, no redirects | §9.2, §9.3 |
| 2 | Connections + vault | One per tenant and system account: manifest URL, auth, secrets, limits | §2.11, §9.4, §9.5 |
| 3 | Manifest cache | Fetch, validate, revalidate, keep last good copy | §3 |
| 4 | FCP step (design time) | Form from `input`, exits from outcomes, output mapping, publish gate | §2.4, §2.5, §5.4 |
| 5 | Call executor (run time) | Request, Idempotency-Key, deadline, retries, result checks | §4, §5.7, §5.9, §10 |
| 6 | Waits + resume endpoint + poller | Pending outcomes | §6 (level `async`) |
| 7 | Subscriptions + trigger inbox | Start or wake runs from events | §7 (level `triggers`) |
| 8 | Audit log | Append-only record of calls, resumes, events | §9.10 |
| 9 | Options picker, MCP gateway | Optional | §8, §14 |

Build in that order: the egress client first, because everything else sends through it. `core` is 1–5 and 8. Publish which levels and profiles you implement (FCP-CONF-004) and degrade predictably for the rest (§12.3).

## 1. Egress client

Every outbound FCP request (manifest, detail document, call, options, status, cancel, subscription, OAuth token) goes through these controls (FCP-SEC-002):

- HTTPS with TLS 1.2 or later and certificate validation; never plaintext HTTP (FCP-SEC-001).
- Resolve **every** A and AAAA record; refuse if **any** address, after canonicalising IPv4-mapped, IPv4-compatible and NAT64 forms, is in a blocked range (FCP-SEC-002):
  - IPv4 `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10` (CGNAT), `127.0.0.0/8`, `169.254.0.0/16` (link-local, cloud metadata), `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`
  - IPv6 `::/128`, `::1/128`, `::ffff:0:0/96` (checked as the mapped IPv4 address), `64:ff9b::/96` and `64:ff9b:1::/48` (NAT64, checked as the embedded IPv4 address), `100::/64`, `2001:db8::/32`, `fc00::/7`, `fe80::/10`, `ff00::/8`
  - any other address your operator marks internal, including cloud metadata endpoints on routable addresses
- Connect only to an address you validated, without a second lookup; never follow redirects (FCP-SEC-003).
- In live mode, port 443 only, and give systems a `resume.url` or subscription `url` only on port 443, because they apply the same controls (FCP-SEC-004).
- Refuse to create a connection whose manifest URL or `base_url` fails these checks; a call refused here takes the `error` exit with `destination_blocked` (FCP-SEC-005).

Implementation notes and test cases: [references/egress-and-signing.md](references/egress-and-signing.md).

## 2. Connections

- A connection holds the manifest URL, the chosen auth method and credentials, the signing secret(s), the cached manifest and `ETag`, per-connection limits and subscriptions. Create it once per tenant and system account and reuse it in every step; never store URLs or credentials in steps (FCP-DISC-013).
- A system's test and live deployments can sit on different `base_url`s with the same `system.id` (§2.2, §13.3): each is its own connection. Move a flow's steps and subscriptions from one connection to another only when both manifests carry the same `system.id` and the target serves every action and trigger the flow uses at the pinned revision (FCP-DISC-031).
- Creating one (§3.5): fetch the pasted URL through egress → validate the manifest and needed detail documents → show the system's name, the `base_url` host, auth methods, capabilities and the actions' effects → collect credentials for one method and the signing secret into the vault → call `connection_test` with the new credentials and show its outcome **before saving** (FCP-DISC-027).
- Credentials, signing secrets and access tokens: per connection, never shared across tenants, encrypted in a vault users cannot read back (FCP-SEC-012); never in flow definitions, URLs, logs, traces, idempotency keys or exports (FCP-SEC-013). Hold at least two active signing secrets per connection for rotation (FCP-SEC-023).
- `api_key`: send it only in the declared header, after `prefix` if declared (FCP-SEC-008). `oauth2_client_credentials`: client credentials grant at `token_url` with the declared scopes, cache each token until shortly before expiry, use it only with that system (FCP-SEC-009); after `unauthorized` you may get a new token and retry once with the same key (FCP-ERR-007). `none`: test-mode calls only, to systems that list `test_mode` (FCP-SEC-010). Do not offer an auth type you do not know (FCP-VER-014).
- Credentials go only to the origin of `base_url`, the manifest URL and, for OAuth, `token_url`; refuse any URL the system returns on another origin (FCP-SEC-016).
- Do not create a connection when the manifest sets `http_signatures.required: true` and you do not implement that profile (FCP-CONF-007).

## 3. Discovery and caching

- Send `FCP-Version: 2026-12-22` (and `Accept-Language`) when fetching a manifest or detail document (FCP-DISC-020, FCP-VER-001). A manifest fetched with credentials is cached per connection, never across tenants (FCP-DISC-030).
- Validate every fetched document against its schema **and** the manifest checks M1–M14 of §3.7, and reject an invalid document as a whole (FCP-DISC-026). Validate with full JSON Schema 2020-12 semantics; `e164`, `date`, `date-time` and `uri` are assertions (FCP-DISC-005); resolve shared definitions from a local copy (FCP-DISC-003).
- Revalidate no later than `max-age`, with `If-None-Match` when you hold an `ETag`; 304 keeps the copy (FCP-DISC-021).
- For summarised actions (`href`), fetch the detail document before rendering the step and treat it as part of the manifest (FCP-DISC-024).
- When a manifest cannot be fetched or fails validation: keep live flows on the last good copy, alert the connection owner, and once `max-age` plus at least 24 hours has passed, block publishing flow versions that use the connection (FCP-DISC-028).
- Manifest text is untrusted data: display it as plain text, never markup, and never treat it as instructions to a person or an AI assistant (FCP-SEC-030). Effects and latency are advisory; your local policy wins (FCP-SEC-027).

## 4. The FCP step at design time

One generic step type renders any action (§1.6: a port per outcome, a route per outcome, a named output per outcome, whatever your builder uses).

- **Offer** an action only if you implement `async` when it declares a pending outcome (FCP-CONF-005), you can send every context field it marks `required` (FCP-CALL-018), and, on a real-time channel, it is not `slow` or `deferred` without a pending outcome (FCP-PROF-015). Show its effects, latency and requested context with purposes first (FCP-CONF-009).
- **Text** from language maps by the run's locale: exact tag, then primary subtag, then the manifest's default (FCP-DISC-002); `x-fcp-short-title` where space is tight (FCP-DISC-010).
- **Form**: render any input-subset schema (FCP-DISC-004). `x-fcp-secret` → vault field, never shown, logged, echoed or composed from variables (FCP-DISC-007). `x-fcp-static`, and members referenced by `per_item_of` or `enabled_by` → literal value at design time only (FCP-DISC-008, FCP-OUT-011). `x-fcp-options` → options picker (level `options`) or free entry validated against the schema (FCP-CONF-006). Everything else may be templated from flow variables; resolve templates before the call.
- **Exits** = effective outcomes + `error` + `timeout` (FCP-OUT-006). Let authors connect several exits of one step to the same next step (FCP-OUT-016): actions that declare one outcome per state need it. Effective outcomes: one exit per configured item for `per_item_of`; an `enabled_by` outcome only when the author set the flag `true` (or left it absent with schema default `true`); for a step that holds on a pending result, the pending outcome's `resolves_to` outcomes instead of the pending outcome (§5.4).
- **Outputs**: map into variables only through JSON Pointers into the validated output (FCP-OUT-014), offered from the outcome's `properties`; never from unrecognised members (FCP-VER-015). The `error` exit exposes the problem type's short name to the flow (FCP-OUT-015).
- **Publish gate**: every non-optional effective exit wired (FCP-OUT-007); explicit confirmation by the author or an administrator for `money`, `irreversible` or unknown effects (FCP-SEC-028); pin the revision of every action and trigger used, and never move a published version automatically (FCP-VER-010); warn owners of versions using deprecated revisions (FCP-VER-011); on upgrade, show changed inputs and outcomes and require new non-optional outcomes wired (FCP-VER-012).
- An optional outcome left unwired goes to your flow-level handler for its class; document what that does (FCP-OUT-008).
- Let authors simulate the step offline from the action's examples (FCP-CONF-008).

Widgets per keyword, the effective-outcome algorithm and the mapping UI: [references/step-and-call.md](references/step-and-call.md).

## 5. The call at run time

```http
POST {base_url}/actions/{action_id}
FCP-Version: 2026-12-22
Content-Type: application/json
Idempotency-Key: "<22 chars>"
traceparent: 00-<trace-id>-<span-id>-01
<credentials of the connection's auth method>

{ "revision": <pinned>, "input": { ...declared members only... },
  "context": { "run_id", "step_id", "visit", "locale", "timezone", "deadline_ms", "mode" }, "resume"?: {...} }
```

- Body valid against `call-request.schema.json` (FCP-CALL-001); the headers above on every call (FCP-CALL-002, FCP-REL-024); `revision` pinned by the running flow version (FCP-CALL-003); `input` holds only declared members and validates before sending (FCP-CALL-004).
- `context`: all seven core members (FCP-CALL-011); `visit` 1 on first entry, +1 on each re-entry in the same run (FCP-CALL-012); `run_id` and `step_id` opaque, no personal data or secrets (FCP-CALL-013); `deadline_ms` = time left when sent (FCP-CALL-014); nothing else except requested fields your policy permits, where `contact.ref` counts as requested whenever any `contact` field is, and `contact.phone_attestation` whenever `contact.phone` is sent (FCP-CALL-015, FCP-SEC-025).
- **Idempotency-Key** (§10.2): a quoted structured-field string on every call, holding 1 to 255 printable ASCII characters between the quotes, never `"` or `\` (FCP-REL-002), derived deterministically from the connection, `run_id`, `step_id` and `visit` so it is identical for every attempt of one visit and different for every other visit (FCP-REL-003), revealing no secret or personal data (FCP-REL-004). The spec's recommended derivation: the first 22 characters of base64url(SHA-256(connection id + "\n" + `run_id` + "\n" + `step_id` + "\n" + `visit`)):

  ```js
  const key = createHash("sha256").update(`${connectionId}\n${runId}\n${stepId}\n${visit}`).digest("base64url").slice(0, 22);
  headers["Idempotency-Key"] = `"${key}"`;
  ```

- **Retries**: only transport failures and problems with `retryable: true`; never a declared outcome (FCP-REL-011). Same key and same body except `context.deadline_ms` (FCP-REL-012). Wait at least `Retry-After` (FCP-REL-013); otherwise exponential backoff with full jitter from 1 s, doubling, capped at 30 s (FCP-REL-014). Never start a retry that cannot finish before the deadline (FCP-REL-015). On a real-time channel, at most 3 attempts in total, the first included (FCP-REL-028). Systems never store retryable problems against the key (FCP-REL-027), so a retry after `unavailable` really runs again.
- **Deadline**: stop waiting when it passes and take `timeout` (FCP-REL-016); on real-time channels `deadline_ms` ≤ 5000 for the whole step, retries included (FCP-PROF-016). When transport failures of a non-read-only action exhaust the retries, take `error` with `effect_unknown` (FCP-REL-017). On `timeout` of a non-read-only action, tell the flow the effect may have happened (FCP-OUT-015).
- **Result checks**, in this order, before following any exit (FCP-OUT-012): (1) status is 200, 202 or an error status, else `invalid_response`; (2) a 200/202 body is a result, else `invalid_response`; (3) the outcome is declared by the pinned revision and effective for this step, including `item`, else `undeclared_outcome`; (4) class matches status (success/negative ↔ 200, pending ↔ 202), else `invalid_response`; (5) output validates against the outcome's schema, else `invalid_response`; (6) map outputs, follow the exit (or start the wait). A failed check takes `error` and is never retried (FCP-OUT-013).
- **Unrecognised responses** (§5.9, FCP-ERR-006): a **recognised problem body** is a 4xx/5xx with `Content-Type: application/problem+json`, valid against `problem.schema.json`, whose `type` is a system type of Appendix A and whose `status` member equals the HTTP status; act on its `type` and `retryable`. Anything else that is not a 200/202 is mapped by status alone: 408 or any 5xx → `unavailable` (retryable); 429 → `rate_limited` (retryable); any other status (1xx, other 2xx, 3xx, other 4xx) → `invalid_response`; transport failure (DNS, connect, TLS, reset, no complete response) → `unavailable` (retryable). Accept bodies of at least 64 KiB; you may refuse larger ones with `response_too_large` (FCP-REL-018). Host-side problem types appear only on the `error` exit and are never sent to a system (FCP-ERR-008).

The full failure table (FCP-REL-020) and the executor loop: [references/step-and-call.md](references/step-and-call.md#failure-behaviour).

## 6. Pending outcomes (level `async`)

- Include `resume` `{ url, token, expires_at }` in every call to an action with a pending outcome (FCP-RES-005). Mint a new token per wait: at least 128 bits of entropy, bound to tenant, connection, run, step and visit, one final result only, expiring with the wait, never a credential for anything else (FCP-RES-006). `url` is an https endpoint dedicated to the connection (FCP-RES-007); the token travels in the body, never in the URL (FCP-SEC-013). Retries of the visit reuse the same target (§6.2).
- By default the step **holds**: the run parks durably and the exits are the `resolves_to` outcomes + `error` + `timeout` (FCP-RES-030). Store waits and timers durably (FCP-RES-027).
- Poll `status_url` (same origin as `base_url`, FCP-SEC-016), never before `poll_after_s` or the latest `Retry-After`, except at the wait's expiry and right after a cancel answered 410 (FCP-RES-014). A poll answered 410 `gone` before the wait's expiry ends the wait on `error` with `gone` (FCP-RES-033); a retryable problem or no answer changes nothing. Accept pushes at `resume.url` and answer in this order, stopping at the first row that applies (FCP-RES-020, §6.4): 401 `unauthorized` for a bad signature or a timestamp more than 5 minutes off; 410 `gone` for an unknown, expired, cancelled or differently used token; 200 for a repeat of the accepted result; 400 `invalid_input` when the body fails its schema, the outcome is not in `resolves_to` or the output is invalid; 200 for the first valid final result. Check every final result, polled or pushed, in that order (envelope, outcome, output); a failure ends the wait on `error` with `undeclared_outcome` (outcome) or `invalid_response` (envelope, output) (FCP-RES-032). The first final result accepted, by poll or push, decides the exit (FCP-RES-021).
- Verify signatures over the raw bytes, constant-time, accepting any `v1` signature that verifies with any active secret and ignoring unknown versions (FCP-SEC-021); reject timestamps more than 5 minutes off with 401 and no change (FCP-SEC-022).
- Heartbeats: answer 200 with the expiry you granted, capped at your maximum wait (FCP-RES-023); 401 for a bad signature or timestamp, then 410 `gone` for an unknown, expired, cancelled or used token, changing nothing (FCP-RES-034). The wait expires at the earlier of `resume.expires_at` and `operation.expires_at`, moved by granted heartbeats (§6.7). At expiry: poll once more (FCP-RES-029); if still pending, `DELETE {status_url}` (FCP-RES-024); 204 or 405 → `timeout` (FCP-RES-028); 410 → the operation reached a final result, so poll at once and follow it instead of `timeout` (FCP-RES-036). A push that arrives during this sequence still counts. When a run stops waiting early, `DELETE {status_url}` too; a 410 there means a final result exists: record it in the audit log and leave the run alone (FCP-RES-036).

Wait records, the resume endpoint step by step, and the poller: [references/waits-and-triggers.md](references/waits-and-triggers.md).

## 7. Trigger inbox (level `triggers`)

- Subscribe to every trigger a published flow uses with a `url` unique to the connection and subscription; renew before `expires_at` (FCP-TRG-010); delete when no published flow uses it (FCP-TRG-011).
- Check every delivery in this order (§7.4): verify signature and timestamp before anything else, else 401, also when the URL belongs to no connection whose secrets you hold (FCP-TRG-021, with the signature rules of §9.7 applied to events, FCP-SEC-035); a verified delivery for a subscription you no longer use gets 410 `gone` (FCP-TRG-024); deduplicate by the pair (`source`, `id`) per subscription for at least 72 hours, answering a duplicate with 200 and the original acknowledgement (FCP-TRG-022); validate `data` against the payload schema of `fcprevision`, else 400 `invalid_input` (FCP-TRG-023); correlate; answer 200 `{ "result": "woke" | "started" | "ignored", "run_id"? }` (`woke` wins over `started`) (FCP-TRG-025), within 10 seconds, doing the run's work after replying (FCP-TRG-026).
- Wake a waiting run only when the event `type` equals the wait's trigger type and the value at the wait's correlation pointer in `data` equals the stored value (JSON equality) (FCP-TRG-027). Refuse to publish a flow that could hold two waits on the same type, pointer and value at once, or wake only the earliest and document it (FCP-TRG-028). Never assume events arrive in order (FCP-TRG-029).
- Test-mode events never start or wake live runs, and live events never test runs (FCP-PROF-025). Poll delivery, where declared: same checks except the signature and the subscription check, deduplicated per connection and trigger (FCP-TRG-033, FCP-TRG-034, FCP-TRG-022). Delete a connection's subscriptions before deleting the connection, so late deliveries get 410 rather than 401.

## 8. Audit, masking and limits

- Append-only audit record of every call, resume and event: time, tenant, connection, action or trigger and revision, run and step, Idempotency-Key or event id, outcome or problem type, signature verification result, trace id (FCP-SEC-031). No bodies unless an administrator enables them, then with `x-fcp-sensitive` masking (FCP-SEC-032).
- Mask every `x-fcp-sensitive` value in logs, traces, run inspectors and audit records: `redact` hides it all, `last4` keeps the last four characters (FCP-DISC-009).
- Alert the connection owner when outputs fail validation or undeclared outcomes arrive (FCP-REL-021); cap concurrent calls per connection and tenant (FCP-REL-023); record latency, outcome or problem, attempts and key per call (FCP-REL-026).

## 9. Profiles and options

- `conversational`: send `channel`, `contact.ref`, `contact.phone`, `contact.name` only when requested and permitted (FCP-PROF-002); `contact.ref` pairwise per connection and not derivable without a host secret (FCP-PROF-003), always included when `contact` is sent, so an action that requests `contact.phone` also gets `contact.ref` (FCP-PROF-004, FCP-CALL-015); send `contact.phone_attestation` with every `contact.phone` and never claim more than you know: `channel` only for the address the channel provider delivered in this conversation (chat-app sender, operator-delivered SMS originator, USSD MSISDN; never an unattested voice caller ID or a typed number), `host` only when you verified control in this conversation (a one-time code sent to the number and entered back), otherwise `none` (FCP-PROF-040); let tenants refuse phone and name, showing each `purpose` (FCP-PROF-005); present `choices` on every channel and expose the picked `id` (FCP-PROF-010); apply consent and opt-out rules before a run started by an event contacts a person (FCP-PROF-012).
- `test_mode`: send `mode: "test"` only from test runs to systems listing `test_mode`, and `test_outcome` never in live mode (FCP-PROF-023); a system without the profile answers `invalid_input` rather than run a test call live (FCP-PROF-038). Always send `mode` on subscriptions too: an absent `mode` means live, and a test-only `base_url` answers live or mode-less requests with `forbidden` (FCP-PROF-039). To test a pending action end to end, set `test_outcome` to one of its final outcomes: the system answers 202 with the pending outcome and `poll_after_s` ≤ 10, and the next poll or push carries that final outcome (FCP-PROF-036).
- `options`: send only `depends_on` members, never secrets (FCP-OPT-008); refetch when they change (FCP-OPT-009); never reject a templated runtime value just because the options did not list it, unless the field is static (FCP-OPT-011).
- `worker_pull` and `http_signatures` are provisional: see §13.4 and §13.5.

## 10. MCP binding (optional)

A gateway serving FCP actions as MCP tools is a host: all host rules apply, plus chapter 14 (one tool per action, `outputSchema` as a `oneOf` over outcomes, annotations from effects, no secrets, static values or context from the model; members referenced by `per_item_of` or `enabled_by` are removed from `inputSchema` like static ones, FCP-MCP-007). See [references/mcp-gateway.md](references/mcp-gateway.md).

## Test plan

Drive the implementation with the repository's example exchanges (`examples/messages/*.json`) plus the negative cases they do not cover (SSRF, tampering, clock skew, undeclared outcomes): [references/test-plan.md](references/test-plan.md).

## Requirement checklist

Every host `MUST`, level by level, generated from `requirements.json`: [references/host-checklist.md](references/host-checklist.md). Core IDs: FCP-DISC-001, 002, 003, 004, 005, 007, 008, 009, 013, 020, 021, 024, 026, 027, 028, 030 · FCP-CALL-001, 002, 003, 004, 011, 012, 013, 014, 015, 018 · FCP-OUT-006, 007, 008, 011, 012, 013, 014, 015 · FCP-ERR-006, 008 · FCP-SEC-001, 002, 003, 004, 005, 008, 009, 010, 012, 013, 016, 025, 027, 028, 030, 031, 032 · FCP-REL-001, 002, 003, 004, 011, 012, 013, 015, 016, 017, 018, 020, 024 · FCP-VER-001, 003, 010, 011, 012, 013, 014, 015, 016, 020 · FCP-CONF-002, 004, 005, 006, 007. Before calling the work done, go through the core list and each level you claim, and say which items have tests.
