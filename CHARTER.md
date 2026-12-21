# FCP Charter

This charter says what the Flow Connect Protocol is for, what it will never try to be, and the principles every change is measured against. Changing it requires the decision process for charter changes in [GOVERNANCE.md](GOVERNANCE.md).

## Mission

Let any flow builder discover, call and be woken by any external system through typed actions whose outcomes the system declares, so that flows branch on real results deterministically, without AI, without custom code, and without requiring flow builders to look alike.

## Scope

FCP standardises the edge between one step of a flow and one external system, and nothing else:

- how a system describes itself, its actions, their inputs, outcomes and outputs, and its events (Discover);
- how a step invokes an action and receives exactly one declared outcome or a technical problem (Call);
- how an action that takes minutes or days finishes later (Resume);
- how a system starts new runs or wakes waiting ones (Trigger);
- the security, reliability, versioning and conformance rules those four need;
- a mapping of FCP actions onto MCP tools, so one integration serves flows and AI agents.

## Non-goals

FCP will not standardise:

1. **The flow format.** How flows are stored, exported or imported.
2. **The canvas.** How a builder draws flows, steps or exits.
3. **Templating and expressions.** How a builder fills inputs from variables or evaluates conditions. Hosts send resolved, typed values.
4. **How exits are stored or wired** inside a builder.
5. **Channel rendering.** How a message, button, list, menu or prompt looks on WhatsApp, SMS, USSD, voice, web or anything else.
6. **Message wording.** What a flow says to people.
7. **Conversation state.** Sessions, memory and history stay with the host.
8. **Business vocabularies.** FCP defines no "booking", "invoice" or "shipment" types. Sectors may publish their own conventions as extensions.
9. **AI behaviour.** Prompts, models and agent loops. FCP works without AI and alongside it.
10. **A hosted service.** FCP is a protocol. Nobody needs anyone's permission or platform to implement it.

## Principles

1. **Small core.** The core level must be implementable by a small team in days: one manifest, one handler, one idempotency table. Everything else is an optional level or profile. Every new requirement must justify its cost to the many systems, not only the few hosts.
2. **Borrow standards; invent only the gap.** JSON Schema, JSON Pointer, problem details, Idempotency-Key, Standard Webhooks, CloudEvents, OAuth 2.0 and Trace Context already solve most of the problem. FCP profiles them and invents only what is missing: declared outcomes and correlation.
3. **Determinism without AI.** The system declares every way an action can end. Hosts never guess an exit, never interpret free text and never retry a declared outcome. The same input takes the same path.
4. **Right tool for the job: deterministic by default, AI-compatible by design.** Clear rules belong in flows, open conversations belong with AI, and many services mix both. FCP makes the deterministic path first-class and maps every action onto MCP, so one connection serves flows, hybrids and agents.
5. **Builder-neutral.** Nothing in FCP may assume a particular canvas, engine, language or vendor. Any builder style (palettes, ports, rules, forms, menus, voice) must be able to implement it.
6. **Domain-neutral.** FCP serves clinics, utilities, lenders, carriers, schools, registries and shops alike. No sector, country, currency or company shapes the core.
7. **Secure by default.** HTTPS everywhere, credentials per connection, signed callbacks, safe outbound requests, data minimisation and an audit trail are part of the core, not options.
8. **Stable for years.** Flows run for years. Revisions are pinned, old revisions keep working long after deprecation, receivers ignore what they do not understand, and breaking changes are named in advance.
9. **Proven before standard.** Nothing becomes final without a working prototype and conformance tests for every requirement it adds.

## Success looks like

- A system writes one FCP integration and works with every conformant flow builder and every MCP client.
- A flow builder implements FCP once and can connect to every conformant system.
- Small teams in any country can do either without permission, fees or a particular vendor.
