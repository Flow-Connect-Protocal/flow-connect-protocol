# Appendix A. Problem types

_The rules that govern these types are in [chapter 5](05-outcomes-and-errors.md#58-technical-problems); this appendix is the reference table they point to._

Every problem type URI is the base `https://flowconnectprotocol.org/problems/` followed by the short name. The list is closed: a new type needs a new protocol version. `problem.schema.json` enforces the status and `retryable` value of each type.

## A.1 Problem members

| Member | Required | Meaning |
|---|---|---|
| `type` | yes | The type URI. |
| `title` | yes | Short human summary. For operators, not for the people a flow talks to. |
| `status` | for system types | The HTTP status, repeated. |
| `retryable` | yes | Whether the same request, with the same Idempotency-Key, may succeed later. |
| `detail` | no | Human explanation of this occurrence. |
| `instance` | no | URI identifying this occurrence, for support. |
| `errors` | no | `invalid_input`: list of `{ pointer, detail }` with JSON Pointers into the input. |
| `supported_versions` | `unsupported_version` | Protocol versions the system supports. |
| `supported_revisions` | no | `unknown_revision`: current revisions of the action. |
| `not_undone` | `partial_failure` | List of `{ effect, description, ref? }`: effects that happened and were not undone. |
| `ext` | no | Extension data. |

Problem text is never shown to the people a flow talks with as-is; the flow decides what to say on its `error` exit.

## A.2 Types a system sends

| Short name | Status | Retryable | When |
|---|---|---|---|
| `invalid_input` | 400 | no | `input` does not validate; a non-read action was called without `Idempotency-Key`; an options request names an unknown field; an invalid `test_outcome`; a host sent a resume or event body that fails validation. |
| `unsupported_version` | 400 | no | `FCP-Version` is missing or not supported. Carries `supported_versions`. |
| `unauthorized` | 401 | no | Credentials or signature missing, invalid or expired. |
| `forbidden` | 403 | no | Valid credentials that may not use this action, or test-only credentials used live. |
| `quota_exceeded` | 403 | no | A contractual quota (per day, month or plan) is used up. Waiting a few seconds will not help; compare `rate_limited`. |
| `unknown_action` | 404 | no | No such action id. |
| `unknown_revision` | 404 | no | The action exists but not at this revision, for example after its sunset. May carry `supported_revisions`. |
| `in_flight` | 409 | yes | A request with the same Idempotency-Key is still being processed. |
| `gone` | 410 | no | The operation, subscription or resume token is unknown, expired, cancelled or already used. |
| `idempotency_mismatch` | 422 | no | The Idempotency-Key was used before with a different request. |
| `rate_limited` | 429 | yes | Too many requests; retry after `Retry-After`. |
| `partial_failure` | 500 | no | The call failed after some effects happened and could not be undone. Carries `not_undone`. |
| `unavailable` | 503 | yes | Temporary failure; retry after `Retry-After` with the same Idempotency-Key. |

The same types are used where a host answers a system (resume and event deliveries): `invalid_input`, `unauthorized` and `gone`.

```json
{
  "type": "https://flowconnectprotocol.org/problems/partial_failure",
  "title": "Pickup booked but the label could not be issued",
  "status": 500,
  "retryable": false,
  "detail": "The courier pickup was booked; issuing the shipping label failed and the pickup was not cancelled.",
  "not_undone": [
    { "effect": "writes", "description": "Courier pickup booked for 2027-04-15 between 10:00 and 14:00.", "ref": "PU-77120" }
  ]
}
```

## A.3 Types only a host produces

A host reports these on a step's `error` exit. A system never sends them, and a host never sends them on the wire ([FCP-ERR-001](05-outcomes-and-errors.md#58-technical-problems), [FCP-ERR-008](05-outcomes-and-errors.md#59-responses-a-host-does-not-recognise)).

| Short name | When |
|---|---|
| `invalid_response` | The answer is not a valid result or problem, the class does not match the status, or the output fails its outcome's schema. |
| `undeclared_outcome` | The outcome is not declared by the pinned revision or is not effective for the step. |
| `response_too_large` | The body exceeds what the host accepts (at least 64 KiB). |
| `effect_unknown` | Transport failures exhausted the retries of an action that is not read-only; the effect may or may not have happened. |
| `destination_blocked` | Egress controls refused the destination ([9.3](09-security.md#93-egress-controls)). |

Timeouts are not a problem type: they take the reserved `timeout` exit.

## A.4 Choosing between an outcome and a problem

| Situation | Answer |
|---|---|
| The thing asked for does not exist (account, order, patient) | A declared negative outcome, such as `account_not_found` |
| The request is well-formed but the business says no (declined, slot taken, too late) | A declared negative outcome |
| The answer will take minutes or days | A declared pending outcome |
| The input does not match the schema | `invalid_input` |
| The caller may not do this | `unauthorized`, `forbidden` |
| The system is down or overloaded | `unavailable`, `rate_limited` |
| Something broke halfway through | `partial_failure` |
