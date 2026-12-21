# Pending outcomes and triggers (system side)

Chapters 6, 7 and 9.7 of FCP `2026-12-22`: levels `async` and `triggers`.

## Contents

- [Pending outcomes](#pending-outcomes)
- [The status endpoint](#the-status-endpoint)
- [Pushing the final result](#pushing-the-final-result)
- [Signing with Standard Webhooks](#signing-with-standard-webhooks)
- [Heartbeat and cancel](#heartbeat-and-cancel)
- [Egress controls for host URLs](#egress-controls-for-host-urls)
- [Triggers](#triggers)
- [Subscriptions](#subscriptions)
- [Delivering events](#delivering-events)
- [Poll delivery](#poll-delivery)
- [Options endpoint](#options-endpoint)

## Pending outcomes

Declare one pending outcome with `resolves_to` listing the success or negative outcomes it can end in (FCP-OUT-004), and list `async` in `capabilities` (FCP-RES-001):

```json
{
  "name": "awaiting_payment", "class": "pending",
  "title": { "en": "Waiting for payment on the phone" },
  "resolves_to": ["token_issued", "payment_failed", "payment_expired"],
  "output": { "type": "object", "required": ["payment_ref"], "properties": { "payment_ref": { "type": "string" } } }
}
```

A host that does not implement `async` will not offer the action at all (FCP-CONF-005). The pending outcome's output stays available to later steps, so put the reference a person or flow may need (`payment_ref`, `application_ref`) in it.

When the call arrives (it carries `resume` if the host wants a push, FCP-RES-005):

```http
HTTP/1.1 202 Accepted
Content-Type: application/json
FCP-Version: 2026-12-22

{
  "outcome": "awaiting_payment",
  "output": { "payment_ref": "PAY-7Q2M41" },
  "operation": {
    "id": "op_pay_7Q2M41",
    "status_url": "https://api.national-power.example/fcp/operations/op_pay_7Q2M41",
    "poll_after_s": 10,
    "expires_at": "2027-04-14T18:20:00Z"
  }
}
```

- `operation` has `id`, `status_url`, `poll_after_s` (seconds before the first poll, integer ≥ 1) and `expires_at` (when you stop working on it without a final outcome) (FCP-RES-002).
- `status_url` is https on the origin of `base_url` (FCP-RES-004, FCP-SEC-015).
- Return the pending result before `context.deadline_ms` runs out whenever the final outcome cannot be reached in time (FCP-RES-003); within 3 s under `realtime` (FCP-PROF-014). If the final outcome is ready in time, you may answer it directly with 200.
- Store the `resume` target (`url`, `token`, `expires_at`) with the operation. Return the token exactly as received and use it for nothing else (FCP-RES-008).
- The 202 is a final response for idempotency: store it against the key, and a retry of the same visit replays it (FCP-REL-005).

## The status endpoint

`GET {status_url}`, authenticated with the connection's credentials, answers with the same envelopes as the call:

| State | Status | Body |
|---|---|---|
| Still pending | 202 + `Retry-After` | the pending result (`operation-status.schema.json#/$defs/pending`) (FCP-RES-009) |
| Final | 200 | `{ "operation_id", "outcome", "output", "item"? }` (`$defs/final`) (FCP-RES-010) |
| Unknown, cancelled, or expired without a final outcome | 410 | problem `gone` (FCP-RES-013); a host still waiting ends the wait on its `error` exit (FCP-RES-033) |

- The final `outcome` is one of the pending outcome's `resolves_to`; its `output` validates against that outcome's schema (FCP-RES-010).
- Once final, every later poll and push carries the same outcome and output (FCP-RES-011): store the final envelope and serve it verbatim.
- Keep serving the final envelope until at least 24 hours after `expires_at` (FCP-RES-012).
- Poll and push are interchangeable; the host takes whichever arrives first (FCP-RES-021).

## Pushing the final result

When the call carried `resume`, POST the final envelope to `resume.url` as soon as the final outcome exists (FCP-RES-015):

```http
POST /fcp/resume/conn_np09 HTTP/1.1
Host: hooks.flowbuilder.example
Content-Type: application/json
FCP-Version: 2026-12-22
webhook-id: msg_np_7Q2M41
webhook-timestamp: 1807726056
webhook-signature: v1,<base64 HMAC-SHA256>

{ "token": "rt_Nf3kQ9zLw2Xb7cVt1MpRsA", "operation_id": "op_pay_7Q2M41", "outcome": "token_issued", "output": { "...": "" } }
```

- Headers `FCP-Version` (the connection's version, FCP-VER-003), `Content-Type: application/json`, a Standard Webhooks signature; body valid against `resume-request.schema.json#/$defs/final` (FCP-RES-016).
- Never send after `resume.expires_at`, as extended by heartbeats the host granted (FCP-RES-017).
- Retries reuse the same `webhook-id`; stop on any 2xx, 400, 401, 403, 404 or 410 reply, and no later than 72 hours after the first attempt (FCP-RES-018).
- How the host answers, checking in this order (§6.4): 401 `unauthorized` for a bad signature or a timestamp more than 5 minutes off; 410 `gone` when the token is unknown, expired, cancelled or used by a different result; 200 for a repeat of the accepted result; 400 `invalid_input` when the body fails `resume-request.schema.json#/$defs/final`, the outcome is not in `resolves_to` or the output fails its schema, and the host then ends the wait on its `error` exit (FCP-RES-032); 200 for the first valid result. A 400 is final: fix the bug, do not resend.
- On 410, record that your final result was not used and compensate where your domain requires, for example refund a payment whose flow no longer waits (FCP-RES-019).
- Send the trace context of the originating call (FCP-REL-025).

## Signing with Standard Webhooks

Resumes, heartbeats (FCP-SEC-017) and event deliveries (FCP-SEC-018). The signing-secret rules below apply to events as much as to resumes (FCP-SEC-034):

```
webhook-id:        unique message id (for events, equal to the CloudEvents id)
webhook-timestamp: Unix seconds
webhook-signature: v1,<base64(HMAC-SHA256(key, "{webhook-id}.{webhook-timestamp}.{raw body}"))>
```

- `key` is the connection's signing secret: per Standard Webhooks, the bytes obtained by base64-decoding the text after the `whsec_` prefix. The secret is at least 24 random bytes, written `whsec_` + base64, issued per connection and shown to the account owner once (FCP-SEC-019).
- Sign the exact bytes you send as the body. Serialise once, sign that string, send that string.
- Hosts reject a timestamp more than 5 minutes from their clock (FCP-SEC-022), so a retry an hour later needs a fresh `webhook-timestamp` and a fresh signature, with the same `webhook-id`.
- Rotation: for an overlap of at most 7 days, send both signatures, space-separated: `v1,<old> v1,<new>` (FCP-SEC-020). Hosts accept the message if any signature verifies with any active secret (FCP-SEC-021).

To check your signer, sign the body of `examples/messages/resume-token-issued.json` (compact `JSON.stringify` of `request.body`) with the public example secret `whsec_1S7GOzrxWVa3Ehzq8DBymRJx2tQS71kPI5WjcbQdIaM=`, the file's `webhook-id` and `webhook-timestamp`; you should get the file's `webhook-signature`.

## Heartbeat and cancel

- **Heartbeat** (optional, FCP-RES-022): POST to `resume.url`, signed like a resume, body `{ "token", "operation_id", "extend_until" }` (`resume-request.schema.json#/$defs/heartbeat`). The host answers 200 `{ "expires_at" }` with what it granted, capped at its own maximum wait (FCP-RES-023). Use the granted value, not the one you asked for. It answers 401 for a bad signature or timestamp, and 410 `gone` when the token is unknown, expired, cancelled or already used (FCP-RES-034): a 410 means the host no longer waits, so treat a final result you reach later as unused (FCP-RES-019).
- **Cancel**: hosts send `DELETE {status_url}` when a run stops waiting, including at the wait's expiry (FCP-RES-024, §6.7). While the operation is pending, answer 204 if you support cancellation (FCP-RES-025), else 405; after a cancellation you accepted, never deliver a resume for that operation (FCP-RES-026), and answer polls with 410 `gone` (FCP-RES-013).
- **Cancel after the final result**: answer 410 `gone`, keep the result exactly as it is (a cancel never undoes it), and keep answering `GET {status_url}` with the same final envelope at least until `expires_at`, ideally 24 hours longer (FCP-RES-035, FCP-RES-012). The host polls at once and follows the final outcome if its run is still at the step, or records it if the run has moved on (FCP-RES-036); in the second case a later push from you is answered 410, so treat that result as unused (FCP-RES-019). `examples/messages/status-cancel-after-final.json` shows the exchange.

## Egress controls for host URLs

`resume.url` and subscription `url` come from the host, so check them before sending anything: apply the egress controls of §9.3 (FCP-SEC-006, FCP-SEC-007). In live mode, connect only to port 443; test mode may use another port, such as a staging server on 8443, with every other control still applied. Resolve every A and AAAA record and refuse the destination if any address, after canonicalising IPv4-mapped, IPv4-compatible and NAT64 forms, is in a blocked range; connect only to the address you validated; do not follow redirects. Blocked ranges:

- IPv4 `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`, `255.255.255.255/32`
- IPv6 `::/128`, `::1/128`, `::ffff:0:0/96` (as the mapped IPv4), `64:ff9b::/96` and `64:ff9b:1::/48` (as the embedded IPv4), `100::/64`, `2001:db8::/32`, `fc00::/7`, `fe80::/10`, `ff00::/8`
- Any other address your operator marks internal, including cloud metadata endpoints

## Triggers

§7.1. List `triggers` in `capabilities`; every trigger lists `webhook` in `delivery` (FCP-TRG-001).

| Member | Required | Notes |
|---|---|---|
| `type` | yes | Reverse-DNS, starts with `system.id` + `.` (M2), e.g. `example.parcelco.shipment.status_changed` |
| `revision` | yes | Pinned by subscriptions |
| `title`, `description` | `title` | Language maps |
| `payload` | yes | JSON Schema of the event `data`, root `type: object` |
| `subject` | yes | JSON Pointer to the scalar member the event is about (FCP-TRG-002) |
| `correlation` | yes (may be empty) | JSON Pointers to scalar members that can identify a waiting run (FCP-TRG-002) |
| `filter` | no | Input-subset schema of the filter a host may send when subscribing |
| `delivery` | yes | `["webhook"]` or `["webhook", "poll"]` |
| `examples` | yes | Example payloads; each validates (FCP-TRG-003) |
| `profiles.conversational.contact` | no | Pointers to the person: `phone` (E.164), `name`, `ref` (FCP-PROF-011) |
| `deprecated`, `sunset`, `replaced_by` | no | As for actions |

Designing payloads:

- **Correlation keys** are how a host wakes the right run: a run stores the value from an earlier step's output (a `control_number`, `tracking_number`, `appointment_id`) and waits for an event whose payload has the same value at that pointer (FCP-TRG-027). Pick members that an action output also returns, and that identify one thing. A value shared by many waiting runs (an area code, a branch id) forces hosts to refuse such flows or wake only the earliest run (FCP-TRG-028).
- Send the full current state of the subject, not a delta (FCP-TRG-016); hosts may receive events out of order (FCP-TRG-029).
- Keep payloads thin: identifiers, states, the values flows branch on; mark personal data `x-fcp-sensitive` (FCP-TRG-017). Money, phone and date formats as for outputs (FCP-DISC-011).
- Payload changes follow the Output rules of §11.2; changing `subject` or `correlation` or narrowing `filter` needs a new revision. A new value in a payload enum is breaking too, exactly as for an output: list every value up front, or declare one trigger per kind of event.

## Subscriptions

| Operation | Request | Answer |
|---|---|---|
| Subscribe | `POST {base_url}/subscriptions`, body `subscription.schema.json#/$defs/request`: `trigger`, `revision`?, `url`, `filter`?, `ttl_s`?, `mode`? | 201 + `Location` (origin of `base_url`) + `$defs/response`: `id`, `trigger`, `revision`, `url`, `filter`?, `mode`?, `expires_at` (FCP-TRG-004) |
| Renew | `POST {Location}/renew`, body `{ "ttl_s"? }` | 200 + `$defs/response` with the new `expires_at` (FCP-TRG-006) |
| Read | `GET {Location}` | 200 + `$defs/response` (optional, FCP-TRG-008) |
| Unsubscribe | `DELETE {Location}` | 204 (FCP-TRG-006) |

- `revision` defaults to the trigger's latest revision.
- Validate `filter` against the trigger's filter schema and check `url` with the egress controls; answer `invalid_input` when either fails (FCP-TRG-005, FCP-SEC-007).
- You may grant a shorter lifetime than `ttl_s` asks (FCP-TRG-007).
- After expiry or deletion: deliver nothing more, and answer renew with `gone` (FCP-TRG-009).
- `mode: "test"` creates a test subscription (`test_mode` profile): its events carry `fcpmode: "test"`; never send test events to a live subscription (FCP-PROF-024). An absent `mode` always means live.
- Without `test_mode`, answer `invalid_input` to a subscription whose `mode` is `"test"`, and never create it as a live one (FCP-PROF-038). At a `base_url` that serves only test mode, answer `forbidden` to a subscription whose `mode` is absent or `"live"`, never treating it as test (FCP-PROF-039): a host that sent no `mode` would hold what it thinks is a live subscription and silently drop every test event (FCP-PROF-025).

## Delivering events

```http
POST /fcp/events/conn_pc81/s_01 HTTP/1.1
Host: hooks.flowbuilder.example
Content-Type: application/cloudevents+json
FCP-Version: 2026-12-22
webhook-id: evt_01JH3K7
webhook-timestamp: 1807455732
webhook-signature: v1,<base64 HMAC-SHA256>

{
  "specversion": "1.0", "id": "evt_01JH3K7", "source": "https://api.parcelco.example/fcp",
  "type": "example.parcelco.shipment.status_changed", "subject": "MX-88412-PL",
  "time": "2027-04-11T15:02:11Z", "datacontenttype": "application/json",
  "fcpsubscription": "sub_4Nf0", "fcprevision": 2,
  "data": { "tracking_number": "MX-88412-PL", "order_ref": "SO-55120", "status": "failed_attempt" }
}
```

- POST to the subscription `url` as `application/cloudevents+json` with `FCP-Version`, a Standard Webhooks signature and a body valid against `event.schema.json#/$defs/webhook` (FCP-TRG-012, FCP-SEC-018).
- `type` is the trigger type, `fcprevision` the subscribed revision, `fcpsubscription` the subscription id, `data` valid against that revision's payload, `subject` the string form of the member at the trigger's `subject` pointer (FCP-TRG-013).
- `id` is unique per `source`, stable across retries, and equal to the `webhook-id` header (FCP-TRG-014). `source` is your `base_url`, exactly as the manifest gives it (FCP-TRG-015): hosts deduplicate by `source` and `id`. `time` is when the change happened.
- Retry failures with exponential backoff for up to 72 hours (FCP-TRG-018); never after 72 hours from the first attempt or after a 400, 401, 403, 404 or 410 reply (FCP-TRG-019). On 410, delete the subscription (FCP-TRG-020).
- The host answers 200 with `{ "result": "started" | "woke" | "ignored", "run_id"? }`; `ignored` is a success: do not retry it.

## Poll delivery

For triggers whose `delivery` lists `poll` (hosts that cannot receive webhooks):

- Serve `GET {base_url}/events?trigger={type}&cursor={cursor}&limit={n}` answering `{ "events": [CloudEvent…], "next_cursor": "…", "poll_after_s"? }` (`event-page.schema.json`) (FCP-TRG-031).
- Return `next_cursor` even when there are no events, and the same events for the same cursor while you keep them (FCP-TRG-032). The cursor carries all state; keep none per host.
- Polled events are not signed; the authenticated HTTPS response carries them.

## Options endpoint

Level `options` (chapter 8), when any input or filter field is marked `x-fcp-options`: list `options` in `capabilities` and serve `POST {base_url}/options` (FCP-OPT-001).

- Request (`options.schema.json#/$defs/request`): exactly one of `action` or `trigger`, `revision`, `field` (JSON Pointer), `input` (only the members in the field's `depends_on`), `query` (searchable fields), `cursor`, `locale`.
- Response 200 (`$defs/response`): `{ "items": [{ "value", "title", "description"? }], "next_cursor", "ttl_s"? }` (FCP-OPT-003). Every `value` validates against the field's schema, or its items schema for arrays (FCP-OPT-004).
- `depends_on` lists every input member the options depend on, each resolving into the same input schema (FCP-OPT-002).
- No side effects (FCP-OPT-005); `invalid_input` when `field` is not marked `x-fcp-options` in that revision (FCP-OPT-006); answer within 3 seconds (FCP-OPT-007).
