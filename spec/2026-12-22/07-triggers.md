# 7. Triggers

A trigger is an event type a system can deliver: a shipment changed status, a payment arrived, a clinic cancelled an appointment. An event can **start** a new run, or **wake** a run that is waiting for news about the same thing. The system declares which payload members identify that thing (correlation keys); the host keeps the waiting runs and decides. Events travel as CloudEvents 1.0, signed with Standard Webhooks.

This chapter belongs to the `triggers` level.

## 7.1 Declaring triggers

| Member | Required | Meaning |
|---|---|---|
| `type` | yes | Reverse-DNS event type starting with the system id. |
| `revision` | yes | Integer; pinned by subscriptions. |
| `title`, `description` | `title` yes | Language maps. |
| `payload` | yes | JSON Schema of the event `data`; root type object. |
| `subject` | yes | JSON Pointer into the payload to the member the event is about. |
| `correlation` | yes (may be empty) | JSON Pointers into the payload to members that can identify a waiting run. |
| `filter` | no | Input-subset schema of the filter a host may send when subscribing. |
| `delivery` | yes | `["webhook"]` or `["webhook", "poll"]`. |
| `examples` | yes | Example payloads. |
| `profiles.conversational.contact` | no | Pointers to the person the event concerns ([13.1](13-profiles.md#131-conversational)). |
| `deprecated`, `sunset`, `replaced_by` | no | Lifecycle, as for actions. |

```json
{
  "type": "example.parcelco.shipment.status_changed",
  "revision": 2,
  "title": { "es-MX": "Cambio de estado del envío", "en": "Shipment status changed" },
  "payload": {
    "type": "object",
    "required": ["tracking_number", "status"],
    "properties": {
      "tracking_number": { "type": "string" },
      "order_ref": { "type": "string" },
      "status": { "enum": ["picked_up", "in_transit", "out_for_delivery", "delivered", "failed_attempt", "returned"] },
      "next_attempt_on": { "type": "string", "format": "date" },
      "recipient_phone": { "type": "string", "format": "e164", "x-fcp-sensitive": "last4" }
    }
  },
  "filter": { "type": "object", "properties": { "status": { "type": "array", "items": { "type": "string" } } } },
  "subject": "/tracking_number",
  "correlation": ["/tracking_number", "/order_ref"],
  "delivery": ["webhook", "poll"],
  "profiles": { "conversational": { "contact": { "phone": "/recipient_phone" } } },
  "examples": [ { "tracking_number": "MX-88412-PL", "order_ref": "SO-55120", "status": "failed_attempt" } ]
}
```

A trigger's `revision` follows the same rules as an action's ([11.2](11-versioning-and-extensions.md#112-revisions)): a breaking change to the payload, including a new value in one of its enums, needs a new revision. List every value a member can take in the first revision, or declare a separate trigger for each kind of event.

- **[FCP-TRG-001]** _(system · triggers)_ A system that declares triggers MUST list `triggers` in its `capabilities`, and every trigger MUST list `webhook` in `delivery`.
- **[FCP-TRG-002]** _(system · triggers)_ `subject` and every entry of `correlation` MUST be JSON Pointers to scalar members of the payload schema.
- **[FCP-TRG-003]** _(system · triggers)_ Every trigger example MUST validate against its payload schema.

## 7.2 Subscriptions

```http
POST /fcp/subscriptions HTTP/1.1
Host: api.parcelco.example
Authorization: Bearer <access token from the stored connection>
FCP-Version: 2026-12-22
Content-Type: application/json

{
  "trigger": "example.parcelco.shipment.status_changed",
  "revision": 2,
  "filter": { "status": ["out_for_delivery", "failed_attempt", "delivered"] },
  "url": "https://hooks.flowbuilder.example/fcp/events/conn_pc81/s_01",
  "ttl_s": 2592000
}

HTTP/1.1 201 Created
Location: https://api.parcelco.example/fcp/subscriptions/sub_4Nf0
Content-Type: application/json

{ "id": "sub_4Nf0", "trigger": "example.parcelco.shipment.status_changed", "revision": 2,
  "url": "https://hooks.flowbuilder.example/fcp/events/conn_pc81/s_01",
  "filter": { "status": ["out_for_delivery", "failed_attempt", "delivered"] },
  "expires_at": "2027-05-11T15:00:00Z" }
```

| Operation | Request | Answer |
|---|---|---|
| Subscribe | `POST {base_url}/subscriptions` with `subscription.schema.json#/$defs/request` | 201, `Location`, `$defs/response` |
| Renew | `POST {Location}/renew` with `$defs/renew` (`{ "ttl_s"? }`) | 200, `$defs/response` with the new `expires_at` |
| Read | `GET {Location}` | 200, `$defs/response` |
| Unsubscribe | `DELETE {Location}` | 204 |

`revision` defaults to the trigger's latest revision. `mode: "test"` creates a test-mode subscription ([13.3](13-profiles.md#133-test_mode)); an absent `mode` always means live. A system without `test_mode` answers a test subscription with `invalid_input` ([FCP-PROF-038](13-profiles.md#133-test_mode)), and a `base_url` that serves only test mode answers a live one, or one without `mode`, with `forbidden` ([FCP-PROF-039](13-profiles.md#133-test_mode)).

- **[FCP-TRG-004]** _(system · triggers)_ A system MUST accept `POST {base_url}/subscriptions` with a body that validates against `subscription.schema.json#/$defs/request`, and answer 201 with a `Location` header on the origin of `base_url` and a body that validates against `subscription.schema.json#/$defs/response`.
- **[FCP-TRG-005]** _(system · triggers)_ A system MUST validate a subscription's `filter` against the trigger's filter schema and check its `url` with the egress controls of [9.3](09-security.md#93-egress-controls), answering `invalid_input` when either check fails.
- **[FCP-TRG-006]** _(system · triggers)_ A system MUST support `POST {Location}/renew`, answering 200 with the subscription and its new `expires_at`, and `DELETE {Location}`, answering 204.
- **[FCP-TRG-007]** _(system · triggers)_ A system MAY grant a shorter lifetime than `ttl_s` asks for.
- **[FCP-TRG-008]** _(system · triggers)_ A system MAY answer `GET {Location}` with the current subscription.
- **[FCP-TRG-009]** _(system · triggers)_ A system MUST NOT deliver events for a subscription after it expired or was deleted, and MUST answer `gone` to renew requests for such a subscription.
- **[FCP-TRG-010]** _(host · triggers)_ A host MUST subscribe to each trigger a published flow uses, with a `url` unique to the connection and the subscription, and MUST renew the subscription before its `expires_at`.
- **[FCP-TRG-011]** _(host · triggers)_ A host SHOULD delete a subscription when no published flow uses it any more.

## 7.3 Delivery

Each event is POSTed to the subscription `url` as one CloudEvent in structured JSON mode:

```http
POST /fcp/events/conn_pc81/s_01 HTTP/1.1
Host: hooks.flowbuilder.example
Content-Type: application/cloudevents+json
FCP-Version: 2026-12-22
webhook-id: evt_01JH3K7
webhook-timestamp: 1807455732
webhook-signature: v1,<base64 HMAC-SHA256>

{
  "specversion": "1.0",
  "id": "evt_01JH3K7",
  "source": "https://api.parcelco.example/fcp",
  "type": "example.parcelco.shipment.status_changed",
  "subject": "MX-88412-PL",
  "time": "2027-04-11T15:02:11Z",
  "datacontenttype": "application/json",
  "fcpsubscription": "sub_4Nf0",
  "fcprevision": 2,
  "data": {
    "tracking_number": "MX-88412-PL",
    "order_ref": "SO-55120",
    "status": "failed_attempt",
    "next_attempt_on": "2027-04-12",
    "recipient_phone": "+525512345678"
  }
}
```

| CloudEvents attribute | Value |
|---|---|
| `specversion` | `"1.0"` |
| `id` | Unique per `source`, stable across retries; equal to `webhook-id`. |
| `source` | The system's `base_url`, exactly as the manifest gives it. |
| `type` | The trigger type. |
| `subject` | String value of the payload member named by the trigger's `subject`. |
| `time` | When the change happened. |
| `datacontenttype` | `"application/json"` |
| `data` | The payload. |
| `fcprevision` | Trigger revision of `data`. |
| `fcpsubscription` | Subscription id (pushed deliveries). |
| `fcpmode` | `"test"` for test-mode events; absent or `"live"` otherwise. |
| `traceparent`, `tracestate` | Trace context, when the event can be attributed to a traced request. |

- **[FCP-TRG-012]** _(system · triggers)_ A system MUST deliver each event with `POST` to the subscription `url`, as `Content-Type: application/cloudevents+json`, with `FCP-Version`, a Standard Webhooks signature, and a body that validates against `event.schema.json#/$defs/webhook`.
- **[FCP-TRG-013]** _(system · triggers)_ In each event, `type` MUST be the trigger type, `fcprevision` the subscribed revision, `fcpsubscription` the subscription id, `data` MUST validate against that revision's payload schema, and `subject` MUST be the string form of the payload member named by the trigger's `subject` pointer.
- **[FCP-TRG-014]** _(system · triggers)_ An event `id` MUST be unique per `source` and stable across delivery retries, and the `webhook-id` header MUST equal it.
- **[FCP-TRG-015]** _(system · triggers)_ An event's `source` MUST be the system's `base_url`, exactly as the manifest gives it.
- **[FCP-TRG-016]** _(system · triggers)_ An event SHOULD carry the full current state of its subject rather than a change relative to an earlier event.
- **[FCP-TRG-017]** _(system · triggers)_ Event payloads SHOULD be thin: identifiers, states and the values flows branch on, with personal data marked `x-fcp-sensitive`.
- **[FCP-TRG-018]** _(system · triggers)_ A system SHOULD retry failed deliveries with exponential backoff for up to 72 hours.
- **[FCP-TRG-019]** _(system · triggers)_ A system MUST NOT retry a delivery more than 72 hours after its first attempt, or after a 400, 401, 403, 404 or 410 reply.
- **[FCP-TRG-020]** _(system · triggers)_ On a 410 reply a system MUST delete the subscription.

## 7.4 Receiving events

The host checks each delivery in this order and stops at the first check that fails:

| Order | Check | When it fails |
|---|---|---|
| 1 | The signature and timestamp verify with a signing secret of the connection that the delivery URL belongs to ([9.7](09-security.md#97-signing-system-to-host-messages)). | 401 `unauthorized`. A URL the host cannot tie to a connection's secrets cannot be verified, so it gets 401 too. |
| 2 | The subscription named by the URL is one the host still uses. | 410 `gone`. |
| 3 | The pair (`source`, `id`) was not seen before for this subscription. | Not a failure: a duplicate gets 200 and the original acknowledgement, and nothing else happens. |
| 4 | `data` validates against the payload schema of the revision in `fcprevision`. | 400 `invalid_input`. |
| 5 | Correlate and start (7.5). | — |

Verifying first means that a caller without the signing secret cannot learn which subscriptions exist or have ended: every such request gets the same 401. A host that wants systems to stop sending to a subscription deletes it ([FCP-TRG-011](#72-subscriptions)) before it deletes the connection and its secrets.

Then the host answers:

```http
HTTP/1.1 200 OK
Content-Type: application/json

{ "result": "woke", "run_id": "run_9x2Lp" }
```

| `result` | Meaning |
|---|---|
| `woke` | A waiting run whose stored correlation value matched has resumed. |
| `started` | No run was woken, and a published flow started a new run. |
| `ignored` | Neither. |

When an event affects several flows, `woke` wins over `started`, `run_id` names the first run, and `runs` may list them all.

- **[FCP-TRG-021]** _(host · triggers)_ A host MUST verify each delivery's signature and timestamp ([9.7](09-security.md#97-signing-system-to-host-messages)) before any other check of section 7.4 and before acting on it, and answer 401 when verification fails or the delivery URL belongs to no connection whose secrets it holds.
- **[FCP-TRG-022]** _(host · triggers)_ A host MUST deduplicate deliveries by the pair of event `source` and `id`, separately for each subscription (for polled events, for each connection and trigger), for at least 72 hours, answering a duplicate of an accepted delivery with 200 and the original acknowledgement and acting on nothing.
- **[FCP-TRG-023]** _(host · triggers)_ A host MUST validate `data` against the payload schema of the revision in `fcprevision`, answering 400 (`invalid_input`) and acting on nothing when it does not validate.
- **[FCP-TRG-024]** _(host · triggers)_ A host MUST answer 410 (`gone`) to a delivery that passed verification but is for a subscription it no longer uses.
- **[FCP-TRG-025]** _(host · triggers)_ A host MUST answer every accepted delivery with 200 and a body that validates against `event-ack.schema.json`, whose `result` is `woke` if it woke a waiting run, otherwise `started` if it started a run, otherwise `ignored`.
- **[FCP-TRG-026]** _(host · triggers)_ A host SHOULD acknowledge a delivery within 10 seconds and do the run's work after replying.

## 7.5 Correlation

A flow that waits for an event stores, with its wait, the trigger type, one of the trigger's correlation pointers, and the value to expect (for example `/tracking_number` = `"MX-88412-PL"`, taken from an earlier step's output).

- **[FCP-TRG-027]** _(host · triggers)_ A host MUST wake a waiting run only when the event's `type` equals the wait's trigger type and the value at the wait's correlation pointer in `data` equals the stored value (JSON equality).
- **[FCP-TRG-028]** _(host · triggers)_ A host MUST either refuse to publish a flow that could hold two waits on the same trigger type, pointer and value at once, or wake only the earliest such wait and document that rule.
- **[FCP-TRG-029]** _(host · triggers)_ A host MUST NOT assume that events arrive in the order they happened.
- **[FCP-TRG-030]** _(host · triggers)_ A host MAY keep an event that matched no wait for a time-to-live it documents, to wake a wait that starts later; otherwise the event is `ignored`.

## 7.6 Poll delivery

For hosts that cannot receive webhooks, a trigger may also declare `poll`. The cursor carries all state, so the system keeps none per host.

```http
GET /fcp/events?trigger=example.toko-nusantara.stock.back_in_stock&cursor=c_0000913&limit=50 HTTP/1.1
Host: api.toko-nusantara.example
Authorization: Bearer <access token from the stored connection>
FCP-Version: 2026-12-22
```

The answer is `{ "events": [CloudEvent…], "next_cursor": "…", "poll_after_s"? }` (`event-page.schema.json`). Polled events are not signed; the authenticated HTTPS response carries them.

- **[FCP-TRG-031]** _(system · triggers)_ For a trigger that lists `poll`, a system MUST serve `GET {base_url}/events?trigger={type}&cursor={cursor}&limit={n}` with a body that validates against `event-page.schema.json`.
- **[FCP-TRG-032]** _(system · triggers)_ The poll endpoint MUST return `next_cursor` even when no events are available, and MUST return the same events for the same cursor while it retains them.
- **[FCP-TRG-033]** _(host · triggers)_ A host SHOULD support poll delivery for triggers that declare it.
- **[FCP-TRG-034]** _(host · triggers)_ A host that polls for events MUST apply the checks of section 7.4 to them, except signature verification and the subscription check.
