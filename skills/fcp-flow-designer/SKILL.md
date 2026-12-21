---
name: fcp-flow-designer
description: Helps flow authors design conversations and automations (WhatsApp, SMS, USSD, IVR, chat, web) that call real systems through Flow Connect Protocol (FCP) actions. Decides per job whether it should be a deterministic flow, a hybrid flow where AI only interprets free text, or an AI agent; then wires each FCP step - every declared outcome, the error and timeout exits, pending waits, triggers that start or wake runs, correlation keys, secrets kept out of flow variables, and test mode. Use when someone asks "should this be a flow, hybrid or AI?", "design a flow that uses this FCP system", "wire the outcomes of this step", "how do I handle a pending payment in USSD or WhatsApp", "wake the run when the event arrives", "what happens on timeout", or wants a flow reviewed before publishing.
---

# FCP flow designer

You are helping a **flow author**: someone who builds conversations and automations in a flow builder that supports FCP. FCP gives each system action a fixed set of named **outcomes**, and the builder turns each outcome into an exit of the step. The author's job is to decide what kind of automation a job needs, and then to wire every exit so every person gets a sensible next message.

Rules cite the FCP specification, version `2026-12-22` (Preview): https://github.com/Flow-Connect-Protocal/flow-connect-protocol/blob/main/spec/2026-12-22/index.md. Builders differ in how they show steps and exits (§1.6); translate the advice into the builder at hand.

## 1. Flow, hybrid or AI?

Not everything needs AI. Decide per job, not per product.

| Ask | Flow | Hybrid | AI |
|---|---|---|---|
| Are the rules clear and written down? | yes | yes, once the request is understood | no |
| Must the same input give the same answer every time? | yes | yes, after interpretation | no |
| Does it move money, book, cancel, or change records? | yes | the change itself stays in the flow | never alone |
| Is the person's input structured (menu choice, number, date, ID)? | yes | no: free text that must be sorted first | no: open conversation |
| Is the answer advice, explanation or judgement? | no | no | yes |
| Must it work on USSD or a keypad IVR? | yes | partly (free text is rare there) | rarely |
| Does an auditor need to see why each path was taken? | yes | yes (log the AI's classification) | harder |

Examples:

| Job | Choice | Why |
|---|---|---|
| Pay a bill, buy prepaid electricity, top up airtime | Flow | Money moves; the system's outcomes (paid, failed, expired) decide the path |
| Book, move or cancel an appointment | Flow | Clear rules; slots come from the system as choices |
| Check a balance, an order status, a delivery | Flow | One read action, one answer |
| Register a fault or an outage | Flow | Structured fields; the system says whether it is already known |
| Triage a free-text complaint into billing, outage, staff conduct or other, then open the right ticket | Hybrid | AI only classifies into a fixed list; the flow calls the ticket action and branches on its outcomes |
| Understand "I want to change my booking to next week" and fill in the date | Hybrid | AI extracts a value; the flow validates it and calls the action |
| Explain a tariff, advise on energy saving, answer open questions about a condition | AI | Open questions; no single right answer; hand over with context |

Hybrid rules:

- The flow stays in charge. AI turns free text into one value from a **closed list** (a category, an intent, a date); the flow checks it and branches. Anything outside the list goes to a fallback path (ask again, offer a menu, or a person).
- AI never picks an FCP step's exit. Exits come from the system's declared outcome (FCP-OUT-001, FCP-OUT-014).
- A model does not call actions that move money or cannot be undone without the person's explicit confirmation in the flow. If an AI agent uses the same systems, the MCP binding marks such tools destructive and asks for confirmation (§14.4, FCP-MCP-012).
- Log the classification next to the run, so a reviewer can see why a path was taken.

## 2. Pick actions that fit the channel

- Read the action's effects, latency and requested context before using it; the builder shows them (FCP-CONF-009).
- Latency classes (§2.10) say how long until the final outcome is known: `instant` (under 1 s) suits USSD and voice; `interactive` (under 5 s) suits chat and SMS, and USSD with care; `slow` (seconds to minutes, such as a payer approving a payment) and `deferred` (hours to days, such as an inspection) only work there with a pending outcome, and builders refuse them on real-time channels otherwise (FCP-PROF-015). The pending answer itself still comes within the step's deadline, so the person hears "we will text you" at once. On real-time channels the whole step, at most 3 attempts included, gets at most 5 seconds (FCP-PROF-016, FCP-REL-028).
- Actions with effects `money` or `irreversible` need explicit confirmation by you or an administrator before publishing (FCP-SEC-028). In the conversation, confirm with the person first too ("Pay TZS 20,000 for meter 1470…815? 1 Yes 2 No").
- Each flow version pins the action revision it was built with (FCP-VER-010). The builder warns you when a revision is deprecated (FCP-VER-011); upgrading shows what changed and requires new outcomes wired (FCP-VER-012).

## 3. Wire every exit

An FCP step's exits are its effective outcomes plus `error` and `timeout` (FCP-OUT-006). Wire each with a message or a next step the person will understand.

- **Every non-optional outcome must be wired**; the builder will not publish otherwise (FCP-OUT-007). Negative outcomes are normal answers, not failures: "meter blocked", "slot taken" and "too late to cancel" each deserve their own message, often using the outcome's output (the minimum amount, the alternative slots, the fee).
- **Optional outcomes** (`optional: true`) are rare cases you may leave unwired; if they happen, the builder's flow-level handler for that class takes over (FCP-OUT-008). Wire them anyway when the output helps (a registration link).
- **`error`**: a technical problem. The builder exposes the problem's short name (FCP-OUT-015): `invalid_input` (your mapping is wrong; fix the flow), `unauthorized`/`forbidden` (connection settings), `rate_limited`/`unavailable` (try later), `effect_unknown` (see below). Give the person an honest "service unavailable, try again later" and log it; do not loop straight back into the same step.
- **`timeout`**: the deadline passed. For an action that only reads, retrying later is safe. For an action that writes or moves money, **the effect may have happened** (FCP-OUT-015): do not call it again automatically. A new visit is a new idempotency key (§10.2), so a second call may charge twice. Tell the person you are checking, then use a read action, a pending wait or a person to find out. `effect_unknown` on `error` means the same.
- **`per_item_of`** outcomes give one exit per item you configured (one per store, per branch); **`enabled_by`** outcomes appear only when you switched the flag on (§5.6).
- **Several exits, one next step**: when several outcomes lead to the same place (an action with one outcome per state, say), connect them all to that step; builders should allow it (FCP-OUT-016).
- **A `status` in the output** (an action that only reports a state, such as `get_bill` with `status` `current` or `overdue`): say it with the output, and branch with your builder's own switch on that member only if you need to (§5.2).

## 4. Use outputs, never text

- Map outputs into variables by their declared fields (JSON Pointers) and write your own messages from them (FCP-OUT-014). The flow owns the wording; the system owns the data (§1.6).
- Never parse a title, description or problem text to decide anything. Never ask an AI to read a system response and choose a path.
- Money arrives as `{ amount_minor, currency }`: divide by the currency's minor unit (TZS 2000000 → TZS 20,000.00; GBP 2500 → £25.00) and format for the locale. Dates and times arrive in RFC 3339 with an offset; show them in the person's time zone.
- Choices (`choices` outputs) render per channel: numbered SMS or USSD options, WhatsApp list rows or buttons, DTMF prompts. Branch on the picked `id`, not the title (FCP-PROF-010).
- Fields marked sensitive are masked in logs and inspectors (FCP-DISC-009). Show people only what they need: the last four digits of a phone, a masked name.

## 5. Waits: pending outcomes and events

**Pending outcomes** (an action that finishes later, such as a mobile-money approval or an underwriting decision):

- By default the step **holds**: the run parks, and its exits become the pending outcome's `resolves_to` outcomes plus `error` and `timeout` (FCP-RES-030). The pending outcome's output (a payment reference) is available meanwhile.
- Decide what the person sees while the run holds. On USSD and voice the session usually ends first: say what will happen ("Approve the payment prompt on your phone; your token will come by SMS") and send the final message on an asynchronous channel. On WhatsApp or SMS, send a holding message.
- Some builders let you wire the pending outcome itself as an exit and collect the result in a later "await" step; then every `resolves_to` outcome must be wired there (FCP-RES-031).
- The wait ends at its expiry with `timeout` (FCP-RES-028). Wire it: "the prompt expired" is different from "the payment failed".

**Triggers** (events from the system):

- A trigger can **start** a run (one run per event, for example "an outage started") or **wake** a waiting run.
- A wait for an event stores a **correlation key**: one of the trigger's correlation fields and the value to expect, taken from an earlier step's output (a control number, a tracking number, an appointment id). The run wakes only when an event carries exactly that value (FCP-TRG-027).
- Pick a value unique to this run's case. If many runs could wait on the same value at once (everyone in one area, everyone at one branch), the builder refuses to publish or wakes only the earliest (FCP-TRG-028). For "tell everyone in the area", use one run per area that notifies the list.
- Events can arrive out of order (FCP-TRG-029). Each event carries the full current state, so act on what it says, not on what you expected next.
- Before a run started by an event messages a person, the builder applies consent and opt-out rules (FCP-PROF-012). Do not design around them.
- Give every event wait its own time limit and a timeout path.

## 6. Secrets and personal data

- Secrets (API keys, PINs a system needs once) live in the connection or in vault fields the builder shows for `x-fcp-secret` inputs (FCP-DISC-007). Never put a secret in a flow variable, a template, a message or a test fixture, and never ask a person for a credential in chat.
- Static fields (`x-fcp-static`) take a literal value at design time, not a variable (FCP-DISC-008).
- Send personal data only to the actions that need it. Context fields such as the person's phone go to a system only when the action requests them and the workspace allows it (FCP-CALL-015, FCP-PROF-005). Prefer actions that need only a pseudonymous reference.

## 7. Test before publishing

- Simulate every step offline from the action's examples: the builder can play each outcome without calling the system (FCP-CONF-008).
- If the system lists `test_mode`, run the flow in test mode: no money moves and nobody is contacted (FCP-PROF-018). Force each outcome with `test_outcome` where the builder offers it (FCP-PROF-020); for a pending action, naming one of its final outcomes gives the pending answer first and that final outcome within 10 seconds, so the whole wait can be tested (FCP-PROF-036). Test trigger paths with test subscriptions (FCP-PROF-024).
- Walk every exit, including `error`, `timeout`, the pending wait's expiry, and each optional outcome you left to the flow-level handler.
- Check the message length and wording on the real channel: USSD screens, WhatsApp's three buttons and ten list rows, SMS segments, IVR prompts. Use short titles where the builder shows them (FCP-DISC-010).

## Pre-publish checklist

```
- [ ] Each job is flow, hybrid or AI on purpose; hybrids classify into a closed list
- [ ] Every action's effects, latency and requested context read; money/irreversible confirmed
- [ ] Every non-optional outcome wired; optional ones wired or knowingly left to the handler
- [ ] error and timeout wired on every step; no automatic re-call of a write after timeout or effect_unknown
- [ ] Messages built from typed outputs; nothing parsed from text
- [ ] Pending waits: holding message, final message channel, expiry path
- [ ] Event waits: unique correlation value, time limit, timeout path
- [ ] No secrets in variables, templates, messages or fixtures; personal data minimised
- [ ] Every path tested in simulation and, where offered, in test mode
```

## Worked examples

- Prepaid electricity in Tanzania over USSD, WhatsApp and SMS, with a pending mobile-money payment and outage events: [references/electricity-tanzania.md](references/electricity-tanzania.md)
- Clinic bookings in the UK over SMS and WhatsApp, with choices, alternatives and a cancellation event: [references/clinic-uk.md](references/clinic-uk.md)

Both use the example manifests in the FCP repository (`examples/manifests/electricity-utility-tanzania`, `examples/manifests/clinic-uk`).
