# The FCP step and the call executor

Design time (§2.4, §2.5, §5.4 to §5.6) and run time (§4, §5.7 to §5.9, §10) of FCP `2026-12-22`, host side.

## Contents

- [Data the step stores](#data-the-step-stores)
- [Form widgets from the input subset](#form-widgets-from-the-input-subset)
- [Effective outcomes](#effective-outcomes)
- [Output mapping](#output-mapping)
- [Publish gate](#publish-gate)
- [The executor](#the-executor)
- [Result checks](#result-checks)
- [Failure behaviour](#failure-behaviour)
- [Idempotency key derivation](#idempotency-key-derivation)

## Data the step stores

A saved FCP step needs only:

```json
{
  "type": "fcp.action",
  "connection": "conn_8f2k",
  "action": "buy_token",
  "revision": 1,
  "input": { "meter_number": "{{vars.meter}}", "amount": { "amount_minor": "{{vars.amount}}", "currency": "TZS" }, "payer_phone": "{{contact.phone}}" },
  "wait": "hold",
  "exits": { "token_issued": "send_token", "payment_failed": "say_failed", "payment_expired": "say_expired",
             "amount_too_low": "ask_amount", "error": "say_try_later", "timeout": "say_try_later" },
  "outputs": { "token": { "outcome": "token_issued", "pointer": "/token" } }
}
```

No URL, no credential (FCP-DISC-013). The revision is pinned (FCP-VER-010). Secrets entered for `x-fcp-secret` fields live in the vault, referenced from the step, never inline (FCP-DISC-007).

## Form widgets from the input subset

Render any schema made of the input subset (FCP-DISC-004). A reasonable mapping:

| Schema | Widget |
|---|---|
| `type: string` | text field (`minLength`, `maxLength`, `pattern` as validation) |
| `format: date`, `date-time` | date / date-time picker (values are RFC 3339) |
| `format: e164` | phone field producing `+` and digits |
| `format: email`, `uri` | text field with that validation |
| `type: integer` / `number` | number field (`minimum`, `maximum`, `exclusive*`, `multipleOf`) |
| `type: boolean` | switch |
| `enum` | select (values as labels) |
| `oneOf` of `{ const, title }` | select with the titles as labels |
| `type: object` with `properties` | group of fields; `required` marks mandatory ones |
| `type: array` | repeatable rows; `minItems`, `maxItems`, `uniqueItems` |
| `$ref` to shared `money` | amount + currency; convert to `amount_minor` with the currency's ISO 4217 minor unit |
| `default` | prefilled value |
| `deprecated: true` | shown, with a warning |
| `readOnly: true` | not editable |
| `x-fcp-secret: true` | vault field: never shown again, logged, echoed or templated (FCP-DISC-007) |
| `x-fcp-static: true` | literal value only, no templating (FCP-DISC-008) |
| `x-fcp-options` | picker filled from `POST {base_url}/options` if you implement `options`, else free entry validated against the schema (FCP-CONF-006) |
| `x-fcp-short-title` | label where space is tight (FCP-DISC-010) |

Members referenced by an outcome's `per_item_of` or `enabled_by` are static too (FCP-OUT-011): their values decide the exits, so they must be known at design time. Every other field may hold a template; resolve it before the call and validate the resolved input against the schema (FCP-CALL-004). A resolved input that fails validation is not sent: take the `error` exit with `invalid_input`, the same name the flow would see from the system.

Unknown `x-` keywords are ignored. Unknown formats are not assertions; known ones (`e164`, `date`, `date-time`, `uri`) are (FCP-DISC-005).

## Effective outcomes

Computed at design time, every time the author edits the step (§5.4):

```text
effective_exits(action, step):
    exits = []
    for o in action.outcomes:
        if o.enabled_by and not flag_on(step.input, o.enabled_by, action.input):
            continue                                   # present only when the author set the flag to true
        if o.class == "pending" and step.wait == "hold":
            continue                                   # its resolves_to outcomes are already exits
        if o.per_item_of:
            for item in value_at(step.input, o.per_item_of):
                exits.append(o.name + "[" + key(item) + "]")    # key = the string, or the object's id
        else:
            exits.append(o.name)
    return exits + ["error", "timeout"]                # FCP-OUT-006

flag_on(input, pointer, schema):
    v = value_at(input, pointer)
    return v == true or (v is absent and schema_at(schema, pointer).default == true)
```

- Show each exit with the outcome's `title`, class and whether it is optional.
- A pending outcome wired as its own exit is allowed only if a later "await" step bound to the same operation wires every `resolves_to` outcome (FCP-RES-031). Holding is the default and must be supported (FCP-RES-030).
- On real-time channels, keep the step within `deadline_ms` ≤ 5000 (FCP-PROF-016); offer `slow` and `deferred` actions there only with a pending outcome (FCP-PROF-015).

## Output mapping

- Offer, per outcome, the members declared under that outcome's `properties` (recursively), each as a JSON Pointer (FCP-DISC-006).
- At run time, map only through JSON Pointers into the output **after** it validated (FCP-OUT-014). Never parse text, never read members the schema does not declare (FCP-VER-015).
- Keep the outcome name, `item` and output available to later steps; the pending outcome's output stays available after the final outcome arrives (§6.8).
- On `error`, expose the problem type's short name (`invalid_input`, `unavailable`, `effect_unknown`…) as a variable; on `timeout` of a non-read-only action, expose that the effect may have happened (FCP-OUT-015).
- Mask `x-fcp-sensitive` values in run inspectors and logs (FCP-DISC-009). Mapping them into flow variables is fine; showing them to other operators is not.

## Publish gate

Refuse to publish a flow version while:

- a non-optional effective exit is unwired (FCP-OUT-007);
- an action with `money`, `irreversible` or an unknown effect is used without explicit confirmation by the author or an administrator (FCP-SEC-028); `writes` alone needs no confirmation, since quotes, carts and holds are `writes` (§2.9, §9.9);
- a used action needs a `required` context field you cannot send (FCP-CALL-018), or a pending outcome and you lack `async` (FCP-CONF-005);
- a connection's manifest has been unavailable or invalid for longer than `max-age` plus at least 24 hours (FCP-DISC-028);
- two waits could hold on the same trigger type, correlation pointer and value at once (FCP-TRG-028), unless you wake only the earliest and document it.

Let authors connect several exits of one step to the same next step (FCP-OUT-016). Moving a flow to another connection (from a test deployment to a live one, say) is allowed only when both manifests carry the same `system.id` and the target serves every action and trigger the flow uses at the pinned revision (FCP-DISC-031).

Warn (do not block) when a used revision is deprecated, with its sunset date (FCP-VER-011). When an author upgrades to a newer revision, show the changes to inputs and outcomes and require every new non-optional outcome wired (FCP-VER-012).

## The executor

```text
run_step(run, step, visit):
    conn     = connections.get(step.connection)
    decl     = conn.manifest.action(step.action, step.revision)      # pinned (FCP-CALL-003)
    input    = resolve_templates(step.input, run.vars)               # only declared members (FCP-CALL-004)
    if not validate(decl.input, input): return take("error", problem = "invalid_input")
    deadline = now() + step_deadline(step, run.channel)              # ≤ 5000 ms whole step on real-time channels
    key      = idem_key(conn.id, run.id, step.id, visit)             # same for every attempt of this visit
    resume   = decl.has_pending ? waits.target_for(run, step, visit) : none   # same target on retries (§6.2)
    attempt  = 0
    loop:
        attempt += 1
        body = { revision: step.revision, input: input,
                 context: { run_id: run.id, step_id: step.id, visit: visit, locale: run.locale,
                            timezone: run.timezone, deadline_ms: ms_until(deadline), mode: run.mode,
                            ...requested_and_permitted_context(decl, conn) },           # FCP-CALL-011, FCP-CALL-015
                 resume: resume }
        resp = egress.post(conn.base_url + "/actions/" + step.action, body,
                           headers = { FCP-Version, Content-Type, Accept, auth(conn),
                                       "Idempotency-Key": sf_string(key), traceparent },  # FCP-CALL-002, FCP-REL-024
                           timeout = deadline)
        if resp is egress_refused:   return take("error", problem = "destination_blocked")  # FCP-SEC-005
        if resp is deadline_passed:  return take("timeout", effect_may_have_happened = not decl.read_only)  # FCP-REL-016, FCP-OUT-015
        failure = classify(resp)                                     # §5.9 table below
        if failure is none: return process_result(resp, decl, step)  # §5.7 checks
        if failure.problem == "unauthorized" and conn.auth is oauth and attempt == 1:
            conn.refresh_token(); continue                           # once, same key (FCP-ERR-007)
        if not failure.retryable:   return take("error", problem = failure.problem)
        wait = max(resp.retry_after or 0, full_jitter(min(30, 1 * 2^(attempt-1))))   # FCP-REL-013, FCP-REL-014
        out_of_attempts = run.channel.realtime and attempt >= 3                      # FCP-REL-028
        if out_of_attempts or now() + wait + min_attempt_time >= deadline:           # FCP-REL-015
            if failure.transport and not decl.read_only:
                return take("error", problem = "effect_unknown")                     # FCP-REL-017
            return take("error", problem = failure.problem)
        sleep(wait)                                                  # then retry: same key, same body except deadline_ms (FCP-REL-012)
```

Notes:

- The loop must survive a crash of the runner: persist `visit` and the attempt state, so a restarted runner retries with the same key instead of a new one.
- Retrying after the deadline passed is never right; the flow has moved on through `timeout`.
- `min_attempt_time` is your estimate of the shortest useful attempt (for example 300 ms); do not start an attempt that cannot finish.
- For read-only actions you still send the key (FCP-REL-002); the system may ignore it.
- When transport failures of a read-only action exhaust the retries, take `error` with `unavailable`.
- On a real-time channel (USSD, voice), three attempts in total is the ceiling, the first included, all within the step's deadline (FCP-REL-028).
- Retrying after `unavailable` or `rate_limited` is safe and useful: a system never stores a retryable problem against the key (FCP-REL-027), and answers `unavailable` only when no effect of the request remains (FCP-ERR-005).

## Result checks

§5.7, in order, before following any exit (FCP-OUT-012):

| # | Check | Failure |
|---|---|---|
| 1 | Status is 200, 202, or an error status carrying a problem | `invalid_response` |
| 2 | A 200 or 202 body validates against `result.schema.json` (`sync` for 200, `pending` for 202) | `invalid_response` |
| 3 | `outcome` is declared by the pinned revision and effective for this step; for `per_item_of`, `item` names a configured item | `undeclared_outcome` |
| 4 | Class matches status: success or negative with 200, pending with 202 | `invalid_response` |
| 5 | `output` validates against that outcome's schema | `invalid_response` |
| 6 | Map outputs (JSON Pointers), then follow the exit, or start the wait for a pending outcome | — |

Any failure takes `error` and is never retried (FCP-OUT-013). Alert the connection owner on checks 3 and 5 (FCP-REL-021). An outcome that is declared but not effective (an `enabled_by` outcome the author left off, an item that was not configured) is check 3.

An optional outcome that arrives with its exit unwired goes to your flow-level handler for its class (FCP-OUT-008).

Responses that are not results (§5.9, FCP-ERR-006). A response carries a **recognised problem body** when all of these hold: status 4xx or 5xx with `Content-Type: application/problem+json`; the body validates against `problem.schema.json`; its `type` is one of the system types of Appendix A (a closed list, FCP-ERR-001); its `status` member equals the HTTP status. A 200 or 202 is checked as a result (above). Everything else is mapped by its status alone, whatever the body says:

| Response | Problem | Retryable |
|---|---|---|
| A recognised problem body | its `type` | its `retryable` |
| 408, or any 5xx, without a recognised problem body | `unavailable` | yes |
| 429 without a recognised problem body | `rate_limited` | yes |
| Any other status (1xx, any 2xx other than 200 and 202, 3xx, any other 4xx) without a recognised problem body | `invalid_response` | no |
| Transport failure (DNS, connect, TLS, reset, no complete response) | `unavailable` | yes |
| Body larger than you accept (you accept at least 64 KiB) | `response_too_large` | no |

So a 503 whose body names an unknown type, or whose `status` member says 500, is `unavailable`; a 400 with an HTML body is `invalid_response`; a 204 is `invalid_response`. Never send host-side types to a system (FCP-ERR-008).

## Failure behaviour

FCP-REL-020 requires the whole table of §10.6:

| Failure | Behaviour |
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
| Poll answered 410 before the wait expires | `error` (`gone`) (FCP-RES-033) |
| Final result by poll or push that fails its checks | `error` (`undeclared_outcome` or `invalid_response`); a push is answered 400 (FCP-RES-032) |
| Duplicate resume or event | 200, no change |
| Bad signature or stale timestamp | 401, no change |
| Manifest unreachable or invalid | keep the last good copy, alert, block new publishes after `max-age` plus grace (§3.5); live flows keep running |

## Idempotency key derivation

FCP-REL-003 requires a key derived deterministically from the connection, `run_id`, `step_id` and `visit`. The spec recommends (§10.2) the first 22 characters of base64url (no padding) of SHA-256 over the four values joined by `"\n"`; 22 characters carry 132 bits. Send it as a structured-field string: in double quotes. FCP-REL-002 allows 1 to 255 printable ASCII characters between the quotes, never `"` or `\`, so no escaping is ever needed; base64url output always fits.

```js
// Node.js
import { createHash } from "node:crypto";
const idemKey = (connectionId, runId, stepId, visit) =>
  createHash("sha256").update(`${connectionId}\n${runId}\n${stepId}\n${visit}`).digest("base64url").slice(0, 22);
// header: Idempotency-Key: "<key>"
```

```python
# Python
import base64, hashlib
def idem_key(connection_id: str, run_id: str, step_id: str, visit: int) -> str:
    digest = hashlib.sha256(f"{connection_id}\n{run_id}\n{step_id}\n{visit}".encode()).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")[:22]
```

```php
// PHP
function idem_key(string $connectionId, string $runId, string $stepId, int $visit): string {
    $digest = hash('sha256', "{$connectionId}\n{$runId}\n{$stepId}\n{$visit}", true);
    return substr(rtrim(strtr(base64_encode($digest), '+/', '-_'), '='), 0, 22);
}
```

The key reveals no secret or personal data (FCP-REL-004) as long as `run_id`, `step_id` and the connection id contain none (FCP-CALL-013). Never include credentials in its input. Every attempt of one visit, including attempts after a runner restart, uses the same key; a new visit (the run comes back to the step) gets a new key, because `visit` changed (FCP-CALL-012).
