<p align="center"><img src="assets/fcp-logo.svg" width="88" height="88" alt="FCP logo"></p>

# Flow Connect Protocol (FCP)

> **MCP connects AI to systems. FCP connects flows to systems.**

Created by [Momo Telecommunications](https://momo.tz), the company behind [Momo Business](https://business.momo.tz), and developed in the open by the FCP community.

**Status: Final, version 2026-12-22.** Ready for production. The requirements of this version do not change: new features and fixes arrive as new dated versions, and every action and trigger carries its own revision, so a running flow never breaks. Build on it and tell us what you find.

Website: [business.momo.tz/fcp](https://business.momo.tz/fcp) · Organisation: [github.com/Flow-Connect-Protocal](https://github.com/Flow-Connect-Protocal)

## FCP in 30 seconds

A **flow** is the step-by-step logic behind a WhatsApp menu, an SMS conversation, a USSD service, a phone menu or an automation. Sooner or later a flow has to ask an outside **system** something: is this slot free, what is this bill, was the payment received?

Today every flow builder does that with its own generic HTTP block, and every author guesses what the answer means. FCP replaces the guessing with a small contract:

1. The system publishes a **manifest** listing its **actions**.
2. Each action declares every way it can end (its **outcomes**, such as `booked`, `slot_taken` or `under_review`) and the typed output of each.
3. The flow builder draws one exit per outcome. At run time the system answers with exactly one outcome; the builder checks it and follows that exit.

Same input, same path, every time. No AI in the loop, no custom code, and no requirement that flow builders look alike.

## Why FCP exists

FCP was born inside Momo Business, the platform Momo Telecommunications built to connect businesses with their customers on WhatsApp, SMS, phone calls and AI agents. Again and again, businesses asked us to connect their flows to their own systems: a clinic's booking calendar, a shop's stock list, a lender's loan desk, a dispatcher's ride queue. Every connection was built by hand. A flow called an API, got back a block of data, and someone had to guess where the answer was. Inside one product we had grown four different ways to call outside systems, and no clean way for a flow to wait for an answer that takes minutes or days.

AI agents had just been given a common language for this, the Model Context Protocol. Flows, which must work without AI, had nothing. So we set out to make it cleaner: first for ourselves, then for everyone. Because every flow builder and every business hits the same wall, we made FCP an open standard, free for anyone to use, implement and improve.

## Not everything needs AI

In a world rushing to put AI everywhere, we believe not everything has to be AI. Confirming a payment, booking a slot or checking a balance should give the same answer every time: fast, cheap and auditable. Some jobs are best as a clear flow, some need AI to understand people, and many are a mix of both. The skill is knowing when to use a flow, when to go hybrid and when to hand over to AI.

- **Flow**: the rules are clear. Payments, bookings, balances, status checks. Same answer every time.
- **Hybrid**: the flow stays in charge; AI helps understand free text or choose a path.
- **AI**: open conversations, advice, and situations no flow can predict.

AI protocols such as MCP serve the third case. FCP serves the gap they leave: deterministic flows that still need to talk to real systems. And because every FCP action can also be exposed as an MCP tool, one connection serves flows, hybrids and AI agents alike.

## The four verbs

Everything runs over stateless HTTPS and JSON. Every exchange is one round trip: no sessions, no handshakes.

| Verb | Who calls whom | What happens |
|---|---|---|
| **Discover** | builder → system | Fetch the manifest (recommended at `/.well-known/fcp`): actions, outcomes, triggers, authentication. Cacheable with `ETag`. |
| **Call** | builder → system | `POST {base_url}/actions/{id}`. The answer is one declared outcome with typed output, a pending outcome (HTTP 202) to wait on, or a technical problem from a short, closed list. |
| **Resume** | both | Finish a pending outcome later: the builder polls a status URL, or the system pushes the final outcome back, signed. |
| **Trigger** | system → builder | Signed CloudEvents that **start** a new run or **wake** a run that is waiting for news about the same order, bill or ticket. |

## A tiny example

A water utility publishes a manifest. The JSON below is complete and valid, if minimal:

```json
{
  "fcp": "2026-12-22",
  "system": { "id": "example.citywater", "name": { "en": "CityWater" } },
  "base_url": "https://api.citywater.example/fcp",
  "languages": ["en"],
  "capabilities": ["core"],
  "auth": [{ "type": "api_key", "in": "header", "name": "X-Api-Key" }],
  "connection_test": "whoami",
  "actions": [
    {
      "id": "whoami", "revision": 1, "title": { "en": "Check connection" },
      "effects": ["reads"], "latency": "instant",
      "input": { "type": "object", "properties": {} },
      "outcomes": [{ "name": "connected", "class": "success", "title": { "en": "Connected" }, "output": { "type": "object" } }],
      "examples": [{ "input": {}, "outcome": "connected", "output": {} }]
    },
    {
      "id": "get_bill", "revision": 1, "title": { "en": "Look up a water bill" },
      "effects": ["reads"], "latency": "instant",
      "input": {
        "type": "object", "required": ["account_number"],
        "properties": { "account_number": { "type": "string", "title": "Account number" } }
      },
      "outcomes": [
        {
          "name": "found", "class": "success", "title": { "en": "Bill found" },
          "output": {
            "type": "object", "required": ["amount_due", "due_date"],
            "properties": {
              "amount_due": { "$ref": "https://flowconnectprotocol.org/schema/2026-12-22/defs.schema.json#/$defs/money" },
              "due_date": { "type": "string", "format": "date" }
            }
          }
        },
        { "name": "account_not_found", "class": "negative", "title": { "en": "Account not found" }, "output": { "type": "object" } }
      ],
      "examples": [
        { "input": { "account_number": "0451-22871" }, "outcome": "found",
          "output": { "amount_due": { "amount_minor": 125050, "currency": "KES" }, "due_date": "2027-04-02" } }
      ]
    }
  ]
}
```

A flow builder renders `get_bill` as a step with four exits: `found`, `account_not_found`, and the two exits every step has, `error` and `timeout`. When a person reaches the step:

```http
POST /fcp/actions/get_bill HTTP/1.1
Host: api.citywater.example
X-Api-Key: <key>
FCP-Version: 2026-12-22
Idempotency-Key: "7rWQe9bS1xk0tqGhM3yP2a"
Content-Type: application/json

{
  "revision": 1,
  "input": { "account_number": "0451-22871" },
  "context": { "run_id": "run_7Kx2b", "step_id": "lookup_bill", "visit": 1,
               "locale": "en-KE", "timezone": "Africa/Nairobi", "deadline_ms": 2500, "mode": "live" }
}
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{ "outcome": "found", "output": { "amount_due": { "amount_minor": 125050, "currency": "KES" }, "due_date": "2027-04-02" } }
```

"Account not found" is a declared outcome returned with HTTP 200, not a 404 that the builder has to interpret. The builder validates `output` against the `found` schema and follows the `found` exit.

## Examples

Nine fictional systems, every one validated on each change by `npm run validate`:

| Example | Sector and country | Highlights |
|---|---|---|
| [`clinic-uk`](examples/manifests/clinic-uk/manifest.json) | Health, United Kingdom | Dependent pickers, choices, Welsh and English |
| [`water-utility-kenya`](examples/manifests/water-utility-kenya/manifest.json) | Water, Kenya | USSD-sized actions, outcome enabled by a flag |
| [`water-utility-tanzania`](examples/manifests/water-utility-tanzania/manifest.json) | Water and sanitation, Tanzania | Payment control numbers, leak report that waits for an inspection, payment event |
| [`electricity-utility-tanzania`](examples/manifests/electricity-utility-tanzania/manifest.json) | Prepaid electricity, Tanzania | Mobile-money purchase that waits for the payer's PIN, then issues a token |
| [`coop-lender-brazil`](examples/manifests/coop-lender-brazil/manifest.json) | Credit cooperative, Brazil | Underwriting that takes days, signed requests |
| [`parcel-carrier-mexico`](examples/manifests/parcel-carrier-mexico/manifest.json) | Logistics, Mexico | Five-way tracking, webhook and poll events |
| [`school-fees-nigeria`](examples/manifests/school-fees-nigeria/manifest.json) | Education, Nigeria | Phone number requested with a purpose, fee payments |
| [`civic-registry-india`](examples/manifests/civic-registry-india/manifest.json) | Public registry, India | Consent that waits for the resident |
| [`retail-stock-indonesia`](examples/manifests/retail-stock-indonesia/manifest.json) | Retail, Indonesia | One exit per store, a deprecated revision beside its successor |

[`examples/messages`](examples/messages/) holds 45 request and response exchanges, from manifest fetches to signed resumes and events. [Appendix B](spec/2026-12-22/appendix-b-examples.md) walks through a prepaid electricity purchase end to end.

## Build with your AI assistant

FCP ships [Agent Skills](skills/README.md): folders with a `SKILL.md` that teach a coding assistant (Claude Code, Codex, Cursor and others) to build and review FCP correctly in your own codebase, in any language. Every rule they state cites its requirement ID in the specification.

| Skill | What it does |
|---|---|
| [`fcp-system-builder`](skills/fcp-system-builder/SKILL.md) | Turns an existing API into an FCP system: actions, outcomes, typed outputs, the manifest, the call handler, idempotency, pending outcomes and triggers. Includes a manifest template and a validator wrapper. |
| [`fcp-host-builder`](skills/fcp-host-builder/SKILL.md) | Adds FCP to a flow builder: connections, discovery and caching, one generic FCP step, retries and deadlines, waits and resumes, a trigger inbox, SSRF-safe egress, an optional MCP gateway, and a test plan. |
| [`fcp-flow-designer`](skills/fcp-flow-designer/SKILL.md) | Helps flow authors decide flow, hybrid or AI for each job, and wire every outcome, error, timeout, wait and trigger. Worked examples for USSD, WhatsApp and SMS. |
| [`fcp-manifest-review`](skills/fcp-manifest-review/SKILL.md) | Reviews a manifest or a change between two versions: validation, outcome coverage, effects, privacy, security and breaking changes, with findings ranked blocker, should-fix or nit. |

**Install.** Copy a skill folder into `~/.claude/skills/` (for all your projects) or into `.claude/skills/` inside a project:

```sh
cp -R skills/fcp-system-builder ~/.claude/skills/
```

Other assistants that read `SKILL.md` folders install them the same way, in their own skills folder. Any assistant can also read [`llms.txt`](llms.txt), an index of the specification, or [`llms-full.txt`](llms-full.txt), the whole specification in one file.

**Then ask, for example:**

- "Make my orders API an FCP system."
- "Add an FCP step to our flow builder."
- "Should this be a flow, hybrid or AI?"
- "Review this manifest."

## Repository map

| Path | Contents |
|---|---|
| [`spec/2026-12-22/`](spec/2026-12-22/index.md) | The specification, version 2026-12-22 (Final): 14 chapters and 2 appendices. Every requirement has a stable ID. Each version has its own dated folder; the next one is prepared in `spec/draft/` ([CONTRIBUTING.md](CONTRIBUTING.md#versions-and-folders)). |
| [`spec/2026-12-22/requirements.json`](spec/2026-12-22/requirements.json) | All requirements, machine-readable, generated from the chapters. |
| [`schema/2026-12-22/`](schema/2026-12-22/) | JSON Schemas (2020-12) for the manifest and every message. |
| [`examples/`](examples/) | Example manifests and messages. |
| [`skills/`](skills/) | AI skills (Agent Skills, `SKILL.md`) that teach coding assistants to build FCP systems and hosts, design flows and review manifests. |
| [`llms.txt`](llms.txt) · [`llms-full.txt`](llms-full.txt) | The specification indexed and in one file, for AI tools. |
| [`AGENTS.md`](AGENTS.md) | Rules for AI coding agents working on this repository. |
| [`scripts/`](scripts/) | `validate` (schemas, manifests, messages, requirements), `requirements`, `sign-examples`, `build:llms`. |
| [`assets/`](assets/) | The FCP logo. The full logo kit is in the [organisation repository](https://github.com/Flow-Connect-Protocal/.github/tree/main/brand). |
| `packages/` | Reserved for reference implementations. Empty for now. |
| [`legal/`](legal/LEGAL-TODO.md) | Open legal and administrative tasks. |

```sh
npm install
npm run validate
```

Node.js 20 or later.

## Why FCP, and not…

**…MCP?** MCP connects AI models to tools, and a model reads whatever comes back. A flow cannot read: it needs a closed list of exits, typed outputs, safe retries, waits that last days and events that wake it up, all without a model in the loop. FCP adds exactly that. And every FCP action maps one-to-one onto an MCP tool ([chapter 14](spec/2026-12-22/14-mcp-binding.md)), so a system builds one integration for flows and agents.

**…OpenAPI?** OpenAPI describes the shape of any HTTP API, which is why a builder still cannot tell which response means which path: every API uses status codes and error bodies its own way. Nor does OpenAPI define waiting, waking, idempotency or signing. FCP is a narrow contract on top of plain HTTP. A system can still describe its FCP endpoints in OpenAPI.

**…our own webhooks?** That is the M × N problem: every builder has its own HTTP block, every system integration is hand-built, and the security is whatever each team remembers (unsigned callbacks, whole conversations posted to arbitrary URLs, no protection against requests to internal addresses). FCP makes these one well-tested pattern.

**…a standard for whole flows?** Builders differ on purpose. Canvases, rule engines, USSD menus and voice prompts each suit their channel, and attempts to standardise whole flow formats have struggled for decades. The edge between a step and a system is what they all share, so that is all FCP standardises, the way the Language Server Protocol standardised only the edge between an editor and a language.

**…who owns it?** Nobody controls it alone. The specification and code are Apache-2.0, free to implement with no fees. Decisions are made in public and recorded; core maintainer seats are held by individuals, and no employer may hold more than one third of them, including the one that started FCP ([GOVERNANCE.md](GOVERNANCE.md)). The trademark policy exists only so that "FCP compatible" means something ([TRADEMARK.md](TRADEMARK.md)). The aim is to move FCP to a neutral foundation.

## Get involved

- Read the [specification](spec/2026-12-22/index.md) and the [charter](CHARTER.md).
- Ask and discuss in [GitHub Discussions](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/discussions).
- Built something with FCP? File an [implementation report](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/issues/new?template=implementation-report.yml).
- Propose a change through an FCP Enhancement Proposal: see [CONTRIBUTING.md](CONTRIBUTING.md).
- [GOVERNANCE.md](GOVERNANCE.md) · [MAINTAINERS.md](MAINTAINERS.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [SECURITY.md](SECURITY.md) · [TRADEMARK.md](TRADEMARK.md) · [CHANGELOG.md](CHANGELOG.md)

## Contributors

Thank you to everyone who has improved FCP. Every merged contribution is listed here, newest first.

| Contributor | Contribution |
|---|---|
| <a href="https://github.com/olaf6630"><img src="https://avatars.githubusercontent.com/u/218727472?v=4&s=64" width="32" height="32" alt=""></a> [@olaf6630](https://github.com/olaf6630) | First outside contribution: named `invalid_input` (400) as the answer to a malformed `Idempotency-Key`, with an example ([#5](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/pull/5)) |

Want to be next? Issues labelled [good first issue](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/labels/good%20first%20issue) are a good place to start; see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licensing

- The specification text in [`spec/`](spec/), the JSON Schemas, the examples and all code are licensed under the [Apache License 2.0](LICENSE).
- Documentation prose outside `spec/` (this README, the charter, the governance and contribution guides) is licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

See [NOTICE](NOTICE). Contributions are accepted under the same terms, with a Developer Certificate of Origin sign-off ([CONTRIBUTING.md](CONTRIBUTING.md)).

## Contact

- Partnerships and questions: [business.momo.tz/contact-sales](https://business.momo.tz/contact-sales) or [business@momo.tz](mailto:business@momo.tz)
- Discussions: [github.com/Flow-Connect-Protocal/flow-connect-protocol/discussions](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/discussions)
- Security: see [SECURITY.md](SECURITY.md); never report vulnerabilities in public issues.

## Credits

Created by [Momo Telecommunications](https://momo.tz), the company behind [Momo Business](https://business.momo.tz), and developed in the open by the FCP community.

FCP stands on the work of others: JSON Schema, the IETF's HTTP, problem-details and idempotency work, Standard Webhooks, CloudEvents, W3C Trace Context, OAuth 2.0, the Language Server Protocol and the Model Context Protocol.
