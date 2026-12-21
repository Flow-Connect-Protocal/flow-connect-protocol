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

`POST {resume.url}`, for resumes and heartbeats. The order is the table of §6.4, stopping at the first row that applies; the signature comes first, so a sender that cannot sign learns nothing about tokens or waits:

```text
on_resume(request, connection):
    if connection is none or not verify_webhook(request.raw_body, request.headers, connection.active_secrets):  # FCP-SEC-021, FCP-SEC-022
        audit(...); rate_limit(...)                                                         # FCP-SEC-024
        return 401 problem("unauthorized")                                                  # row 1; heartbeats too (FCP-RES-034)
    body = parse_json(request.raw_body)
    wait = waits.find_by_token_hash(connection, hash(body.token))   # absent or non-string token: no wait
    live = wait is not none and wait.state == "waiting" and wait.expires_at >= now()
    if body has "extend_until":                                     # heartbeat
        if not live: return 410 problem("gone")                     # unknown, expired, cancelled or used; no change (FCP-RES-034)
        granted = min(body.extend_until, wait.started_at + MAX_WAIT)   # never beyond your maximum wait
        wait.expires_at = max(wait.expires_at, granted)
        return 200 { "expires_at": wait.expires_at }                # FCP-RES-023
    if wait is not none and wait.state == "resolved" and same_result(wait, body):
        return 200                                                  # row 3: repeat of the accepted result, no change
    if not live:
        audit(...); return 410 problem("gone")                      # row 2: unknown, expired, cancelled, or used by a different result
    problem = check_final(wait, body, "resume-request.schema.json#/$defs/final")   # rows 4 to 6 (FCP-RES-032)
    if problem:
        wait.end(exit = "error", problem = problem)                 # the flow sees undeclared_outcome or invalid_response
        return 400 problem("invalid_input")                         # the system only ever sees a system type (FCP-ERR-008)
    wait.resolve(body.outcome, body.output, body.item)              # row 7: first accepted result decides (FCP-RES-021)
    return 200                                                      # then continue the run asynchronously

check_final(wait, envelope, schema):                                # the same checks for polls and pushes (FCP-RES-032)
    if not validate(schema, envelope):                     return "invalid_response"
    if envelope.outcome not in wait.resolves_to:           return "undeclared_outcome"
    if not validate(outcome_schema(envelope.outcome), envelope.output): return "invalid_response"
    return none
```

- A repeat of the result you accepted is never a 410: a system that retries a push you already accepted (by push or poll) gets 200, even after the wait's expiry, so it does not wrongly compensate (§6.4 rows 2 and 3, FCP-RES-019).
- A 400 is final for the system (FCP-RES-018), so the wait must end on `error` at the same moment; never leave it waiting for a corrected push.
- Use a transaction or row lock so a push and a poll arriving together cannot both resolve the wait.
- Reply quickly; continue the run after replying.
- Audit every resume and its verification result (FCP-SEC-031).

## The poller

- Poll `GET {status_url}` with the connection's credentials and `FCP-Version`, never sooner than `poll_after_s` after the 202 or the latest `Retry-After` (FCP-RES-014), except for the poll at the wait's expiry and the poll right after a cancel answered 410 (below). Use backoff when the system does not say.
- 202 with the pending result: still pending; schedule the next poll.
- 200 with `{ operation_id, outcome, output, item? }`: run `check_final(wait, body, "operation-status.schema.json#/$defs/final")`; on success resolve the wait as above, on failure end it on `error` with the problem type returned (FCP-RES-032).
- 410 `gone` before the wait's expiry: the operation will never have a final outcome; end the wait on `error` with `gone` (FCP-RES-033). At the expiry itself, take `timeout` as usual.
- Retryable problems, other problems and transport failures: change nothing; poll again later with the §10.3 rules. The wait's expiry still applies.
- Push and poll are interchangeable: whichever result you accept first decides the exit (FCP-RES-021).

## Expiry, timeout and cancel

- The wait's expiry is the earlier of `resume.expires_at` and `operation.expires_at`, moved by granted heartbeats. At expiry (§6.7):

  ```text
  on_expiry(wait):
      r = poll(wait.status_url)                              # once more, Retry-After or not (FCP-RES-029)
      if r is final:  return resolve_or_error(wait, r)       # check_final decides (FCP-RES-032)
      if r is 410:    return take_timeout(wait)              # at the expiry, gone means timeout (§6.3)
      d = delete(wait.status_url)                            # still pending, or no usable answer (FCP-RES-024)
      if d is 410:                                           # it reached a final result after the last poll
          r = poll(wait.status_url)                          # at once (FCP-RES-036)
          if r is final: return resolve_or_error(wait, r)    # follow it instead of timeout
      return take_timeout(wait)                              # 204, 405, no answer, or no final result (FCP-RES-028)
  ```

  The wait stays open until this returns: a valid push that arrives meanwhile is the first final result (§6.4 row 7) and ends it. After that, answer later pushes with 410, except a repeat of the result you accepted (200).
- When a run stops waiting early (the person hung up, an operator ended the run), send `DELETE {status_url}` (FCP-RES-024). 204 means cancelled; 405 means the system cannot cancel. Either way mark the wait cancelled and answer later pushes with 410.
- A 410 to a cancel means the operation already has a final result, which the system keeps (FCP-RES-035). Poll at once: if the run is still at the step (the expiry case above), follow the final outcome; if it has already left the step, record the result in the audit log and change nothing (FCP-RES-036). A later push for that wait still gets 410, which tells the system its result was not used.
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
on_event(request, url):
    connection = connections.for_event_url(url)           # kept until its subscriptions are gone
    if connection is none or not verify_webhook(request.raw_body, request.headers, connection.active_secrets):
        audit(...); rate_limit(...)                                                       # FCP-SEC-035
        return 401 problem("unauthorized")                                                # FCP-TRG-021, always first
    subscription = connection.subscription_for(url)
    if subscription is none or no longer used: return 410 problem("gone")                 # FCP-TRG-024
    event = parse_json(request.raw_body)                  # validate against event.schema.json#/$defs/webhook
    if seen = dedupe.get(subscription, event.source, event.id): return 200 seen.ack       # FCP-TRG-022 (keep ≥ 72 h)
    decl = manifest.trigger(event.type, event.fcprevision)
    if decl is none or not validate(decl.payload, event.data):
        return 400 problem("invalid_input")                                               # FCP-TRG-023, act on nothing
    test  = event.fcpmode == "test"                       # test events never touch live runs, nor live events test runs (FCP-PROF-025)
    woke  = wake_waits(event, test)                       # correlation, below; only runs of the same mode
    start = start_flows(event, test)                      # published flows that start on this trigger, same mode
    ack = woke ? { result: "woke", run_id: woke[0], runs: woke + start }     # woke wins over started (§7.4)
        : start ? { result: "started", run_id: start[0] } : { result: "ignored" }
    dedupe.put(subscription, event.source, event.id, ack)
    return 200 ack                                        # FCP-TRG-025, within 10 s (FCP-TRG-026)
```

- Check `event.type` and `fcpsubscription` match the subscription the URL belongs to.
- Deduplicate by the pair (`source`, `id`), per subscription (FCP-TRG-022): `id` is unique only within its `source`, which is the system's `base_url` (FCP-TRG-015), and keying per subscription keeps one tenant's events from suppressing another's.
- Delete a connection's subscriptions before deleting the connection; until then keep its secrets, so a late delivery is verified and gets 410 rather than 401.
- When an event affects several flows, `woke` wins over `started`, `run_id` names the first run and `runs` may list them all (§7.4).
- Do the runs' work after replying (FCP-TRG-026).
- Events may arrive in any order (FCP-TRG-029). Payloads carry the full current state of the subject (FCP-TRG-016); compare `time` with the last event you processed for the same `subject` if order matters to the flow.
- You may keep an event that matched no wait for a documented time to live, to wake a wait that starts later (FCP-TRG-030); otherwise it is `ignored`.
- Poll delivery (FCP-TRG-033): call `GET {base_url}/events?trigger=…&cursor=…&limit=…`, store `next_cursor` after processing each page, wait `poll_after_s`, and apply every check above except the signature and the subscription check, deduplicating per connection and trigger (FCP-TRG-034, FCP-TRG-022).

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
