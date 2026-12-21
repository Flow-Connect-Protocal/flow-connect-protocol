# 6. Resume

Some actions cannot finish while the host waits: a loan needs an underwriter, a consent request waits for a person to answer on their phone. Such an action declares a **pending** outcome. The system answers the call at once with HTTP 202, the pending outcome and an **operation**; the final outcome arrives later, by poll or by push. Hosts implement both, because hosts are few and systems are many; systems always support polling and are encouraged to push.

```mermaid
sequenceDiagram
    participant H as Host
    participant S as System
    H->>S: POST /actions/submit_loan_application {…, resume: {url, token, expires_at}}
    S-->>H: 202 {outcome: "under_review", output, operation: {id, status_url, poll_after_s, expires_at}}
    Note over H: Run waits (durably)
    H->>S: GET {status_url}
    S-->>H: 202 Retry-After: 3600 {outcome: "under_review", …}
    Note over S: Underwriter decides
    S->>H: POST {resume.url} {token, operation_id, outcome: "approved", output} (signed)
    H-->>S: 200
    Note over H: Run continues on the "approved" exit
```

This chapter belongs to the `async` level.

## 6.1 The pending result

```json
{
  "outcome": "under_review",
  "output": { "application_ref": "LN-2027-004113", "decision_expected_by": "2027-04-30T20:00:00Z" },
  "operation": {
    "id": "op_7Hq2Lm",
    "status_url": "https://api.coop-lender.example/fcp/operations/op_7Hq2Lm",
    "poll_after_s": 3600,
    "expires_at": "2027-05-03T12:00:00Z"
  }
}
```

| `operation` member | Meaning |
|---|---|
| `id` | The system's identifier of the operation. |
| `status_url` | Where the host polls; same origin as `base_url`. |
| `poll_after_s` | Seconds before the first poll. |
| `expires_at` | When the system will stop working on the operation without a final outcome. |

- **[FCP-RES-001]** _(system · async)_ A system that declares any pending outcome MUST list `async` in its `capabilities`.
- **[FCP-RES-002]** _(system · async)_ A pending result MUST include `operation` with `id`, `status_url`, `poll_after_s` and `expires_at`.
- **[FCP-RES-003]** _(system · async)_ When a system cannot reach a final outcome within `context.deadline_ms` for an action that declares a pending outcome, it MUST return the pending result before the deadline.
- **[FCP-RES-004]** _(system · async)_ `status_url` MUST be an https URL with the same origin as `base_url`.

## 6.2 The resume target

When it calls an action that declares a pending outcome, the host includes a resume target minted for this wait:

```json
"resume": {
  "url": "https://hooks.flowbuilder.example/fcp/resume/conn_hz01",
  "token": "rt_kQ8vN3c0Zx1u7bJm2YtE5w",
  "expires_at": "2027-05-03T12:00:00Z"
}
```

Retries of the same visit carry the same resume target: the token belongs to the wait, not to an HTTP attempt.

- **[FCP-RES-005]** _(host · async)_ A host MUST include `resume` in every call to an action that declares a pending outcome.
- **[FCP-RES-006]** _(host · async)_ A host MUST mint a new resume token for every wait, with at least 128 bits of entropy, bound to the tenant, connection, run, step and visit, valid for one final result only, expiring with the wait, and never accepted as a credential for anything else.
- **[FCP-RES-007]** _(host · async)_ `resume.url` MUST be an https endpoint of the host dedicated to the connection.
- **[FCP-RES-008]** _(system · async)_ A system MUST return `resume.token` exactly as received and MUST NOT use it for any other purpose.

## 6.3 Polling

`GET {status_url}` answers with the same envelopes as the call:

| State | Status | Body |
|---|---|---|
| Still pending | 202, with `Retry-After` | The pending result (`operation-status.schema.json#/$defs/pending`) |
| Final | 200 | `{ "operation_id", "outcome", "output", "item"? }` (`operation-status.schema.json#/$defs/final`) |
| Unknown, cancelled, or expired with no final outcome | 410 | Problem `gone` |

The final poll body carries exactly the outcome and output of the resume push, so poll and push are interchangeable and the first final result the host accepts wins.

A host checks a final poll answer as it checks a pushed one (6.4). A 410 means the operation will never have a final outcome: before the wait's expiry the host ends the wait on the `error` exit with the problem type `gone`; at the expiry it takes the `timeout` exit as usual (6.7). A poll answered with a retryable problem, or not answered at all, changes nothing: the host polls again later, and the wait still ends at its expiry.

- **[FCP-RES-009]** _(system · async)_ While an operation is pending, `GET {status_url}` MUST answer 202 with `Retry-After` and the pending result.
- **[FCP-RES-010]** _(system · async)_ Once an operation has a final outcome, `GET {status_url}` MUST answer 200 with the final envelope, whose `outcome` is one of the pending outcome's `resolves_to` and whose `output` validates against that outcome's schema.
- **[FCP-RES-011]** _(system · async)_ Once an operation has a final outcome, every later poll answer and push for it MUST carry the same outcome and output.
- **[FCP-RES-012]** _(system · async)_ A system SHOULD keep answering `GET {status_url}` with the final envelope until at least 24 hours after `expires_at`.
- **[FCP-RES-013]** _(system · async)_ For an operation that is unknown, cancelled, or expired without a final outcome, `GET {status_url}` MUST answer 410 with the problem `gone`.
- **[FCP-RES-014]** _(host · async)_ A host MUST support polling `status_url` and, except for the polls at the wait's expiry (section 6.7) and after a cancel answered 410 (FCP-RES-036), MUST NOT poll before `poll_after_s`, or the latest `Retry-After`, has elapsed.
- **[FCP-RES-033]** _(host · async)_ When `GET {status_url}` answers 410 `gone` before the wait has reached its expiry, a host MUST end the wait on the `error` exit with the problem type `gone`.

## 6.4 Push

When the final outcome exists, the system POSTs it to `resume.url`, signed with the connection's signing secret under Standard Webhooks ([9.7](09-security.md#97-signing-system-to-host-messages)).

```http
POST /fcp/resume/conn_hz01 HTTP/1.1
Host: hooks.flowbuilder.example
Content-Type: application/json
FCP-Version: 2026-12-22
webhook-id: msg_2QxW9d
webhook-timestamp: 1808936400
webhook-signature: v1,<base64 HMAC-SHA256 of "msg_2QxW9d.1808936400.<body>">

{
  "token": "rt_kQ8vN3c0Zx1u7bJm2YtE5w",
  "operation_id": "op_7Hq2Lm",
  "outcome": "approved",
  "output": {
    "contract_id": "CT-55901",
    "amount": { "amount_minor": 500000, "currency": "BRL" },
    "monthly_installment": { "amount_minor": 45210, "currency": "BRL" },
    "first_due": "2027-06-01"
  }
}
```

How the host answers, checking in the order of the table and stopping at the first row that applies. The signature comes first, so a sender that cannot sign learns nothing about tokens or waits:

| Order | Situation | Reply | Effect on the run |
|---|---|---|---|
| 1 | Missing or invalid signature, or timestamp more than 5 minutes off | 401 `unauthorized` | none |
| 2 | Token unknown, cancelled, expired (6.7) before any result was accepted, or already used by a different result | 410 `gone` | none |
| 3 | A repeat of the result already accepted (by push or poll) | 200 | none |
| 4 | Body fails `resume-request.schema.json#/$defs/final` | 400 `invalid_input` | the wait ends on the `error` exit with `invalid_response` |
| 5 | Outcome not in the pending outcome's `resolves_to` | 400 `invalid_input` | the wait ends on the `error` exit with `undeclared_outcome` |
| 6 | Output fails the outcome's output schema | 400 `invalid_input` | the wait ends on the `error` exit with `invalid_response` |
| 7 | First valid final result for the wait | 200 | the run continues on that outcome's exit |

The reply to the system is always one of the system problem types of [Appendix A](appendix-a-problem-types.md#a2-types-a-system-sends); `invalid_response` and `undeclared_outcome` are host-side types that only the flow sees ([FCP-ERR-008](05-outcomes-and-errors.md#59-responses-a-host-does-not-recognise)).

- **[FCP-RES-015]** _(system · async)_ When a call carried `resume`, a system SHOULD POST the final envelope to `resume.url` as soon as the final outcome exists.
- **[FCP-RES-016]** _(system · async)_ A resume POST MUST carry `FCP-Version`, `Content-Type: application/json`, a Standard Webhooks signature, and a body that validates against `resume-request.schema.json#/$defs/final`.
- **[FCP-RES-017]** _(system · async)_ A system MUST NOT send a resume after `resume.expires_at`, as extended by heartbeats the host granted.
- **[FCP-RES-018]** _(system · async)_ Retries of one resume delivery MUST reuse its `webhook-id`, and a system MUST stop retrying on any 2xx, 400, 401, 403, 404 or 410 reply, and no later than 72 hours after the first attempt.
- **[FCP-RES-019]** _(system · async)_ On a 410 reply a system SHOULD record that its final result was not used, and compensate where its domain requires.
- **[FCP-RES-020]** _(host · async)_ A host MUST accept resume POSTs at `resume.url` and answer them as the table of section 6.4 specifies.
- **[FCP-RES-021]** _(host · async)_ The first final result a host accepts for a wait, by poll or by push, MUST decide the exit; later results MUST NOT change the run.
- **[FCP-RES-032]** _(host · async)_ A host MUST check every final result it receives for a wait, by poll or by push, in this order: the envelope validates against its schema (`operation-status.schema.json#/$defs/final` for a poll, `resume-request.schema.json#/$defs/final` for a push), the outcome is in the pending outcome's `resolves_to`, and the output validates against that outcome's schema; when a check fails it MUST end the wait on the `error` exit with `undeclared_outcome` for the second check and `invalid_response` for the others, and MUST answer such a push with 400 `invalid_input`.

## 6.5 Heartbeat

A system that needs longer than planned may ask the host to extend the wait. The host grants an extension up to its own maximum wait and says what it granted.

```json
{ "token": "rt_kQ8vN3c0Zx1u7bJm2YtE5w", "operation_id": "op_7Hq2Lm", "extend_until": "2027-05-05T12:00:00Z" }
```

The host answers 200 with `{ "expires_at": "2027-05-05T12:00:00Z" }` (`resume-request.schema.json#/$defs/heartbeatAck`). It checks a heartbeat as it checks a resume, signature first: 401 `unauthorized` when the signature or timestamp fails, 410 `gone` when the token is unknown, expired, cancelled or already used for a final result. A 410 tells the system that the host no longer waits: a final result it reaches later is unused, as when a resume is answered 410 ([FCP-RES-019](#64-push)).

- **[FCP-RES-022]** _(system · async)_ A system MAY send heartbeats to `resume.url`, signed like a resume, with a body that validates against `resume-request.schema.json#/$defs/heartbeat`.
- **[FCP-RES-023]** _(host · async)_ A host MUST answer a valid heartbeat with 200 and the expiry it granted, which MUST NOT exceed the host's maximum wait.
- **[FCP-RES-034]** _(host · async)_ A host MUST answer a heartbeat whose signature or timestamp fails verification with 401 `unauthorized`, and one whose token is unknown, expired, cancelled or already used for a final result with 410 `gone`, checking the signature first and changing nothing in either case.

## 6.6 Cancel

When a run stops waiting (the person hung up, an author ended the run, the wait reached its expiry), the host cancels the operation with `DELETE {status_url}`. A cancel never undoes a result: once an operation has a final outcome, that outcome stands.

| Answer | Meaning | What the host does |
|---|---|---|
| 204 | The system cancelled the operation and will deliver no resume. | Ends the wait as planned: at the expiry, the `timeout` exit (6.7). |
| 405 | The system does not support cancellation. | The same. A later push for the wait is answered 410 (6.4). |
| 410 `gone` | The operation already has a final result, which the system keeps. | Polls `status_url` at once. If the run is still at the step, it follows the final outcome's exit instead of `timeout`; if the run has already left the step, it records the result in its audit log. |

A run that has already left the step does not go back to it. A later push for that wait is answered 410 (row 2 of the table in 6.4), which tells the system that its result was not used ([FCP-RES-019](#64-push)).

- **[FCP-RES-024]** _(host · async)_ A host SHOULD send `DELETE {status_url}` when a run stops waiting for an operation before it has a final result.
- **[FCP-RES-025]** _(system · async)_ A system MAY support cancellation of a pending operation, answering `DELETE {status_url}` with 204.
- **[FCP-RES-026]** _(system · async)_ A system that does not support cancellation MUST answer `DELETE {status_url}` for a pending operation with 405, and after a cancellation it accepted MUST NOT deliver a resume for that operation.
- **[FCP-RES-035]** _(system · async)_ After an operation has reached a final result, a system MUST answer `DELETE {status_url}` with 410 and the problem `gone`, MUST NOT undo or change that result, and MUST keep answering `GET {status_url}` with the same final envelope at least until the operation's `expires_at`.
- **[FCP-RES-036]** _(host · async)_ When `DELETE {status_url}` answers 410, a host MUST poll `status_url` at once, without waiting for `Retry-After`; when the poll returns a final result and the run is still at the step, the host MUST check it as FCP-RES-032 requires and follow its outcome's exit instead of `timeout`, and when the run has already left the step it MUST record the result in its audit log without changing the run.

FCP-RES-012 recommends keeping the final envelope for 24 hours after `expires_at`, which also serves a cancel sent at the wait's expiry.

## 6.7 Expiry and timeout

The wait's expiry is the earlier of `resume.expires_at` and `operation.expires_at`, moved later by any heartbeat the host granted. When it arrives, the host ends the wait in this order:

1. It polls `status_url` once more (FCP-RES-029). A final result is checked (FCP-RES-032) and decides the exit; a 410 `gone` leads to the `timeout` exit (6.3).
2. If the operation is still pending, or the poll got no usable answer, it sends `DELETE {status_url}` (FCP-RES-024).
3. On 204 or 405, or no usable answer, it takes the `timeout` exit.
4. On 410, the operation reached a final result after the last poll. The host polls once more and follows the final outcome's exit ([FCP-RES-036](#66-cancel)); if that poll returns no final result, it takes the `timeout` exit.

The wait ends when this sequence ends. Until then a valid push for the wait is still the first final result (row 7 of the table in 6.4), and it ends the sequence.

- **[FCP-RES-027]** _(host · async)_ A host MUST store waits and their timers durably, so that a restart neither loses a wait nor skips its expiry.
- **[FCP-RES-028]** _(host · async)_ A host MUST take the `timeout` exit when a wait reaches its expiry without a final result.
- **[FCP-RES-029]** _(host · async)_ A host SHOULD poll `status_url` once more before taking the `timeout` exit.

## 6.8 How a step waits

By default a step **holds** on a pending result: the run parks, the step's exits are the outcomes in `resolves_to` plus `error` and `timeout`, and the pending outcome's output is available to later steps. A host may instead let authors wire the pending outcome as an exit (to say "we will get back to you") and collect the final outcome in a later "await" step bound to the same operation.

- **[FCP-RES-030]** _(host · async)_ A host MUST support holding a step on a pending result until a final outcome or the expiry, with the pending outcome's `resolves_to` outcomes as the step's exits.
- **[FCP-RES-031]** _(host · async)_ A host MAY let authors wire the pending outcome as an exit and await the final outcome in a later step, provided every `resolves_to` outcome is wired in that later step.
