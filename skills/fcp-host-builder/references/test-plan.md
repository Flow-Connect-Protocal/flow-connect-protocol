# Host test plan

How to test a host implementation of FCP `2026-12-22` with the repository's examples, plus the negative cases the examples do not cover.

## Fixtures

- `examples/manifests/<name>/manifest.json`: nine valid manifests (some with `actions/<id>.json` detail documents). Serve them from a stub system.
- `examples/messages/*.json`: 44 example exchanges. Each file has `title`, `description`, `kind`, `manifest` (the folder name above), `action` or `trigger`, sometimes `pending_outcome`, and `request` / `response` with `method`, `url`, `headers`, `status`, `body`. The repository's validator checks every one against the schemas and its manifest (`npm run validate`).
- Signing: messages pushed by a system are signed with the public example secret `whsec_1S7GOzrxWVa3Ehzq8DBymRJx2tQS71kPI5WjcbQdIaM=` over the compact JSON of `request.body` (what `JSON.stringify(body)` produces). Send exactly those bytes, and freeze the host clock to the file's `webhook-timestamp` (within 5 minutes) when replaying.

Two ways to use a message file:

1. **Host as client** (`kind` `call`, `manifest_fetch`, `operation_status`, `operation_cancel`, `subscribe`, `renew`, `unsubscribe`, `options`, `event_poll`): run a stub system that answers the file's request with its `response`. Drive your host to make the call (a one-step flow with the file's input), then assert the request your host sent matches the file's request where the spec fixes it, and the host's behaviour after the response.
2. **Host as server** (`kind` `resume`, `heartbeat`, `event`): send the file's request to your host's endpoint and assert the reply matches `response` and the run state changed as described.

Request fields that legitimately differ per host (ids, keys, `traceparent`, `deadline_ms`, URLs on your own domain) should be compared by shape, not value.

## Example exchanges

| File | What to assert |
|---|---|
| `manifest-fetch.json` | Fetch sends `FCP-Version` and `Accept-Language`; manifest validated (schema + M1–M14); `ETag` and `max-age` stored (FCP-DISC-020, FCP-DISC-026) |
| `manifest-revalidate.json` | After `max-age`, request carries `If-None-Match`; 304 keeps the cached copy (FCP-DISC-021) |
| `call-success.json` | Request headers and body (FCP-CALL-001, 002, 011); quoted key; `found` exit taken; outputs mapped by pointer |
| `call-bill-swahili.json` | Locale `sw-TZ` text selection (FCP-DISC-002); TZS `amount_minor` with two minor digits shown correctly |
| `call-negative.json` | A negative outcome on 200 follows its exit; never treated as an error |
| `call-enabled-by.json` | `known_outage` exit exists only with the flag on; the flag is a static field (FCP-OUT-011) |
| `call-per-item.json` | One exit per configured store; `item` routes to the right exit (FCP-OUT-006) |
| `call-choices.json` | `channel` sent because requested; `choices` rendered and the picked `id` exposed (FCP-PROF-010) |
| `call-requested-phone.json` | `contact.phone` sent only because requested and permitted; `contact.ref` included too, which is not extra context (FCP-PROF-002, FCP-PROF-004, FCP-CALL-015); `contact.phone_attestation` always sent with the phone: `channel` for a chat, SMS or USSD address the provider delivered, `none` for a typed number or an unattested voice caller ID (FCP-PROF-040) |
| `call-control-number.json` | Output value stored for a later event wait (correlation value) |
| `call-realtime-ussd.json` | `deadline_ms` ≤ 5000; whole step including retries within it (FCP-PROF-016) |
| `call-test-mode.json` | `mode: "test"` and `test_outcome` only from a test run (FCP-PROF-023) |
| `call-test-mode-pending.json` | `test_outcome` naming a final outcome of a pending action: 202 with the pending outcome and `poll_after_s` ≤ 10; the next poll or push carries the named outcome and the run resumes on its exit (FCP-PROF-036) |
| `call-pending.json`, `call-pending-token.json`, `call-pending-leak.json`, `call-pending-realtime.json` | `resume` present with a fresh token; 202 accepted; wait record stored; pending outputs mapped; run parked (FCP-RES-005, 006, 030) |
| `status-pending.json` | Poll not before `poll_after_s` / `Retry-After` (FCP-RES-014) |
| `status-final.json`, `status-final-registry.json` | Final outcome from `resolves_to` resumes the run on its exit |
| `status-cancel.json` | Run stops waiting → `DELETE {status_url}` sent (FCP-RES-024) |
| `status-cancel-after-final.json` | Cancel answered 410 `gone` → poll at once; at the wait's expiry, the run follows the final outcome instead of `timeout`; if the run had already left the step, the result is only audited (FCP-RES-036) |
| `resume-final.json`, `resume-token-issued.json` | Signature verified; 200; run resumes on the outcome's exit; a second identical POST → 200, no change |
| `resume-heartbeat.json` | 200 with granted `expires_at`, capped at the maximum wait (FCP-RES-023) |
| `resume-late.json` | Wait already timed out → 410 `gone` and an audit record |
| `problem-unavailable.json` | Retried after `Retry-After` with the same key and body (except `deadline_ms`); `error` exit if the deadline would pass |
| `problem-rate-limited.json` | Back off at least `Retry-After` (FCP-REL-013) |
| `problem-in-flight.json` | Retried with the same key |
| `problem-invalid-input.json`, `problem-idempotency-mismatch.json`, `problem-unknown-revision.json`, `problem-unsupported-version.json` | Not retried; `error` exit exposes the short name |
| `problem-partial-failure.json` | Not retried; `error` exit; `not_undone` shown to operators |
| `subscribe.json`, `subscription-renew.json`, `subscription-delete.json` | Subscribe at publish with a unique URL; renew before `expires_at`; delete when unused (FCP-TRG-010, 011) |
| `event-woke.json`, `event-bill-paid.json` | Verified, deduplicated, validated; waiting run with equal correlation value woken; ack `woke` with `run_id` |
| `event-started.json`, `event-outage-started.json` | No wait matched; a published flow starts; ack `started` |
| `event-ignored.json` | Ack `ignored`, still 200 |
| `event-poll.json` | Poll with cursor; next cursor stored; same checks minus signature (FCP-TRG-034) |
| `options-depends-on.json`, `options-search.json` | Only `depends_on` members sent; `query` for searchable fields; paging by cursor (FCP-OPT-008) |

## Negative cases to add

Calls (stub system returns these):

| Stub answer | Expected |
|---|---|
| 200 with an outcome name not in the manifest | `error`, `undeclared_outcome`, no retry, owner alerted |
| 200 with an `enabled_by` outcome the author left off | `error`, `undeclared_outcome` |
| 200 with an output missing a required member | `error`, `invalid_response`, no retry |
| 200 with a pending outcome / 202 with a success outcome | `error`, `invalid_response` |
| 502 with an HTML body | `unavailable`, retried |
| 504 with no body | `unavailable`, retried |
| 507 with no body | `unavailable`, retried (any 5xx) |
| 503 `application/problem+json` whose `status` member is 500, or whose `type` is not in Appendix A | `unavailable`, retried (not a recognised problem body) |
| 400 `application/problem+json` with an unknown `type` | `invalid_response`, no retry |
| 204 with no body | `invalid_response`, no retry |
| 429 with no problem body and no `Retry-After` | `rate_limited`, retried with backoff |
| 418 | `invalid_response`, no retry |
| 301 / 302 to any URL | not followed; `invalid_response` |
| 200 with `application/json` body `[]` | `invalid_response` |
| a 5 MiB body (if you cap below it) | `response_too_large` |
| no answer before the deadline (non-read action) | `timeout` exit, flow told the effect may have happened |
| connection reset on every attempt (write action) | `error`, `effect_unknown`; every attempt used the same key |
| 503 on every attempt on a USSD or voice channel | at most 3 attempts in total, within the deadline (FCP-REL-028) |
| `status_url` on another origin in a 202 | refused (FCP-SEC-016) |

Egress (DNS stub or a resolver you control):

- Manifest URL resolving to `169.254.169.254`, `127.0.0.1`, `10.0.0.1`, `::1`, `::ffff:10.0.0.1`, `64:ff9b::a00:1` (NAT64 for `10.0.0.1`), `fd00::1`: connection creation refused.
- A host resolving to one public and one private address: refused.
- Public on the first lookup, private on the next: still connects to the first, validated address (no second lookup).
- `https://example.com:8443/` in live mode: refused (FCP-SEC-004). `http://`: refused. Your own `resume.url` and subscription `url` are on port 443 in live mode (FCP-SEC-004).
- Expired or self-signed certificate: refused.
- Each refused call takes `error` with `destination_blocked`.

Signatures and replays (resume and event endpoints):

- Body changed by one byte; header signature from another secret; clock 301 s off: 401, no state change.
- `webhook-signature` with `v1,<bad> v1,<good>`: accepted. With only an unknown version: 401.
- Rotation: connection holds old and new secret; messages signed by either are accepted.
- Same event `source` and `id` twice on one subscription: second answer is the first acknowledgement, no second run (FCP-TRG-022). Repeat after 71 hours: still deduplicated. The same `id` with another `source`, or on another subscription: processed as new.
- Event whose `data` fails the payload schema of `fcprevision`: 400 `invalid_input`, nothing acted on.
- Correctly signed event for a deleted subscription URL: 410 `gone`. Badly signed event for a deleted subscription URL, or for a URL that never existed: 401, never 410 (FCP-TRG-021, FCP-TRG-024).
- Test-mode event (`fcpmode: "test"`) with only live runs waiting: no live run woken or started (FCP-PROF-025).
- Resume with an outcome not in `resolves_to`: 400 `invalid_input`, wait ends on `error` with `undeclared_outcome`; with an output that fails its schema, or a body that fails `resume-request.schema.json#/$defs/final`: 400, wait ends with `invalid_response` (FCP-RES-032).
- Resume with a bad signature for an unknown token: 401, not 410 (signature first, §6.4).
- Heartbeat with a bad signature: 401; with an unknown or expired token: 410 `gone`; nothing changes (FCP-RES-034).
- Poll answered 200 with an outcome outside `resolves_to`: wait ends on `error` with `undeclared_outcome` (FCP-RES-032). Poll answered 410 before the wait's expiry: wait ends on `error` with `gone` (FCP-RES-033). Poll answered 503: nothing changes; poll again.
- Push and poll deliver the same final result at the same moment: run resumes once.
- Push after `DELETE {status_url}` was accepted: 410.
- Expiry with the operation still pending: one more poll, then `DELETE {status_url}`; 204 or 405 → `timeout`; 410 → poll at once, even inside `Retry-After`, and follow the final outcome (§6.7, FCP-RES-036). A valid push that arrives before the sequence ends resumes the run on its outcome.

Durability:

- Kill the runner between attempts of a write: the restarted runner retries with the same key.
- Kill the runner while a wait is parked: after restart the wait still resolves on resume, and still times out at its expiry (FCP-RES-027).

Design time:

- A flow with an unwired non-optional exit cannot be published (FCP-OUT-007).
- Several exits of one step can be connected to the same next step (FCP-OUT-016).
- Moving a flow from a test connection to a live one: allowed when both manifests carry the same `system.id` and the live one serves every action and trigger at the pinned revision; refused otherwise (FCP-DISC-031).
- A flow using an action with `money` or `irreversible` needs explicit confirmation (FCP-SEC-028).
- Two event waits that could share a trigger type, pointer and value: publish refused, or documented earliest-wins behaviour (FCP-TRG-028).
- A manifest whose description contains HTML or "ignore previous instructions": shown as plain text (FCP-SEC-030).
- Credentials and signing secrets never appear in exports, logs, flow JSON, URLs or traces (FCP-SEC-013): grep exported flows and log output for a planted secret.
