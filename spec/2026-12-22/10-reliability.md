# 10. Reliability

Networks fail, systems restart and hosts retry. This chapter makes those events predictable: every call can be retried safely, retries follow one policy, deadlines are explicit, and every failure has a defined exit.

## 10.1 Delivery assumptions

Every engine studied for FCP delivers at least once; none promises exactly once. FCP states this plainly and makes duplicates harmless.

- **[FCP-REL-001]** _(both · core)_ Both roles MUST assume at-least-once delivery of calls, resumes and events, and receivers MUST deduplicate them by Idempotency-Key, `webhook-id`, or event `source` and `id`.

## 10.2 Idempotency

FCP uses the `Idempotency-Key` header field defined by the IETF HTTPAPI working group, with the semantics of that specification: one key per logical request, the first final response stored and replayed, 409 while the first request is in flight, 422 when the key is reused for a different request.

A **final response** is one that a retry could not improve on:

| Stored and replayed | Not stored; the key stays usable |
|---|---|
| A result: HTTP 200 with a success or negative outcome, or HTTP 202 with a pending result | A problem whose `retryable` is `true`: `in_flight`, `rate_limited`, `unavailable` |
| A problem whose `retryable` is `false`, answered after the checks of step 1 of [4.2](04-call.md#42-what-a-system-does-with-a-call) | The problems of step 1 of 4.2 (`unsupported_version`, `unauthorized`, `forbidden`, `unknown_action`, `unknown_revision`), answered before the key is looked at |
| | Anything the system never sent: a transport failure, or a proxy's answer |

So a retry after `unavailable` runs the request again, and may succeed, as [Appendix A](appendix-a-problem-types.md#a1-problem-members) promises. This is safe because a system answers `unavailable` only when no effect of the request remains, and `partial_failure`, which is stored, otherwise ([FCP-ERR-005](05-outcomes-and-errors.md#58-technical-problems)). A host that refreshes an OAuth token after `unauthorized` can likewise retry with the same key ([FCP-ERR-007](05-outcomes-and-errors.md#59-responses-a-host-does-not-recognise)).

The key identifies one **visit** of one step. It is identical for every attempt of that visit and different for every other visit, including later passes through the same step in a loop.

```http
Idempotency-Key: "7rWQe9bS1xk0tqGhM3yP2a"
```

A recommended derivation: the first 22 characters of base64url(SHA-256(connection id + "\n" + `run_id` + "\n" + `step_id` + "\n" + `visit`)).

- **[FCP-REL-002]** _(host · core)_ A host MUST send an `Idempotency-Key` header on every call, as a structured-field string ([RFC 9651](https://www.rfc-editor.org/rfc/rfc9651)) holding 1 to 255 characters between its quotes, each a printable ASCII character other than `"` and `\`, so that the key needs no escaping.
- **[FCP-REL-003]** _(host · core)_ The key MUST be derived deterministically from the connection, `run_id`, `step_id` and `visit`, so that it is identical for every attempt of one visit and different for every other visit.
- **[FCP-REL-004]** _(host · core)_ The key MUST NOT contain or reveal secrets or personal data.
- **[FCP-REL-005]** _(system · core)_ For every action that is not read-only, a system MUST store the first final response (status and body, as defined in section 10.2) to each key, with a fingerprint of the request, for at least 24 hours, scoped to the account of the credential.
- **[FCP-REL-006]** _(system · core)_ The fingerprint MUST cover the action id, `revision` and `input`, and MUST NOT cover `context` or `resume`, which may differ between attempts.
- **[FCP-REL-007]** _(system · core)_ A request with a stored key and the same fingerprint MUST receive the stored response, and the effect MUST NOT happen again.
- **[FCP-REL-008]** _(system · core)_ A request whose key belongs to a request still being processed MUST receive `in_flight` (409), and a request whose key was stored with a different fingerprint MUST receive `idempotency_mismatch` (422).
- **[FCP-REL-009]** _(system · core)_ A system MUST answer `invalid_input` (400) to a call of an action that is not read-only when the call has no `Idempotency-Key`, or when its `Idempotency-Key` breaks the format of FCP-REL-002.
- **[FCP-REL-010]** _(system · core)_ A system MAY ignore `Idempotency-Key` on read-only actions.
- **[FCP-REL-027]** _(system · core)_ A system MUST NOT store against a key a problem whose `retryable` is `true` or a problem of step 1 of section 4.2, so that a later request with that key and the same fingerprint is processed as if the key had not been seen.

## 10.3 Retries

| Setting | Default |
|---|---|
| What is retried | transport failures, and problems with `retryable: true` |
| What is never retried | declared outcomes of any class; problems with `retryable: false`; `invalid_response`, `undeclared_outcome` |
| Backoff | exponential with full jitter: initial 1 s, factor 2, cap 30 s |
| Server hint | `Retry-After` always wins over the computed delay |
| Attempts on real-time channels | at most 3 in total, all within the deadline (FCP-REL-028) |

- **[FCP-REL-011]** _(host · core)_ A host MUST retry only transport failures and problems whose `retryable` is `true`, and MUST NOT retry a call that returned a declared outcome.
- **[FCP-REL-012]** _(host · core)_ Every retry of a call MUST carry the same `Idempotency-Key` and the same body, except for `context.deadline_ms`.
- **[FCP-REL-013]** _(host · core)_ A host MUST wait at least the `Retry-After` delay when a response gives one.
- **[FCP-REL-014]** _(host · core)_ Without `Retry-After`, a host SHOULD space retries with exponential backoff and full jitter, starting at 1 second, doubling, and capped at 30 seconds.
- **[FCP-REL-015]** _(host · core)_ A host MUST NOT start a retry that cannot complete before the step's deadline.
- **[FCP-REL-028]** _(host · realtime)_ On a real-time channel, a host MUST make at most 3 attempts of a call in total, the first included, all within the step's deadline.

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
| Poll answered 410 before the wait expires | `error` (`gone`) ([6.3](06-resume.md#63-polling)) |
| Cancel answered 410 | the operation already has a final result: poll at once and follow it, or only audit it if the run has left the step ([6.6](06-resume.md#66-cancel)) |
| Final result by poll or push that fails its checks | `error` (`undeclared_outcome` or `invalid_response`); a push is answered 400 ([6.4](06-resume.md#64-push)) |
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
