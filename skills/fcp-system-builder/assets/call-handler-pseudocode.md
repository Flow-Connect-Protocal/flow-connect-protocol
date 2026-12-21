# Call handler sketch (language-neutral)

`POST {base_url}/actions/{action_id}` for FCP `2026-12-22`. Translate it into the project's language and framework; keep the order of the checks (§4.2). Comments cite the requirement each line satisfies.

```text
SUPPORTED_VERSIONS = ["2026-12-22"]
PROBLEM_BASE       = "https://flowconnectprotocol.org/problems/"
STATUS = { invalid_input: 400, unsupported_version: 400, unauthorized: 401, forbidden: 403,
           quota_exceeded: 403, unknown_action: 404, unknown_revision: 404, in_flight: 409,
           gone: 410, idempotency_mismatch: 422, rate_limited: 429, partial_failure: 500,
           unavailable: 503 }
RETRYABLE = { in_flight, rate_limited, unavailable }

handle_call(http, action_id):
    # 1. Version, credentials, action, revision, mode
    if http.header("FCP-Version") not in SUPPORTED_VERSIONS:
        return problem("unsupported_version", supported_versions = SUPPORTED_VERSIONS)     # FCP-VER-002, FCP-ERR-003
    account = authenticate(http)                        # only credentials you issued (FCP-SEC-011)
    if account is none:
        return problem("unauthorized")
    body = parse_json(http.body)
    if body is not { revision: integer, input: object, context: object, ... }:
        return problem("invalid_input", detail = "body must match call-request.schema.json")
    action = ACTIONS.find(action_id)
    if action is none:
        return problem("unknown_action")                                                    # FCP-CALL-007
    decl = action.revision(body.revision)
    if decl is none:
        return problem("unknown_revision", supported_revisions = action.served_revisions()) # FCP-CALL-007, FCP-ERR-003
    if not account.may_use(action) or (account.test_only and body.context.mode == "live"):
        return problem("forbidden")                                                         # FCP-PROF-022
    mode = body.context.mode                            # "live" or "test"; never run a request in the other mode
    if mode == "test" and "test_mode" not in MANIFEST.capabilities:
        return problem("invalid_input", detail = "this system has no test mode")            # never run it live (FCP-PROF-038)
    if mode != "test" and BASE_URL_SERVES_ONLY_TEST_MODE:
        return problem("forbidden")                                                         # a sandbox refuses live (FCP-PROF-039)
    # nothing above touches the idempotency store: step-1 problems are never stored (FCP-REL-027)

    # 2. Idempotency, for every action that is not read-only
    slot = none
    if decl.effects != ["reads"]:
        key = parse_sf_string(http.header("Idempotency-Key"))      # '"abc"' -> 'abc': 1-255 printable ASCII, no '"' or '\' (FCP-REL-002)
        if key is none:
            return problem("invalid_input", detail = "Idempotency-Key is required")         # FCP-REL-009
        fp = sha256(canonical_json({ action: action_id, revision: body.revision, input: body.input }))  # not context, not resume (FCP-REL-006)
        slot = IDEMPOTENCY.insert_if_absent(account, mode, key, fp, state = "in_flight")   # atomic; scoped per account, test apart (FCP-REL-005, FCP-PROF-021)
        if slot.existed:
            if slot.fingerprint != fp: return problem("idempotency_mismatch")               # 422, FCP-REL-008
            if slot.state == "in_flight": return problem("in_flight", retry_after = 1)      # 409, FCP-REL-008
            return slot.stored_response                                                     # replay; no second effect (FCP-REL-007)

    # 3. Input
    errors = jsonschema_2020_12.validate(decl.input, body.input)   # shared defs resolved from a local copy
    if errors:
        return finish(slot, problem("invalid_input", errors = [{ pointer, detail } for each error]))  # FCP-CALL-006, FCP-ERR-004

    # 4. Work (your business code), within body.context.deadline_ms where possible (FCP-CALL-010)
    try:
        r = decl.run(account, body.input, body.context, body.resume)   # returns { outcome, output, item? } or { outcome, output, operation }
    catch TemporaryFailure:                                             # nothing of the request remains; a retry with the same key is safe
        return finish(slot, problem("unavailable", retry_after = 2))    # FCP-ERR-002, FCP-ERR-005; finish releases the key
    catch PartlyApplied as e:                                           # or any failure after an effect may have started
        return finish(slot, problem("partial_failure", not_undone = e.effects))   # FCP-ERR-003, FCP-ERR-005; stored

    # 5. One answer (FCP-CALL-008)
    outcome = decl.outcome(r.outcome)
    assert outcome exists and is enabled for body.input                 # FCP-OUT-002, FCP-OUT-010 (enabled_by)
    assert jsonschema_2020_12.validate(outcome.output, r.output) == []  # FCP-OUT-003
    if outcome.per_item_of: assert r.item is a key of body.input at outcome.per_item_of   # FCP-OUT-009
    if outcome.class == "pending":                                      # level async
        return finish(slot, json(202, { outcome: r.outcome, output: r.output,
                                        operation: { id, status_url, poll_after_s, expires_at } }))  # FCP-RES-002
    return finish(slot, json(200, { outcome: r.outcome, output: r.output, item: r.item if present }))

finish(slot, response):
    if slot is none: return response
    if response is a problem and response.body.retryable:
        slot.release()                                                  # never store a retryable problem (FCP-REL-027)
    else:
        slot.complete(response.status, response.body)                   # the first final response, kept at least 24 hours (FCP-REL-005)
    return response

problem(name, retry_after = none, **members):
    headers = { "Content-Type": "application/problem+json", "FCP-Version": "2026-12-22" }
    if retry_after is not none: headers["Retry-After"] = retry_after    # required for rate_limited and unavailable (FCP-ERR-002)
    body = { type: PROBLEM_BASE + name, title: short_operator_text(name),
             status: STATUS[name], retryable: name in RETRYABLE, **members }   # FCP-ERR-001
    return (STATUS[name], headers, body)

json(status, body):
    return (status, { "Content-Type": "application/json", "FCP-Version": "2026-12-22" }, body)  # FCP-CALL-008, FCP-CALL-009
```

Notes:

- `output` must serialise as a JSON object, `{}` when empty, never `[]`.
- Run `assert`s in tests and, ideally, in production before sending: a host takes its `error` exit on any invalid result and never retries it (FCP-OUT-013).
- Catch every unexpected exception on these routes and answer with a problem, never with a framework error page (FCP-ERR-001): `unavailable` only when you know no effect of the request remains, otherwise `partial_failure` (FCP-ERR-005).
- Under `test_mode`, a `context.test_outcome` that names a final outcome of a pending action is answered with the pending outcome, `poll_after_s` of at most 10, and that final outcome on the next poll or resume push (FCP-PROF-036).
- `decl.run` maps your domain results to outcome names. Write that mapping as plain code from data and rules; never from free text.
