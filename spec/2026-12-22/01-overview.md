# 1. Overview

_This chapter is non-normative._

## 1.1 The problem

Flow builders look nothing alike. Some draw boxes and arrows, some evaluate rules, some are numbered USSD menus or voice prompts, some are lists of automation steps. Underneath, nearly all of them model the same things: a flow is an entry point plus typed steps, and each step leaves through **named exits**.

When a step must talk to an outside system, today's builders fall back to a generic HTTP block. The author templates a request, gets back a blob of JSON, and writes conditions to guess which exit the answer means. "Not found" arrives sometimes as HTTP 404, sometimes as `{"ok": false}`, sometimes as an empty list. Every builder integrates every system by hand: M builders times N systems.

FCP standardises only the seam between a step and a system, the way the Language Server Protocol standardised only the seam between an editor and a language. M + N integrations replace M × N.

## 1.2 The one new idea

**The system, not the flow author and not an AI, declares every way an action can end, and what each ending looks like.**

```json
"outcomes": [
  { "name": "booked",         "class": "success",  "output": { "...": "typed fields" } },
  { "name": "slot_taken",     "class": "negative", "output": { "...": "alternatives" } },
  { "name": "not_registered", "class": "negative", "optional": true, "output": { "...": "" } }
]
```

A host draws one exit per declared outcome, plus two exits every step has: `error` and `timeout`. At run time the system answers with exactly one outcome and its output. The host validates the output against that outcome's schema, refuses any outcome it was not told about, and follows the matching exit. Nothing is guessed, so the same input always takes the same path.

Everything else in FCP is a careful profile of existing standards: JSON Schema 2020-12, JSON Pointer, RFC 9457 problem details, the Idempotency-Key header, Standard Webhooks, CloudEvents, OAuth 2.0 and W3C Trace Context.

## 1.3 Roles

| Role | Who | What it does |
|---|---|---|
| System | Any API owner | Publishes a manifest; answers calls; finishes pending work; delivers events. |
| Host | Any flow builder and its runner | Creates connections; renders actions as steps; calls, waits, wakes. |
| Connection | Stored by the host | One account on one system: manifest URL, credentials, signing secret, limits. Created once, reused by every step. |
| Action | Declared by the system | One operation. Renders as one step. |

## 1.4 Four verbs

All four run over stateless HTTPS and JSON. Every call is one round trip: no session, no handshake.

| Verb | Direction | Wire | Chapter |
|---|---|---|---|
| **Discover** | host → system | `GET` the manifest (recommended at `/.well-known/fcp`) | [3](03-discover.md) |
| **Call** | host → system | `POST {base_url}/actions/{action_id}` → `200 {outcome, output}`, `202 {outcome, output, operation}` or a problem | [4](04-call.md), [5](05-outcomes-and-errors.md) |
| **Resume** | both | poll `GET {status_url}`, or the system `POST`s the final `{outcome, output}` to the host's `resume.url` | [6](06-resume.md) |
| **Trigger** | system → host | subscribe at `POST {base_url}/subscriptions`; events arrive as signed CloudEvents; the host answers `started`, `woke` or `ignored` | [7](07-triggers.md) |

## 1.5 A run, end to end

```mermaid
sequenceDiagram
    autonumber
    participant A as Flow author
    participant H as Host (builder + runner)
    participant S as System
    A->>H: Paste manifest URL, credentials, signing secret
    H->>S: GET /.well-known/fcp
    S-->>H: 200 manifest (ETag, Cache-Control)
    H->>S: POST /actions/whoami (connection test)
    S-->>H: 200 {outcome: "connected"}
    A->>H: Add "Book an appointment" step, wire exits booked / slot_taken / error / timeout
    Note over H: A person reaches the step
    H->>S: POST /actions/book_appointment {revision, input, context}<br/>Idempotency-Key, FCP-Version
    S-->>H: 200 {outcome: "slot_taken", output: {alternatives: [...]}}
    Note over H: Validate output, follow the slot_taken exit
```

## 1.6 What stays with each builder

FCP never standardises the flow format, the canvas, the templating or expression language, how exits are stored, channel rendering or message wording. A builder resolves its own templates before a call and sends typed values; it maps output into its own variables with JSON Pointers, in whatever syntax it likes. That is why builders of very different shapes can all implement FCP:

| Builder style | How an action appears |
|---|---|
| Closed palette | One generic "external action" step whose transitions are generated from the outcomes. |
| Port-based canvas | One port per outcome. |
| Rule-evaluating | Outcomes become event or condition routes. |
| Multi-output automation nodes | Outcomes become named outputs. |
| Screen-based forms | Outcomes become allowed navigation targets. |
| USSD or IVR menu engine | The outcome chooses the next menu or prompt. |

See the [Charter](../../CHARTER.md) for the full list of non-goals.

## 1.7 Levels and profiles

Partial implementations are legitimate. A system with one read-only action can be conformant at the `core` level in about a day: one manifest, one POST handler, and an idempotency table for actions that change things.

| Level or profile | Adds |
|---|---|
| `core` | Manifest, calls, declared outcomes, problems, idempotency, security baseline. |
| `async` | Pending outcomes: status URL polling and signed resume callbacks. |
| `triggers` | Subscriptions and signed CloudEvents that start or wake runs. |
| `options` | Dynamic pickers for input fields, with explicit dependencies. |
| `conversational` | Channel and person context on request, and a `choices` output convention. |
| `realtime` | Tight deadlines for voice, USSD and live screens. |
| `test_mode` | Calls with no real-world effect; forced outcomes for simulation. |
| `worker_pull` | Systems behind firewalls fetch work from the host. |
| `http_signatures` | RFC 9421 signatures on requests, for regulated systems. |

Every FCP action also maps mechanically to an MCP tool ([chapter 14](14-mcp-binding.md)), so one integration serves deterministic flows and AI agents alike.
