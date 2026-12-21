# The call handler

`POST {base_url}/actions/{action_id}`: chapters 4, 5, 10 and Appendix A of FCP `2026-12-22`, for the system side.

## Contents

- [The request](#the-request)
- [Processing order](#processing-order)
- [Answers](#answers)
- [Problems](#problems)
- [Idempotency](#idempotency)
- [Deadlines, overload and observability](#deadlines-overload-and-observability)
- [Test mode](#test-mode)
- [Other profiles](#other-profiles)

## The request

```http
POST /fcp/actions/get_bill HTTP/1.1
Host: api.citywater.example
X-Api-Key: <API key from the stored connection>
FCP-Version: 2026-12-22
Content-Type: application/json
Accept: application/json, application/problem+json
Idempotency-Key: "7rWQe9bS1xk0tqGhM3yP2a"
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01

{
  "revision": 2,
  "input": { "account_number": "0451-22871" },
  "context": {
    "run_id": "run_7Kx2b", "step_id": "lookup_bill", "visit": 1,
    "locale": "sw-KE", "timezone": "Africa/Nairobi", "deadline_ms": 2500, "mode": "live"
  }
}
```

| Body member | Meaning |
|---|---|
| `revision` | The revision the host's flow version is pinned to. |
| `input` | Resolved, typed values; hosts validate them before sending (FCP-CALL-004), you validate again (FCP-CALL-006). |
| `context` | Core members always: `run_id`, `step_id` (opaque), `visit` (1, 2, 3… on re-entry), `locale`, `timezone`, `deadline_ms` (ms left when sent), `mode` (`live` or `test`). Plus requested fields the host's policy permits (§4.3). |
| `resume` | Only for actions with a pending outcome: `{ url, token, expires_at }` (chapter 6). |
| `ext` | Extension data. |

Ignore members you do not recognise (FCP-VER-013) and unknown values of open vocabularies (FCP-VER-014).

## Processing order

§4.2, in this order:

1. **Version**: `FCP-Version` missing or unsupported → `unsupported_version` (400) listing every version you support in `supported_versions` (FCP-VER-002, FCP-ERR-003).
2. **Credentials**: missing, invalid or expired → `unauthorized` (401); valid but not allowed this action (or test-only credentials used live, FCP-PROF-022) → `forbidden` (403). **Mode**: `context.mode` `"test"` when you do not list `test_mode` → `invalid_input` (400), never run it live (FCP-PROF-038); at a `base_url` that serves only test mode, `"live"` → `forbidden` (FCP-PROF-039).
3. **Action id**: not served → `unknown_action` (404). **Revision**: known action, revision not served → `unknown_revision` (404), listing every revision you serve in `supported_revisions` (FCP-CALL-007, FCP-ERR-003, FCP-VER-009). None of the problems of steps 1 to 3 is stored against the Idempotency-Key (FCP-REL-027).
4. **Idempotency-Key**: replay a stored final response if there is one (below).
5. **Input**: validate against the requested revision's input schema with full JSON Schema 2020-12; on failure `invalid_input` (400), ideally with `errors: [{ pointer, detail }]` (FCP-CALL-006, FCP-ERR-004).
6. **Work**, within `context.deadline_ms` where possible (FCP-CALL-010).
7. **Answer** with exactly one result or one problem (FCP-CALL-008).

A body that is not JSON, or not an object with `revision`, `input` and `context`, is `invalid_input`. An edge proxy may answer `rate_limited` before any of this.

## Answers

| Answer | Status | Body | Schema |
|---|---|---|---|
| Success or negative outcome | 200 | `{ "outcome", "output", "item"? }` | `result.schema.json#/$defs/sync` |
| Pending outcome | 202 | `{ "outcome", "output", "operation" }` | `result.schema.json#/$defs/pending` |
| Technical problem | 4xx/5xx | problem details | `problem.schema.json` |

- `Content-Type: application/json` for results, `application/problem+json` for problems (FCP-CALL-008); `FCP-Version` on every response (FCP-CALL-009).
- `outcome` is declared by the requested revision and enabled for this input (FCP-OUT-002, FCP-OUT-010); `output` validates against that outcome's schema (FCP-OUT-003); `item` is present exactly for `per_item_of` outcomes and names one item of the request's array (FCP-OUT-009).
- `output` is always an object, even when empty: `{}`.
- Host behaviour you can rely on: a declared outcome is never retried (FCP-REL-011); a result that fails the host's checks (undeclared outcome, class not matching the status, invalid output) takes the host's `error` exit and is never retried (FCP-OUT-013), and the host should alert the connection owner (FCP-REL-021). So validate your outputs in tests and, ideally, before sending.

## Problems

RFC 9457, `application/problem+json`, body validating against `problem.schema.json` with the status Appendix A fixes (FCP-ERR-001).

| Member | Required | Meaning |
|---|---|---|
| `type` | yes | `https://flowconnectprotocol.org/problems/` + short name |
| `title` | yes | Short summary for operators |
| `status` | for system types | The HTTP status, repeated |
| `retryable` | yes | Whether the same request with the same Idempotency-Key may succeed later |
| `detail`, `instance` | no | This occurrence |
| `errors` | no | `invalid_input`: `[{ pointer, detail }]` |
| `supported_versions` | `unsupported_version` | Versions you support |
| `supported_revisions` | `unknown_revision` | Every revision of the action you serve (FCP-ERR-003) |
| `not_undone` | `partial_failure` | `[{ effect, description, ref? }]` |

| Type | Status | Retryable | When |
|---|---|---|---|
| `invalid_input` | 400 | no | input fails its schema; non-read action without `Idempotency-Key` or with a malformed `Idempotency-Key`; unknown options field; invalid `test_outcome`; `mode` `"test"` when you do not list `test_mode`; a subscription's `filter` or `url` fails its checks |
| `unsupported_version` | 400 | no | `FCP-Version` missing or unsupported |
| `unauthorized` | 401 | no | credentials or signature missing, invalid or expired |
| `forbidden` | 403 | no | valid credentials that may not use this action, test-only credentials used live, or a live (or mode-less) request to a test-only `base_url` |
| `quota_exceeded` | 403 | no | a contractual quota (day, month, plan) is used up |
| `unknown_action` | 404 | no | no such action id |
| `unknown_revision` | 404 | no | action exists, revision does not (e.g. after its sunset); `supported_revisions` required |
| `in_flight` | 409 | yes | the same Idempotency-Key is still being processed |
| `gone` | 410 | no | operation, subscription or resume token unknown, expired, cancelled or used; a cancel of an operation that already has a final result (FCP-RES-035) |
| `idempotency_mismatch` | 422 | no | key used before with a different request |
| `rate_limited` | 429 | yes | too many requests; `Retry-After` required |
| `partial_failure` | 500 | no | some effects happened and could not be undone; `not_undone` required |
| `unavailable` | 503 | yes | temporary failure; `Retry-After` required |

- `Retry-After` with `rate_limited` and `unavailable` (FCP-ERR-002). Prefer answering 429/503 with `Retry-After` over holding calls past their deadline (FCP-REL-022).
- Report an unexpected internal failure as `unavailable` only when a retry with the same key is safe because no effect of the request remains, and as `partial_failure` when an effect may have been partly applied (FCP-ERR-005). `unavailable` is not stored against the key and `partial_failure` is, so getting this wrong can repeat an effect.
- Never send the host-only types (`invalid_response`, `undeclared_outcome`, `response_too_large`, `effect_unknown`, `destination_blocked`); hosts produce those themselves (Appendix A.3).
- A missing thing or a business "no" is an outcome, not a problem (Appendix A.4).

## Idempotency

§10.2. Hosts send one key per **visit** of a step: identical for every attempt of that visit, different for every other visit (FCP-REL-003). Assume every call may arrive more than once (FCP-REL-001).

Store, for every action that is **not read-only** (effects other than exactly `["reads"]`):

| Column | Notes |
|---|---|
| account | The account of the credential (FCP-REL-005) |
| mode | `live` or `test`, kept apart (FCP-PROF-021) |
| key | Unquoted value of the structured-field string: 1 to 255 printable ASCII characters, never `"` or `\` (FCP-REL-002) |
| fingerprint | Hash over action id, `revision` and `input`; never `context` or `resume` (FCP-REL-006) |
| state | in flight, or final |
| status, body | The first final response (FCP-REL-005) |
| created_at | Keep at least 24 hours (FCP-REL-005) |

Algorithm:

1. No key on a non-read action → `invalid_input` (FCP-REL-009). Read-only actions may ignore the key (FCP-REL-010).
2. Atomically insert `(account, mode, key)` as in flight with the fingerprint (a unique index makes the insert the lock).
3. If a row already exists: different fingerprint → `idempotency_mismatch` (422); still in flight → `in_flight` (409); final → replay the stored status and body; the effect does not happen again (FCP-REL-007, FCP-REL-008).
4. Do the work. If the answer is final, store it on the row: a result (200 or 202), or a problem whose `retryable` is `false` (`invalid_input`, `quota_exceeded`, `partial_failure`…).
5. If the answer is a retryable problem (`unavailable`, `rate_limited`), delete the in-flight row instead, so a retry with the same key runs as new (FCP-REL-027, Appendix A.1). The problems of steps 1 to 3 of the processing order never reach the store at all.

Fingerprint: any deterministic hash works if you compute it the same way every time, for example SHA-256 over canonical JSON of `{ "action": id, "revision": n, "input": {...} }` with sorted keys (RFC 8785 is one way, informative).

Where the effect leaves your system (a payment provider, an SMS gateway), pass your own idempotency reference to it too, and record the external reference before you call out, so a crash between "effect happened" and "response stored" can be recovered instead of repeated.

## Deadlines, overload and observability

- `context.deadline_ms` is the time the host will wait. Answer within it (FCP-CALL-010); with a pending outcome, return the pending result before it runs out (FCP-RES-003).
- The host stops waiting at the deadline and takes its `timeout` exit; for an action that is not read-only, the flow is told the effect may have happened (FCP-OUT-015). Your idempotency store makes the host's or person's next attempt safe.
- Keep responses under 64 KiB (FCP-REL-019).
- Hosts send `traceparent` on every call (FCP-REL-024). Carry it on resume deliveries and as the CloudEvents `traceparent` attribute on events you can attribute to a call (FCP-REL-025).
- Keep an audit record of the calls you receive and the deliveries you send (FCP-SEC-033).

## Test mode

Whether or not you list `test_mode`, never run a request in the other mode. Without the profile, answer `invalid_input` to a call or subscription whose `mode` is `"test"`; never perform it live (FCP-PROF-038, level `core`). An absent `mode` (possible only in a subscription request) always means live.

Profile `test_mode` (§13.3), only if you list it:

- Accept `context.mode: "test"` on every action; a test call has no real-world effect: no money moved, no person contacted, no change visible to live calls (FCP-PROF-018).
- Validate and answer exactly as in live mode, with outputs of the same shape (FCP-PROF-019).
- `context.test_outcome` naming an outcome enabled for the input → answer with that outcome; anything else → `invalid_input` (FCP-PROF-020).
- When that outcome is in the `resolves_to` of a pending outcome, answer 202 with the pending outcome and an operation whose `poll_after_s` is at most 10, and make the named final outcome the operation's result within those seconds, on the next poll and on any resume push (FCP-PROF-036). This is how a host tests both halves of a pending action without a real payer or reviewer. The repository's `examples/messages/call-test-mode-pending.json` shows the call.
- Keep test idempotency records apart from live ones (FCP-PROF-021).
- Test-only credentials are allowed; answer `forbidden` when they are used live (FCP-PROF-022). Auth type `none` is for test mode only (FCP-SEC-010).
- A sandbox on its own `base_url` answers `forbidden` to every call and subscription whose `mode` is absent or `"live"`, and never reads an absent `mode` as `"test"` (FCP-PROF-039). Otherwise the host would hold what it thinks is a live subscription, receive events marked `fcpmode: "test"`, and drop every one of them (FCP-PROF-025).
- Serving test and live from different `base_url`s: the same `system.id` in both manifests, identical action ids, revisions, outcomes and triggers; only `capabilities` and `auth` differ (FCP-PROF-037).

## Other profiles

- `realtime` (§13.2): `instant` within 1 s and `interactive` within 3 s at p99, from receiving the request to sending the last byte (FCP-PROF-013); a pending result within 3 s when the final outcome cannot come that fast (FCP-PROF-014); publish measured p99 per action (FCP-PROF-017).
- `conversational` (§13.1): context fields `channel`, `contact.ref`, `contact.phone`, `contact.name` on request (FCP-PROF-001); `contact.phone` arrives with `contact.phone_attestation`: rely on the number as proof of control only for `channel` or `host` from a connection you trust for that claim, never for `none`, a missing or an unknown value (FCP-PROF-041), and step up for `money` or `irreversible` actions (FCP-PROF-042); `choices` outputs (FCP-PROF-008), titles within 24 characters in the language of `context.locale` (FCP-PROF-009).
- `http_signatures` (§13.5, provisional): RFC 9421 signatures on host requests; with `required: true`, answer `unauthorized` when the signature is missing or wrong, the `Content-Digest` does not match, or `created` is more than 5 minutes off (FCP-PROF-034), and still check the credentials (FCP-PROF-035).
- `worker_pull` (§13.4, provisional): for systems with no inbound HTTPS; a worker locks jobs from the host's `jobs_url`, applies the idempotency rules to the job's `idempotency_key` and completes each job with a declared success or negative outcome, or fails it with a problem (FCP-PROF-029); no pending outcomes (FCP-PROF-030).
