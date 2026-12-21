# Waits, resumes and the trigger inbox

Chapters 6 and 7 of FCP `2026-12-22`, host side: levels `async` and `triggers`.

## Contents

- [Wait records](#wait-records)
- [Starting a wait](#starting-a-wait)
- [The resume endpoint](#the-resume-endpoint)
- [The poller](#the-poller)
- [Expiry, timeout and cancel](#expiry-timeout-and-cancel)
- [Subscriptions](#subscriptions)
- [The trigger inbox](#the-trigger-inbox)
- [Correlation](#correlation)
- [Event-started runs and people](#event-started-runs-and-people)

## Wait records

One durable record per wait (FCP-RES-027), whether it waits for a resume or for an event:

| Field | Pending outcome wait | Event wait |
|---|---|---|
| tenant, connection, run, step, visit | yes | yes |
| kind | `operation` | `event` |
| token hash | hash of the resume token (store the hash, compare the hash) | — |
| operation id, `status_url` | from the 202 | — |
| `resolves_to` | from the pinned declaration | — |
| trigger type, correlation pointer, expected value | — | from the flow and an earlier output |
| `expires_at` | earlier of `resume.expires_at` and `operation.expires_at`, moved by granted heartbeats (§6.7) | the flow's own wait limit |
| next poll at | `poll_after_s`, then `Retry-After` | — (or the poll cursor, for poll delivery) |
| state | waiting, resolved (with the accepted outcome, output, item), timed out, cancelled | waiting, woken, timed out |

Timers are rows, not in-memory sleeps: a restarted runner must neither lose a wait nor skip its expiry (FCP-RES-027).

## Starting a wait

1. Before the call, mint the resume target and store it with the visit: `url` = your https endpoint dedicated to this connection (FCP-RES-007), `token` = at least 128 random bits bound to tenant, connection, run, step and visit, valid for one final result, expiring with the wait (FCP-RES-006), `expires_at` = your maximum wait for this step. Retries of the visit reuse it (§6.2).
2. The call answers 202 with the pending outcome. Run the result checks (§5.7); then store `operation` from the response. `status_url` must be on the origin of `base_url` (FCP-SEC-016): if not, take `error` with `invalid_response`.
3. Map the pending outcome's outputs (they stay available to later steps) and park the run (FCP-RES-030). If the author wired the pending outcome as its own exit, follow it, and resolve the wait in the later "await" step (FCP-RES-031).

A system may also answer a pending action with 200 and a final outcome directly; handle it like any other result.

## The resume endpoint

`POST {resume.url}`, for resumes and heartbeats:

```text
on_resume(request, connection):
    if not verify_webhook(request.raw_body, request.headers, connection.active_secrets):   # FCP-SEC-021, FCP-SEC-022
        audit(...); rate_limit(...)                                                         # FCP-SEC-024
        return 401 problem("unauthorized")
    body = parse_json(request.raw_body)
    wait = waits.find_by_token_hash(connection, hash(body.token))
    if body has "extend_until":                                     # heartbeat
        if wait is none or wait.state != "waiting": return 410 problem("gone")
        granted = min(body.extend_until, wait.started_at + MAX_WAIT)   # never beyond your maximum wait
        wait.expires_at = max(wait.expires_at, granted)
        return 200 { "expires_at": wait.expires_at }                # FCP-RES-023
    if wait is none or wait.state in ("timed_out", "cancelled") or wait.expires_at < now():
        audit(...); return 410 problem("gone")                      # FCP-RES-020
    if wait.state == "resolved":
        if same_result(wait, body): return 200                      # repeat of the accepted result, no change
        return 410 problem("gone")                                  # used by a different result
    if body.outcome not in wait.resolves_to or not validate(outcome_schema(body.outcome), body.output):
        wait.end(exit = "error", problem = "invalid_response")      # the wait ends on error (§6.4)
        return 400 problem("invalid_input")
    wait.resolve(body.outcome, body.output, body.item)              # first accepted result decides (FCP-RES-021)
    return 200                                                      # then continue the run asynchronously
```

- Validate the body against `resume-request.schema.json` (`final` or `heartbeat`); a body that fits neither is `invalid_input`.
- The spec says a bad final result ends the wait on the `error` exit but does not name the problem type the flow sees. `invalid_response` (or `undeclared_outcome` for an outcome outside `resolves_to`) matches how §5.7 treats the same faults in a synchronous answer.
- Use a transaction or row lock so a push and a poll arriving together cannot both resolve the wait.
- Reply quickly; continue the run after replying.
- Audit every resume and its verification result (FCP-SEC-031).

## The poller

- Poll `GET {status_url}` with the connection's credentials and `FCP-Version`, never sooner than `poll_after_s` after the 202 or the latest `Retry-After` (FCP-RES-014). Use backoff when the system does not say.
- 202 with the pending result: still pending; schedule the next poll.
- 200 with `{ operation_id, outcome, output, item? }`: check it validates against `operation-status.schema.json#/$defs/final`, the outcome is in `resolves_to` and the output validates; then resolve the wait as above. A bad final result ends the wait on `error`.
- 410 `gone`: the operation is unknown, cancelled or expired. The spec does not name the exit; take `error` with `gone`.
- Problems and transport failures: retry later, with the §10.3 rules; the wait's expiry still applies.
- Push and poll are interchangeable: whichever result you accept first decides the exit (FCP-RES-021).

## Expiry, timeout and cancel

- At expiry, poll once more (FCP-RES-029); if still no final result, take `timeout` (FCP-RES-028). Answer any later push with 410.
- When a run stops waiting early (the person hung up, an operator ended the run), send `DELETE {status_url}` (FCP-RES-024). 204 means cancelled; 405 means the system cannot cancel. Either way mark the wait cancelled and answer later pushes with 410.
- On real-time channels, decide before publishing what the person hears while the run holds (a message, a menu, or ending the session and continuing over SMS). FCP does not define it.

## Subscriptions

- Subscribe to every trigger a published flow uses, at publish time, with a `url` unique to the connection and the subscription, for example `https://hooks.flowbuilder.example/fcp/events/{connection}/{subscription}` (FCP-TRG-010).
- Request body: `trigger`, `revision` (pin it, FCP-VER-010), `url`, `filter` (validated against the trigger's filter schema), `ttl_s`, `mode`. Expect 201, a `Location` on the origin of `base_url` (FCP-SEC-016) and the response body with `expires_at`; the system may grant less than you asked (FCP-TRG-007).
- Renew before `expires_at` with `POST {Location}/renew` (FCP-TRG-010); a `gone` answer means subscribe again.
- Delete with `DELETE {Location}` when no published flow uses it any more (FCP-TRG-011).
- Test runs use separate subscriptions with `mode: "test"` (FCP-PROF-024, FCP-PROF-025).

## The trigger inbox

`POST {subscription url}`:

```text
on_event(request, subscription):
    if subscription is unknown or no longer used: return 410 problem("gone")            # FCP-TRG-024
    if not verify_webhook(request.raw_body, request.headers, subscription.connection.active_secrets):
        return 401 problem("unauthorized")                                                # FCP-TRG-021
    event = parse_json(request.raw_body)                  # validate against event.schema.json#/$defs/webhook
    if seen = dedupe.get(subscription.connection, event.id): return 200 seen.ack          # FCP-TRG-022 (keep ≥ 72 h)
    decl = manifest.trigger(event.type, event.fcprevision)
    if decl is none or not validate(decl.payload, event.data):
        return 400 problem("invalid_input")                                               # FCP-TRG-023, act on nothing
    test  = event.fcpmode == "test"                       # test events never touch live runs, nor live events test runs (FCP-PROF-025)
    woke  = wake_waits(event, test)                       # correlation, below; only runs of the same mode
    start = start_flows(event, test)                      # published flows that start on this trigger, same mode
    ack = woke ? { result: "woke", run_id: woke[0], runs: woke + start }     # woke wins over started (§7.4)
        : start ? { result: "started", run_id: start[0] } : { result: "ignored" }
    dedupe.put(subscription.connection, event.id, ack)
    return 200 ack                                        # FCP-TRG-025, within 10 s (FCP-TRG-026)
```

- Check `event.type` and `fcpsubscription` match the subscription the URL belongs to.
- When an event affects several flows, `woke` wins over `started`, `run_id` names the first run and `runs` may list them all (§7.4).
- Do the runs' work after replying (FCP-TRG-026).
- Events may arrive in any order (FCP-TRG-029). Payloads carry the full current state of the subject (FCP-TRG-016); compare `time` with the last event you processed for the same `subject` if order matters to the flow.
- You may keep an event that matched no wait for a documented time to live, to wake a wait that starts later (FCP-TRG-030); otherwise it is `ignored`.
- Poll delivery (FCP-TRG-033): call `GET {base_url}/events?trigger=…&cursor=…&limit=…`, store `next_cursor` after processing each page, wait `poll_after_s`, and apply every check above except the signature (FCP-TRG-034).

## Correlation

A flow step "wait for event" stores the trigger type, one of the trigger's `correlation` pointers and the expected value, usually taken from an earlier step's output:

```json
{ "type": "fcp.wait_event", "connection": "conn_pc81",
  "trigger": "example.parcelco.shipment.status_changed", "revision": 2,
  "correlate": { "pointer": "/tracking_number", "value": "{{steps.ship.output.tracking_number}}" },
  "exits": { "event": "notify", "timeout": "give_up" } }
```

- Wake a run only when the event `type` equals the wait's trigger type and the value at the pointer in `data` equals the stored value by JSON equality (FCP-TRG-027): `"42"` and `42` differ; objects compare member by member.
- Index waits by `(connection, trigger type, pointer, value)` so the lookup is one query.
- Two waits on the same type, pointer and value at once: refuse to publish a flow that could create them, or wake only the earliest and document it (FCP-TRG-028). A per-run wait keyed by something many runs share (an area code, a branch id) hits this rule; key per-person waits by something unique to the person's case (an order number, an appointment id).
- Map the event's `data` into variables through JSON Pointers, as for outputs.

## Event-started runs and people

- A trigger used as a flow's start creates a run per event (subject to filters). Use `fcpsubscription` and `type` to pick flows.
- Under `conversational`, a trigger may say where the person is in the payload (`profiles.conversational.contact`: `phone`, `name`, `ref`) (FCP-PROF-011). Before a run started by an event sends anything to a person, apply your consent and opt-out rules for that person and channel (FCP-PROF-012).
- Mask `x-fcp-sensitive` payload members in logs and inspectors (FCP-DISC-009).
