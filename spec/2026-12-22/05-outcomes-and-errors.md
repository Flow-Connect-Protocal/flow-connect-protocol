# 5. Outcomes and errors

This chapter holds the core idea of FCP. Each action declares a closed list of outcomes: every way it can end that a flow author might want to draw as a separate path, each with its own typed output. Technical failures are something else: a short closed list of problem types owned by this specification. A host never has to interpret free text or guess an exit.

## 5.1 The determinism rule

Anything a flow author would want to draw as a separate path is a declared outcome, returned with HTTP 200 (or 202 when pending). HTTP error statuses are reserved for technical problems. "Account not found", "declined" and "slot taken" are outcomes, not 404, 402 or 409.

- **[FCP-OUT-001]** _(system · core)_ A system MUST express every result a flow author could want to branch on as a declared outcome, and MUST NOT signal a declared result with an HTTP error status.

## 5.2 Declaring outcomes

| Member | Required | Meaning |
|---|---|---|
| `name` | yes | Identifier, unique in the action; never `error` or `timeout`. |
| `class` | yes | `success`, `negative` or `pending` (5.3). |
| `title`, `description` | `title` yes | Language maps; the label of the exit. |
| `output` | yes | JSON Schema of the output for this outcome; root type object. |
| `optional` | no | `true` if authors may leave the exit unwired (5.5). Default `false`. |
| `resolves_to` | pending only | Final outcomes this pending outcome can end in ([chapter 6](06-resume.md)). |
| `per_item_of` | no | JSON Pointer into the input to an array: one exit per item (5.6). |
| `enabled_by` | no | JSON Pointer into the input to a boolean: the outcome exists only when it is true (5.6). |

```json
{
  "name": "slot_taken",
  "class": "negative",
  "title": { "en": "Slot no longer free", "cy": "Nid yw'r amser ar gael mwyach" },
  "output": {
    "type": "object",
    "required": ["alternatives"],
    "properties": {
      "alternatives": {
        "type": "array",
        "maxItems": 3,
        "items": {
          "type": "object",
          "required": ["slot_id", "starts_at"],
          "properties": { "slot_id": { "type": "string" }, "starts_at": { "type": "string", "format": "date-time" } }
        }
      }
    }
  }
}
```

Every action declares at least one outcome; outcome names are unique within the action and are never `error` or `timeout`, which are reserved exits (manifest check M9, [3.7](03-discover.md#37-manifest-checks)).

### Actions that read a state

Many actions read the state of something: a bill, an order, a ride, an application. Two shapes work, and the choice depends on what flows do with the answer:

- **One outcome per state** when a flow acts differently in each state: offers to cancel a ride that is still searching, shows the driver of one that is assigned. Each outcome carries the output its state needs, and states that lead to the same place share a next step ([FCP-OUT-016](#54-rendering-an-action-as-a-step)). A state that is rarely returned and that most flows need not handle can be declared `optional` (5.5): authors may leave its exit unwired, and the host routes it to its flow-level handler.
- **One success outcome with a `status` member** when a flow only reports the state: says it, shows it or stores it. The output's `status` is an `enum` of every state, and an author who does want to branch on it uses the host's own condition or switch step on that member. The determinism rule still holds: the action's result is that the state was read, and the state is data in its output, like an amount or a date.

In the Tanzanian water-utility example, `get_bill` reports `status` `current` or `overdue` in its `found` output and declares the rarely seen `account_closed` as an optional outcome.

Either way, list every state in the first revision. A new outcome that is not `optional`, and a new value in an output enum that flows branch on, each need a new revision; a new `optional` outcome does not ([11.2](11-versioning-and-extensions.md#112-revisions)).

## 5.3 Outcome classes and reserved exits

| Class | Produced by | Wire | Host behaviour | Examples |
|---|---|---|---|---|
| `success` | system | 200 | follow the exit, map the output | `booked`, `found`, `approved` |
| `negative` | system | 200 | follow the exit; never retried | `slot_taken`, `declined`, `account_not_found` |
| `pending` | system | 202 | wait for a final outcome from `resolves_to` ([chapter 6](06-resume.md)) | `under_review` |
| `error` (reserved exit) | host | problem, invalid result, exhausted retries | retry only if retryable, then take `error` with the problem type | `rate_limited`, `effect_unknown` |
| `timeout` (reserved exit) | host | deadline or wait expiry passed | take `timeout` | — |

- **[FCP-OUT-002]** _(system · core)_ The `outcome` of a result MUST name an outcome that the requested revision declares and that is enabled for the request's input.
- **[FCP-OUT-003]** _(system · core)_ The `output` of a result MUST validate against the output schema of its outcome.
- **[FCP-OUT-004]** _(system · async)_ A pending outcome MUST declare `resolves_to`, a non-empty list of success or negative outcomes of the same action, and no other outcome may declare `resolves_to`; a system MUST NOT add `resolves_to` to a success or negative outcome.
- **[FCP-OUT-005]** _(system · async)_ An action whose latency class is `deferred`, meaning its final outcome can take hours or days ([2.10](02-data-model.md#210-latency-classes)), MUST declare a pending outcome.

## 5.4 Rendering an action as a step

A host turns an action into a step. The step's form comes from `input`; its exits are the action's **effective outcomes** plus `error` and `timeout`. Effective outcomes are computed when the flow is designed:

- an outcome with `per_item_of` becomes one exit per item the author configured;
- an outcome with `enabled_by` is present only when the author set that flag to `true`;
- a pending outcome is not an exit of its own when the step holds until the final outcome ([6.8](06-resume.md#68-how-a-step-waits)); its `resolves_to` outcomes are.

- **[FCP-OUT-006]** _(host · core)_ A host MUST render every action as a step whose exits are its effective outcomes plus the reserved exits `error` and `timeout`.
- **[FCP-OUT-007]** _(host · core)_ A host MUST NOT allow a flow version to be published while the exit of a non-optional effective outcome is unwired.

An action that declares one outcome per state often has several exits that lead to the same place.

- **[FCP-OUT-016]** _(host · core)_ A host SHOULD let an author connect the exits of several outcomes of one step to the same next step.

## 5.5 Optional outcomes

An optional outcome is one the system rarely returns and an author may reasonably choose not to handle, such as `not_registered`. If it arrives unwired, the host routes it to its own flow-level handler for that outcome's class, as it would any unhandled path. What that handler does (end the run, hand over to a person, send a generic message) is host behaviour.

- **[FCP-OUT-008]** _(host · core)_ A host MUST route an optional outcome whose exit is unwired to a flow-level handler for the outcome's class, and MUST document that behaviour.

## 5.6 Dynamic outcomes

Some exits depend on how the author configured the step. Two declarations cover them without code:

**`per_item_of`** points into the input to an array the author fills in. The outcome becomes one exit per item. Items are strings, or objects with a string `id`. The result names the selected item in `item`.

```json
"input": { "type": "object", "properties": { "stores": { "type": "array", "items": { "type": "string" } } } },
"outcomes": [ { "name": "available_at", "class": "success", "per_item_of": "/stores", "output": { "...": "" } } ]
```

```json
{ "outcome": "available_at", "item": "jkt-senayan", "output": { "store_id": "jkt-senayan", "quantity_available": 14, "price": { "amount_minor": 7850000, "currency": "IDR" } } }
```

**`enabled_by`** points into the input to a boolean. The outcome exists only when the author sets that boolean to `true` (or leaves it absent when its schema `default` is `true`). In the water-utility example, `known_outage` exists only when `check_known_outages` is on.

Both pointers are manifest checks (M10, [3.7](03-discover.md#37-manifest-checks)); `per_item_of` never appears on a pending outcome.

- **[FCP-OUT-009]** _(system · core)_ A result whose outcome declares `per_item_of` MUST include `item`, set to the key of one item of that array in the request: the string itself, or the object's `id`.
- **[FCP-OUT-010]** _(system · core)_ A system MUST NOT return an outcome declared with `enabled_by` unless the member it points to is `true` in the request, or absent with a schema `default` of `true`.
- **[FCP-OUT-011]** _(host · core)_ A host MUST treat input members referenced by `per_item_of` or `enabled_by` as static, requiring literal values at design time.

## 5.7 Processing a result

The host checks every result in a fixed order, and follows an exit only when every check passes:

1. The HTTP status is 200, 202 or an error status. Anything else is `invalid_response`.
2. For 200 and 202: the body is a result (`result.schema.json`). Otherwise `invalid_response`.
3. The `outcome` is declared by the pinned revision and is effective for this step, including `item` for per-item outcomes. Otherwise `undeclared_outcome`.
4. The class matches the status: success or negative with 200, pending with 202. Otherwise `invalid_response`.
5. The `output` validates against the outcome's schema. Otherwise `invalid_response`.
6. Map output members into variables, then follow the exit (or, for pending, start the wait of [chapter 6](06-resume.md)).

- **[FCP-OUT-012]** _(host · core)_ A host MUST apply the checks of section 5.7, in order, to every result before following any exit.
- **[FCP-OUT-013]** _(host · core)_ A host MUST NOT guess an exit: a result that fails a check MUST take the `error` exit with `undeclared_outcome` or `invalid_response`, and MUST NOT be retried.
- **[FCP-OUT-014]** _(host · core)_ A host MUST map output members into flow variables only through JSON Pointers ([RFC 6901](https://www.rfc-editor.org/rfc/rfc6901)) into the validated output.
- **[FCP-OUT-015]** _(host · core)_ On the `error` exit a host MUST make the problem type's short name available to the flow, and on the `timeout` exit of an action that is not read-only it MUST indicate that the effect may have happened.

## 5.8 Technical problems

Technical problems are reported as RFC 9457 problem details, `Content-Type: application/problem+json`, with a `type` from a closed list. Each type fixes the HTTP status and whether retrying can help. [Appendix A](appendix-a-problem-types.md) lists them in full; the base URI is `https://flowconnectprotocol.org/problems/`.

| Type | Status | Retryable |
|---|---|---|
| `invalid_input` | 400 | no |
| `unauthorized` | 401 | no |
| `forbidden` | 403 | no |
| `quota_exceeded` | 403 | no |
| `unknown_action` | 404 | no |
| `unknown_revision` | 404 | no |
| `in_flight` | 409 | yes |
| `gone` | 410 | no |
| `idempotency_mismatch` | 422 | no |
| `rate_limited` | 429 | yes |
| `unsupported_version` | 400 | no |
| `partial_failure` | 500 | no |
| `unavailable` | 503 | yes |

```http
HTTP/1.1 503 Service Unavailable
Retry-After: 2
Content-Type: application/problem+json

{
  "type": "https://flowconnectprotocol.org/problems/unavailable",
  "title": "Billing database is in maintenance",
  "status": 503,
  "retryable": true
}
```

- **[FCP-ERR-001]** _(system · core)_ A system MUST report each technical problem as `application/problem+json` with a body that validates against `problem.schema.json`, whose `type` is one of the system problem types of Appendix A, and with the HTTP status Appendix A fixes for that type.
- **[FCP-ERR-002]** _(system · core)_ A system MUST send `Retry-After` with `rate_limited` and `unavailable`.
- **[FCP-ERR-003]** _(system · core)_ `unsupported_version` MUST list `supported_versions`, `unknown_revision` MUST list in `supported_revisions` every revision of the action that the system serves, and `partial_failure` MUST list in `not_undone` every effect that happened and was not undone.
- **[FCP-ERR-004]** _(system · core)_ `invalid_input` SHOULD list `errors`, each with a JSON Pointer to the offending input member.
- **[FCP-ERR-005]** _(system · core)_ A system MUST report an unexpected internal failure as `unavailable` only when a retry with the same Idempotency-Key is safe because no effect of the request remains, and MUST report it as `partial_failure` when an effect may have been partly applied.

Because a retryable problem is never stored against the Idempotency-Key ([10.2](10-reliability.md#102-idempotency)), the retry runs the request again. That is why `unavailable` is reserved for failures that left nothing behind.

## 5.9 Responses a host does not recognise

Frameworks and proxies sometimes answer before the system's FCP code runs. A response carries a **recognised problem body** when all of these hold:

- its status is 4xx or 5xx and its `Content-Type` is `application/problem+json`;
- its body validates against `problem.schema.json`;
- its `type` is one of the system problem types of [Appendix A](appendix-a-problem-types.md#a2-types-a-system-sends), and its `status` member equals the HTTP status.

A host acts on a recognised problem by its `type` and `retryable`. A 200 or 202 response is checked as a result ([5.7](#57-processing-a-result)). Every other response is mapped by its status alone, whatever its body says:

| Response | Treated as | Retryable |
|---|---|---|
| 408, or any 5xx, without a recognised problem body | `unavailable` | yes |
| 429 without a recognised problem body | `rate_limited` | yes |
| Any other status (1xx, any 2xx other than 200 and 202, 3xx, any other 4xx) without a recognised problem body | `invalid_response` | no |
| Transport failure (DNS, connect, TLS, reset, no complete response) | `unavailable` | yes |

- **[FCP-ERR-006]** _(host · core)_ A host MUST handle a response that is neither a result (section 5.7) nor a recognised problem body (section 5.9) as the table of section 5.9 specifies.
- **[FCP-ERR-007]** _(host · core)_ On `unauthorized` from a system it reaches with `oauth2_client_credentials`, a host MAY obtain a new access token and retry once with the same Idempotency-Key.
- **[FCP-ERR-008]** _(host · core)_ A host MUST expose host-side problem types only on the `error` exit and MUST NOT send them to a system.
