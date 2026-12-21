# 4. Call

A call runs one action for one visit of one step. The host resolves its own templates first and sends typed values; the system answers with exactly one declared outcome and its output, or with a technical problem. One request, one response; nothing else is shared between calls.

## 4.1 Request

```http
POST /fcp/actions/get_bill HTTP/1.1
Host: api.citywater.example
X-Api-Key: <API key from the stored connection>
FCP-Version: 2026-12-22
Content-Type: application/json
Accept: application/json, application/problem+json
Idempotency-Key: "7rWQe9bS1xk0tqGhM3yP2a"
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01

{
  "revision": 2,
  "input": { "account_number": "0451-22871" },
  "context": {
    "run_id": "run_7Kx2b",
    "step_id": "lookup_bill",
    "visit": 1,
    "locale": "sw-KE",
    "timezone": "Africa/Nairobi",
    "deadline_ms": 2500,
    "mode": "live"
  }
}
```

| Header | Required | Meaning |
|---|---|---|
| `FCP-Version` | yes | Protocol version ([chapter 11](11-versioning-and-extensions.md)). |
| `Content-Type` | yes | `application/json`. |
| `Idempotency-Key` | yes | Per-visit key ([10.2](10-reliability.md#102-idempotency)). |
| Credentials | yes, unless auth type `none` in test mode | Per the connection's auth method ([9.4](09-security.md#94-authentication)). |
| `traceparent`, `tracestate` | `traceparent` yes | W3C Trace Context ([10.8](10-reliability.md#108-observability)). |
| `Accept-Language` | no | The run's locale, for text inside outputs. |

| Body member | Required | Meaning |
|---|---|---|
| `revision` | yes | The action revision the flow version is pinned to. |
| `input` | yes | Resolved, typed values; validates against the revision's input schema. |
| `context` | yes | Minimal run context (4.3). |
| `resume` | only for actions with a pending outcome | Where to push the final result ([chapter 6](06-resume.md)). |
| `ext` | no | Extension data. |

- **[FCP-CALL-001]** _(host · core)_ A host MUST invoke an action with `POST {base_url}/actions/{action_id}` and a body that validates against `call-request.schema.json`.
- **[FCP-CALL-002]** _(host · core)_ Every call MUST carry `FCP-Version`, `Content-Type: application/json`, `Idempotency-Key`, `traceparent`, and the credentials of the connection's auth method.
- **[FCP-CALL-003]** _(host · core)_ `revision` MUST be the revision of the action that the running flow version was published against.
- **[FCP-CALL-004]** _(host · core)_ `input` MUST contain only members declared in the action's input schema and MUST validate against that schema before the request is sent.

## 4.2 What a system does with a call

A system processes a call in this order:

1. Check `FCP-Version` (`unsupported_version`), credentials (`unauthorized`, `forbidden`), `context.mode` (`invalid_input` for `test` at a system without `test_mode`, `forbidden` for live at a test-only `base_url`, [13.3](13-profiles.md#133-test_mode)), the action id (`unknown_action`) and the revision (`unknown_revision`).
2. Check `Idempotency-Key` and replay a stored response if there is one. Only final responses are stored; the problems of step 1 never are ([10.2](10-reliability.md#102-idempotency)).
3. Validate `input` against the revision's input schema (`invalid_input`).
4. Do the work, within `context.deadline_ms` where possible.
5. Answer with one result or one problem.

| Answer | Status | Body |
|---|---|---|
| A success or negative outcome | 200 | `{ "outcome", "output", "item"? }` (`result.schema.json#/$defs/sync`) |
| A pending outcome | 202 | `{ "outcome", "output", "operation" }` (`result.schema.json#/$defs/pending`) |
| A technical problem | 4xx or 5xx | RFC 9457 problem ([5.8](05-outcomes-and-errors.md#58-technical-problems)) |

- **[FCP-CALL-005]** _(system · core)_ A system MUST accept calls at `POST {base_url}/actions/{action_id}` for every action revision its manifest lists.
- **[FCP-CALL-006]** _(system · core)_ A system MUST validate `input` against the requested revision's input schema and answer `invalid_input` when it does not validate.
- **[FCP-CALL-007]** _(system · core)_ A system MUST answer `unknown_action` for an action id it does not serve and `unknown_revision` for a revision of a known action that it does not serve.
- **[FCP-CALL-008]** _(system · core)_ A system MUST answer every call with exactly one of: HTTP 200 and a result carrying a success or negative outcome; HTTP 202 and a pending result; or an HTTP 4xx or 5xx status and a problem; results MUST be sent as `application/json` and problems as `application/problem+json`.
- **[FCP-CALL-009]** _(system · core)_ A system SHOULD include `FCP-Version` in every response.
- **[FCP-CALL-010]** _(system · core)_ A system SHOULD answer every call within `context.deadline_ms`.

A system ignores request members it does not recognise ([FCP-VER-013](11-versioning-and-extensions.md#113-unknown-members)).

## 4.3 Context

The core context is the same for every action and every host. It carries no channel, no contact, no conversation and no tenant identity.

| Member | Type | Meaning |
|---|---|---|
| `run_id` | opaque string | Identifies the run. |
| `step_id` | opaque string | Identifies the step within the flow. |
| `visit` | integer ≥ 1 | 1 on the run's first entry into the step, then 2, 3, … on re-entry (loops). |
| `locale` | BCP 47 tag | The run's language and region. |
| `timezone` | IANA name | The run's time zone. |
| `deadline_ms` | integer | Milliseconds left, when the request is sent, before the host stops waiting. |
| `mode` | `live` or `test` | `test` only for systems with the `test_mode` profile ([13.3](13-profiles.md#133-test_mode)); a system without it refuses `test` rather than run the call live. |

Anything more is requested by the action, with a reason, in its `context` list. Profiles define the requestable fields; the conversational profile defines `channel`, `contact.ref`, `contact.phone` and `contact.name` ([13.1](13-profiles.md#131-conversational)). `contact.ref` is part of every `contact` object the host sends: an action that requests `contact.phone` or `contact.name` receives `contact.ref` with it ([FCP-PROF-004](13-profiles.md#131-conversational)), and that is not an extra field. In the same way, `contact.phone` always arrives with `contact.phone_attestation`, which says whether the channel delivered the number, the host verified it, or neither ([FCP-PROF-040](13-profiles.md#phone-number-attestation)); how far to trust it is the system's decision ([FCP-PROF-041](13-profiles.md#phone-number-attestation)).

```json
"context": [
  {
    "field": "contact.phone",
    "required": true,
    "purpose": { "en": "Students are linked to the guardian's registered phone number." }
  }
]
```

- **[FCP-CALL-011]** _(host · core)_ `context` MUST contain `run_id`, `step_id`, `visit`, `locale`, `timezone`, `deadline_ms` and `mode`.
- **[FCP-CALL-012]** _(host · core)_ `visit` MUST be 1 on a run's first entry into a step and MUST increase by one on every later entry into the same step in the same run.
- **[FCP-CALL-013]** _(host · core)_ `run_id` and `step_id` MUST be opaque identifiers that contain no personal data and no secrets.
- **[FCP-CALL-014]** _(host · core)_ `deadline_ms` MUST be the time left, when the request is sent, before the host stops waiting for this call.
- **[FCP-CALL-015]** _(host · core)_ A host MUST NOT include any context member other than the core members and the fields the action requests that the host's policy permits it to send; `contact.ref` counts as requested whenever the action requests any `contact` field, and `contact.phone_attestation` whenever `contact.phone` is sent.
- **[FCP-CALL-016]** _(system · core)_ An action that needs context beyond the core members MUST request each field in its `context` list with a `purpose`, and MUST mark it `required` only if the action cannot run without it.
- **[FCP-CALL-017]** _(system · core)_ A system MUST NOT fail a call because a requested field that is not marked `required` is absent.
- **[FCP-CALL-018]** _(host · core)_ A host MUST NOT offer an action for use in a flow when it cannot send a context field that the action marks `required`.
