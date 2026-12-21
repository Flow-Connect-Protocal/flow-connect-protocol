# 13. Profiles

Profiles are optional sets of features for particular kinds of hosts and systems. The core protocol knows nothing about channels or people: a core call carries no channel, no contact and no conversation. Hosts that talk with people over SMS, USSD, voice or chat need a little more, and so do systems that must answer while a caller waits, systems that want safe test runs, systems behind firewalls and regulated systems that require signed requests. Each profile adds just that, and each is claimed separately in `capabilities`.

## 13.1 `conversational`

For hosts whose flows talk with a person on a channel, and systems that need to know who that person is or how to offer them a choice.

### Context fields

An action requests these fields in its `context` list; the host sends them only when it implements the profile and its policy allows.

| Field | Value | Meaning |
|---|---|---|
| `channel` | `sms`, `ussd`, `voice`, `chat`, `email`, `web`, `app` or `other` | The channel the person is using now. |
| `contact.ref` | opaque string | A pairwise identifier for the person: stable for one person on one connection, different on every other connection. |
| `contact.phone` | E.164 | The person's phone number, always sent with `contact.phone_attestation` ([Phone number attestation](#phone-number-attestation)). |
| `contact.name` | string | The name the person gave, when the host has one. |

```json
"context": {
  "run_id": "run_3Fp8w", "step_id": "pick_student", "visit": 1,
  "locale": "en-NG", "timezone": "Africa/Lagos", "deadline_ms": 4000, "mode": "live",
  "channel": "ussd",
  "contact": { "ref": "ct_Xn4p0Q2h7RkL", "phone": "+2348031234567", "phone_attestation": "channel" }
}
```

`contact.ref` is the default way for a system to recognise a returning person without receiving personal data. Phone numbers and names are sent only when an action asks for them, says why, and the host's tenant allows it.

`contact` travels as one object, and `contact.ref` is always part of it. An action that requests `contact.phone` or `contact.name` therefore also receives `contact.ref`; that is part of the requested field, not extra context ([FCP-CALL-015](04-call.md#43-context)).

- **[FCP-PROF-001]** _(system · conversational)_ A system whose actions request any conversational context field MUST list `conversational` in its `capabilities`.
- **[FCP-PROF-002]** _(host · conversational)_ A host that implements `conversational` MUST be able to send `channel`, `contact.ref`, `contact.phone` and `contact.name` when an action requests them and the tenant's policy permits it.
- **[FCP-PROF-003]** _(host · conversational)_ `contact.ref` MUST be stable for one person on one connection, MUST differ for the same person on different connections, and MUST NOT be derivable from the person's phone number or other personal data without a secret the host keeps.
- **[FCP-PROF-004]** _(host · conversational)_ Whenever a host sends `contact`, it MUST include `contact.ref`, and it MUST include `contact.phone` or `contact.name` only when the action requested that field.
- **[FCP-PROF-005]** _(host · conversational)_ A host MUST let tenants refuse to send `contact.phone` and `contact.name` to a connection, and MUST show each requested field's `purpose` when a tenant decides.
- **[FCP-PROF-006]** _(system · conversational)_ A system SHOULD request `contact.ref` rather than `contact.phone` or `contact.name` when it only needs to recognise a returning person.
- **[FCP-PROF-007]** _(host · conversational)_ `channel` MUST be the channel the person is using when the call is made.

### Phone number attestation

A number in `contact.phone` can mean very different things: the address a message actually came from, a number the host has just checked with a one-time code, or a number the person typed. A system that finds or acts on an account by phone number needs to know which. So `contact.phone` always arrives with `contact.phone_attestation`, which says how the host knows that the number is the person's:

| Value | Meaning |
|---|---|
| `channel` | The number is the address of the channel the person is using in this conversation, as the channel provider delivered it: for example the sender of a chat-app message, the originator of an SMS as the operator delivered it, or the MSISDN of a USSD session. It never covers a voice caller ID that the network did not attest, a number the person typed, or a number from any other source. |
| `host` | The host itself verified, within this conversation, that the person controls the number: for example by sending a one-time code to it and having the person enter the code back. |
| `none` | Any other case: for example a number the person typed, a number from the host's own records or from a trigger payload, or a number verified in an earlier conversation. |

When both `channel` and `host` hold, either value is true. `contact.phone_attestation` is part of the `contact.phone` field, not a field of its own: an action never requests it, and the host sends it with `contact.phone` and only with it ([FCP-CALL-015](04-call.md#43-context)).

The attestation is the host's own assertion. Nothing in the message proves it; it is authenticated only by the connection's credentials, so it is worth exactly as much as the system's trust in the host behind that connection. Trust is therefore decided per connection: a system may accept `channel` and `host` from a host it has vetted and treat every number from another connection as unverified. Channels also differ in strength. A chat-app sender, an SMS originator delivered by the operator and a USSD MSISDN are supplied by the channel provider, not by the person, and are hard to fake. A voice caller ID is easy to spoof unless the network attests it (for example with a full SHAKEN attestation, [RFC 8588](https://www.rfc-editor.org/rfc/rfc8588)), which is why `channel` excludes unattested caller IDs. And even a true attestation shows only that the person controls the number now: operators recycle numbers to new subscribers, and a SIM swap moves a number to another handset. An action that moves money or cannot be undone needs its own proof of control (FCP-PROF-042, [9.11](09-security.md#911-phone-numbers-as-identity)).

- **[FCP-PROF-040]** _(host · conversational)_ Whenever a host sends `contact.phone`, it MUST send `contact.phone_attestation` with it, MUST send `"channel"` or `"host"` only when that value's definition in section 13.1 holds and `"none"` in every other case, and in particular MUST NOT send `"channel"` for a voice caller ID that the network did not attest, nor for a number the person typed or that came from any other source.
- **[FCP-PROF-041]** _(system · conversational)_ A system MUST NOT treat `contact.phone` as proof that the person controls the number unless `contact.phone_attestation` is `"channel"` or `"host"` and the system has chosen to trust that connection to make that claim, and MUST treat `"none"`, a missing attestation or a value it does not recognise as unverified.
- **[FCP-PROF-042]** _(system · conversational)_ For an action whose effects include `money` or `irreversible`, a system SHOULD NOT rely on `contact.phone_attestation` alone to establish that the person controls the number, SHOULD instead use a step-up that itself proves control, such as a mobile-money PIN prompt sent to the number or a one-time code, and SHOULD guard against recycled numbers and SIM swaps.

### Choices

Many outcomes offer a person a list to pick from: free slots, matching students, alternative dates. The `choices` convention gives every host one shape it can render on any channel, as buttons, list rows, a numbered USSD menu or spoken options:

```json
{
  "outcome": "students_found",
  "output": {
    "choices": [
      { "id": "stu_8812", "title": "Adaeze Okafor", "description": "JSS 2 Blue" },
      { "id": "stu_8813", "title": "Chidi Okafor", "description": "Primary 5" }
    ]
  }
}
```

In the output schema, the member refers to `https://flowconnectprotocol.org/schema/2026-12-22/defs.schema.json#/$defs/choices`. How the list is presented, and the wording around it, stay with the host.

- **[FCP-PROF-008]** _(system · conversational)_ An output member intended to be offered to a person as a list of options MUST use the shared `choices` definition: an array of objects with a string `id`, a `title` and an optional `description`.
- **[FCP-PROF-009]** _(system · conversational)_ A system SHOULD keep each choice `title` within 24 characters and write titles and descriptions in the language of `context.locale`.
- **[FCP-PROF-010]** _(host · conversational)_ A host MUST be able to present a `choices` array on every channel it supports, and MUST make the `id` of the option the person picks available to the flow.

### People in trigger payloads

A trigger can say where in its payload the person it concerns can be found, so that a flow started by the event can reach them:

```json
"profiles": { "conversational": { "contact": { "phone": "/recipient_phone" } } }
```

- **[FCP-PROF-011]** _(system · conversational)_ The pointers in a trigger's `profiles.conversational.contact` MUST resolve in the payload schema to an E.164 string for `phone` and to strings for `name` and `ref`.
- **[FCP-PROF-012]** _(host · conversational)_ Before a run started by an event contacts the person named by those pointers, a host MUST apply the tenant's consent, opt-out and messaging rules for that person and channel.

## 13.2 `realtime`

For voice calls, USSD sessions and live screens, where a person waits in silence for the answer. USSD gateways typically drop a session after a few seconds without a reply, and a caller notices a pause of more than about three seconds.

| Latency class | Budget for the system's answer in `realtime` |
|---|---|
| `instant` | 1 s at p99 |
| `interactive` | 3 s at p99 |
| `slow`, `deferred` | Not offered on real-time channels unless the action declares a pending outcome; the pending result itself is returned within 3 s. |

- **[FCP-PROF-013]** _(system · realtime)_ A system that claims `realtime` MUST answer calls to its `instant` actions within 1 second and to its `interactive` actions within 3 seconds at the 99th percentile, measured from receiving the request to sending the last byte of the response.
- **[FCP-PROF-014]** _(system · realtime)_ For an action that declares a pending outcome, a system that claims `realtime` MUST return the pending result within 3 seconds whenever it cannot return a final outcome within that time.
- **[FCP-PROF-015]** _(host · realtime)_ On a real-time channel, a host MUST NOT offer an action whose latency class is `slow` or `deferred` unless the action declares a pending outcome.
- **[FCP-PROF-016]** _(host · realtime)_ On a real-time channel, a host MUST set `deadline_ms` to at most 5000 for the whole step, retries included.
- **[FCP-PROF-017]** _(system · realtime)_ A system that claims `realtime` SHOULD publish its measured p99 latency per action.

## 13.3 `test_mode`

Flow authors need to try a flow end to end without moving money, messaging real people or booking real slots. In test mode a system validates everything as in live mode and produces outputs of the same shape, but does nothing real.

`context.test_outcome` lets a test run choose the outcome. For an action with a pending outcome it names the **final** outcome the test should reach: the system answers at once with the pending outcome (HTTP 202) and resolves the operation to the named outcome within a few seconds, so one test run exercises the wait as well as the exit. Naming the pending outcome itself gives a pending result whose final outcome the system chooses.

```json
"context": {
  "run_id": "run_T3st9", "step_id": "book", "visit": 1,
  "locale": "en-GB", "timezone": "Europe/London", "deadline_ms": 5000,
  "mode": "test",
  "test_outcome": "slot_taken"
}
```

- **[FCP-PROF-018]** _(system · test_mode)_ A system that claims `test_mode` MUST accept `context.mode` `"test"` on every action, and a test-mode call MUST NOT cause any real-world effect: no money moved, no person contacted, no change visible to live calls.
- **[FCP-PROF-019]** _(system · test_mode)_ In test mode a system MUST validate input and answer outcomes, outputs and problems exactly as the live rules of this specification require.
- **[FCP-PROF-020]** _(system · test_mode)_ When `context.test_outcome` names an outcome that is enabled for the input, a system MUST answer with that outcome, or, when the outcome is in the `resolves_to` of a pending outcome, as FCP-PROF-036 specifies; when it names anything else, the system MUST answer `invalid_input`.
- **[FCP-PROF-021]** _(system · test_mode)_ A system MUST keep stored idempotency responses for test mode separate from those for live mode.
- **[FCP-PROF-022]** _(system · test_mode)_ A system MAY issue credentials that are valid only for test mode, and MUST answer `forbidden` when they are used for a live call.
- **[FCP-PROF-023]** _(host · test_mode)_ A host MUST send `mode` `"test"` only from test runs and only to systems that list `test_mode`, and MUST NOT send `test_outcome` in live mode.
- **[FCP-PROF-024]** _(system · test_mode)_ Events of a subscription created with `mode` `"test"` MUST carry `fcpmode` `"test"`, and a system MUST NOT send test events to a live subscription.
- **[FCP-PROF-025]** _(host · test_mode)_ A host MUST NOT let a test-mode event start or wake a live run, nor a live event a test run.
- **[FCP-PROF-036]** _(system · test_mode)_ When `context.test_outcome` names an outcome that is enabled for the input and listed in the `resolves_to` of a pending outcome, a system MUST answer with that pending outcome and an operation whose `poll_after_s` is at most 10, and MUST give the operation the named final outcome within those seconds, so that the first poll after `poll_after_s`, and any resume push, carries it.

### Test and live on different base URLs

Some systems serve test mode from a separate deployment, a sandbox with its own `base_url`, manifest and test-only credentials, and live mode from another. Both are the same system, so both manifests carry the same `system.id` ([2.2](02-data-model.md#22-identifiers)) and the same declarations; only `capabilities`, where the sandbox lists `test_mode`, and `auth` differ, besides `base_url` and the URLs on its origin. Because a revision number is never reused for a different declaration ([FCP-VER-006](11-versioning-and-extensions.md#112-revisions)), an action or trigger with the same id and revision is then the same contract on both sides.

A host creates one connection for each `base_url` (2.11). An author builds and tests a flow on the sandbox connection, then moves it to the live connection, which a host allows only when the declarations match ([FCP-DISC-031](02-data-model.md#211-connections)). The sandbox refuses live requests (FCP-PROF-039), and a live deployment whose manifest does not list `test_mode` refuses test requests (FCP-PROF-038).

- **[FCP-PROF-037]** _(system · test_mode)_ A system that serves test mode and live mode from different `base_url`s MUST use the same `system.id` in both manifests and MUST keep their action ids, revisions, outcomes and triggers identical, so that only `capabilities` and `auth` differ between the two manifests, besides `base_url` and the URLs on its origin.

### Refusing the wrong mode

`mode` is `live` or `test`, and an absent `mode` (possible only in a subscription request) always means live. A system never quietly runs a request in the other mode:

- A system that does not list `test_mode` cannot keep a test call free of real effects, so it refuses `mode` `"test"` instead of running the call live. The rule binds every system, so its level is `core`.
- A `base_url` that serves only test mode refuses live requests, and requests without `mode`, with `forbidden`, as it refuses test-only credentials used live (FCP-PROF-022). It never reads an absent `mode` as `"test"`: a host that sent no `mode` believes it holds a live subscription, so if the system created a test one instead, every event would carry `fcpmode` `"test"` and the host would drop each of them under FCP-PROF-025, a failure nobody sees.

- **[FCP-PROF-038]** _(system · core)_ A system whose manifest does not list `test_mode` MUST answer `invalid_input` to a call or subscription request whose `mode` is `"test"`, and MUST NOT perform it as a live request.
- **[FCP-PROF-039]** _(system · test_mode)_ At a `base_url` that serves only test mode, such as a sandbox whose credentials are valid only for test mode (FCP-PROF-022), a system MUST answer `forbidden` to every call and subscription request whose `mode` is absent or `"live"`, and MUST NOT treat an absent `mode` as `"test"`.

## 13.4 `worker_pull` (provisional)

Some systems accept no inbound traffic at all: a clinic's on-premises records server, a cooperative's core banking host behind a firewall. With `worker_pull`, the system runs a worker that fetches calls from the host as jobs and reports their results. The host gives each pull-mode connection a `jobs_url` and a worker credential.

| Worker request | Body | Answer |
|---|---|---|
| `POST {jobs_url}/lock` | `worker-pull.schema.json#/$defs/lockRequest` | 200, `$defs/lockResponse` (`jobs` may be empty) |
| `POST {jobs_url}/{job_id}/complete` | `$defs/complete` (`outcome`, `output`, `item`?) | 204 |
| `POST {jobs_url}/{job_id}/fail` | a problem (`problem.schema.json`) | 204 |
| `POST {jobs_url}/{job_id}/extend` | `$defs/extend` (`lock_s`) | 200, the job with its new `locked_until` |

The manifest is still published at an https URL, which may be static file hosting; the actions it declares run through the worker. This profile is provisional: how a pull-mode system publishes its manifest without any reachable host is an open question.

- **[FCP-PROF-026]** _(host · worker_pull)_ A host that implements `worker_pull` MUST give each pull-mode connection its own `jobs_url` and worker credential, and MUST queue each call as a job instead of sending it.
- **[FCP-PROF-027]** _(host · worker_pull)_ A job MUST validate against `worker-pull.schema.json#/$defs/job` and carry the action, revision, input, context and Idempotency-Key the call would have carried.
- **[FCP-PROF-028]** _(host · worker_pull)_ A host MUST give a locked job to only one worker until its `locked_until`, and MAY give it to another worker after the lock lapses.
- **[FCP-PROF-029]** _(system · worker_pull)_ A worker MUST apply the idempotency rules of chapter 10 to the job's `idempotency_key`, and MUST complete each job with a declared success or negative outcome or fail it with a problem.
- **[FCP-PROF-030]** _(system · worker_pull)_ Actions served through worker pull MUST NOT declare pending outcomes; a worker that needs more time MUST extend the lock before it lapses.
- **[FCP-PROF-031]** _(host · worker_pull)_ A host MUST check completions as section 5.7 specifies for results, and MUST take the `timeout` exit when the step's deadline passes before the job completes.

## 13.5 `http_signatures` (provisional)

Regulated systems sometimes need proof of which host sent a request and that nobody changed it on the way. This profile adds [RFC 9421](https://www.rfc-editor.org/rfc/rfc9421) HTTP Message Signatures to host-to-system requests. Signatures add to credentials; they never replace them.

```json
"http_signatures": {
  "algorithms": ["ed25519"],
  "required": true,
  "key_registration_url": "https://portal.civic-registry.example/keys"
}
```

```http
Content-Digest: sha-256=:<base64 SHA-256 of the body>:
Signature-Input: fcp=("@method" "@target-uri" "content-digest" "fcp-version" "idempotency-key");created=1807160405;keyid="conn_cr04-k1";alg="ed25519"
Signature: fcp=:<base64 Ed25519 signature>:
```

- **[FCP-PROF-032]** _(host · http_signatures)_ For a connection whose system declares `http_signatures`, a host that implements the profile MUST generate a key pair per connection with an algorithm the system lists, keep the private key in its vault, and register the public key at `key_registration_url` or show it to the user to register.
- **[FCP-PROF-033]** _(host · http_signatures)_ When the system sets `required` to `true`, a host MUST sign every request to it under RFC 9421 with the label `fcp`, covering `@method`, `@target-uri`, `fcp-version`, `content-digest` when the request has a body (with a `Content-Digest` header as RFC 9530 defines), and `idempotency-key` when present, with the `created`, `keyid` and `alg` parameters.
- **[FCP-PROF-034]** _(system · http_signatures)_ A system that sets `required` to `true` MUST answer `unauthorized` to a request whose signature is missing or does not verify, whose `Content-Digest` does not match the body, or whose `created` time differs from its clock by more than 5 minutes.
- **[FCP-PROF-035]** _(system · http_signatures)_ A system MUST still authenticate the request's credentials when its signature verifies.
