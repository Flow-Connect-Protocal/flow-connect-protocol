# 10. Reliability

Networks fail, systems restart and hosts retry. This chapter makes those events predictable: every call can be retried safely, retries follow one policy, deadlines are explicit, and every failure has a defined exit.

## 10.1 Delivery assumptions

Every engine studied for FCP delivers at least once; none promises exactly once. FCP states this plainly and makes duplicates harmless.

- **[FCP-REL-001]** _(both · core)_ Both roles MUST assume at-least-once delivery of calls, resumes and events, and receivers MUST deduplicate them by Idempotency-Key, `webhook-id` or event `id`.

## 10.2 Idempotency

FCP uses the `Idempotency-Key` header field defined by the IETF HTTPAPI working group, with the semantics of that specification: one key per logical request, the first response stored and replayed, 409 while the first request is in flight, 422 when the key is reused for a different request.

The key identifies one **visit** of one step. It is identical for every attempt of that visit and different for every other visit, including later passes through the same step in a loop.

```http
Idempotency-Key: "7rWQe9bS1xk0tqGhM3yP2a"
```

A recommended derivation: the first 22 characters of base64url(SHA-256(connection id + "\n" + `run_id` + "\n" + `step_id` + "\n" + `visit`)).

- **[FCP-REL-002]** _(host · core)_ A host MUST send an `Idempotency-Key` header on every call, as a quoted structured-field string of at most 255 characters.
- **[FCP-REL-003]** _(host · core)_ The key MUST be derived deterministically from the connection, `run_id`, `step_id` and `visit`, so that it is identical for every attempt of one visit and different for every other visit.
- **[FCP-REL-004]** _(host · core)_ The key MUST NOT contain or reveal secrets or personal data.
- **[FCP-REL-005]** _(system · core)_ For every action that is not read-only, a system MUST store the first complete response (status and body) to each key, with a fingerprint of the request, for at least 24 hours, scoped to the account of the credential.
- **[FCP-REL-006]** _(system · core)_ The fingerprint MUST cover the action id, `revision` and `input`, and MUST NOT cover `context` or `resume`, which may differ between attempts.
- **[FCP-REL-007]** _(system · core)_ A request with a stored key and the same fingerprint MUST receive the stored response, and the effect MUST NOT happen again.
- **[FCP-REL-008]** _(system · core)_ A request whose key belongs to a request still being processed MUST receive `in_flight` (409), and a request whose key was stored with a different fingerprint MUST receive `idempotency_mismatch` (422).
- **[FCP-REL-009]** _(system · core)_ A system MUST answer `invalid_input` to a call of an action that is not read-only when the call has no `Idempotency-Key`.
- **[FCP-REL-010]** _(system · core)_ A system MAY ignore `Idempotency-Key` on read-only actions.

## 10.3 Retries

| Setting | Default |
|---|---|
| What is retried | transport failures, and problems with `retryable: true` |
| What is never retried | declared outcomes of any class; problems with `retryable: false`; `invalid_response`, `undeclared_outcome` |
| Backoff | exponential with full jitter: initial 1 s, factor 2, cap 30 s |
| Server hint | `Retry-After` always wins over the computed delay |
| Attempts on real-time channels | at most 3 in total, all within the deadline |

- **[FCP-REL-011]** _(host · core)_ A host MUST retry only transport failures and problems whose `retryable` is `true`, and MUST NOT retry a call that returned a declared outcome.
- **[FCP-REL-012]** _(host · core)_ Every retry of a call MUST carry the same `Idempotency-Key` and the same body, except for `context.deadline_ms`.
- **[FCP-REL-013]** _(host · core)_ A host MUST wait at least the `Retry-After` delay when a response gives one.
- **[FCP-REL-014]** _(host · core)_ Without `Retry-After`, a host SHOULD space retries with exponential backoff and full jitter, starting at 1 second, doubling, and capped at 30 seconds.
- **[FCP-REL-015]** _(host · core)_ A host MUST NOT start a retry that cannot complete before the step's deadline.

## 10.4 Deadlines

The host owns the clock. It tells the system how long it will wait (`context.deadline_ms`) and stops waiting when the time is up.

- **[FCP-REL-016]** _(host · core)_ A host MUST stop waiting for a call when its deadline passes and take the `timeout` exit.
- **[FCP-REL-017]** _(host · core)_ When transport failures of an action that is not read-only exhaust the retries, so that the effect may or may not have happened, a host MUST take the `error` exit with `effect_unknown`.

## 10.5 Sizes

Hosts embed results in conversations and run state; the market's smallest common response cap is 64 KiB.

- **[FCP-REL-018]** _(host · core)_ A host MUST accept response bodies of at least 64 KiB (65,536 bytes), and MAY refuse larger ones with `response_too_large` on the `error` exit.
- **[FCP-REL-019]** _(system · core)_ A system SHOULD keep call responses under 64 KiB.

## 10.6 Failure behaviour

| Failure | Defined behaviour |
|---|---|
| DNS, connect or TLS failure | `unavailable`, retryable; a write is replayed with the same key |
| Deadline passed | `timeout` exit; for a non-read action the flow is told the effect may have happened |
| 429 or 503 | back off for at least `Retry-After`, retry within the deadline, then `error` |
| Output fails its outcome schema | `error` (`invalid_response`), not retried, alert raised |
| Undeclared outcome name | `error` (`undeclared_outcome`), never a guessed exit |
| Write keeps failing at transport level after replays | `error` (`effect_unknown`) |
| Response larger than the host accepts | `error` (`response_too_large`) |
| Destination refused by egress controls | `error` (`destination_blocked`) |
| Resume for an expired, cancelled or used wait | 410 to the sender, plus an audit record |
| Duplicate resume or event | 200, no change |
| Bad signature or stale timestamp | 401, no change |
| Manifest unreachable or invalid | keep the last good copy, alert, block new publishes after `max-age` plus grace ([3.5](03-discover.md#35-validation-and-connection-creation-by-the-host)); live flows keep running |

- **[FCP-REL-020]** _(host · core)_ A host MUST implement the failure behaviours of the table in section 10.6.
- **[FCP-REL-021]** _(host · core)_ A host SHOULD alert the connection owner when outputs fail validation or undeclared outcomes arrive, because both mean the system broke its contract.

## 10.7 Overload and concurrency

- **[FCP-REL-022]** _(system · core)_ An overloaded system SHOULD answer `rate_limited` (429) or `unavailable` (503) with `Retry-After` rather than hold calls past their deadline.
- **[FCP-REL-023]** _(host · core)_ A host SHOULD cap concurrent calls per connection and per tenant, and queue or shed the excess.

## 10.8 Observability

- **[FCP-REL-024]** _(host · core)_ A host MUST send a W3C `traceparent` header on every call, and SHOULD send `tracestate` when it has one.
- **[FCP-REL-025]** _(system · core)_ A system SHOULD carry the trace context of the originating call on its resume deliveries, and as the CloudEvents `traceparent` attribute on events it can attribute to a call.
- **[FCP-REL-026]** _(host · core)_ A host SHOULD record, per call, the latency, outcome or problem type, attempt count and Idempotency-Key, and show per-action error rates and latency to the connection owner.
