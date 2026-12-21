# Security policy

FCP is a protocol: most security problems will be in the specification itself (a requirement that, if followed, leaves implementations open to attack) or in the tooling in this repository. Both are in scope. Vulnerabilities in a particular FCP implementation should go to that implementation's maintainers first; tell us too if the cause is the specification.

## Reporting a vulnerability

**Please do not report security problems in public issues, pull requests or discussions.**

1. **Preferred:** use GitHub private vulnerability reporting at
   [github.com/Flow-Connect-Protocal/flow-connect-protocol/security/advisories/new](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/security/advisories/new).
2. **If you cannot use GitHub:** email [business@momo.tz](mailto:business@momo.tz) with the subject **"FCP security"**.

Please include what is affected (requirement IDs, schema files or scripts), how it can be exploited, its impact, and any suggested fix. If you need an encrypted channel, say so in a first message without details and we will arrange one.

## What happens next

| Step | Target |
|---|---|
| Acknowledgement | within 3 working days |
| First assessment and severity | within 10 working days |
| Fix or mitigation in the specification, or a published advisory | agreed with the reporter; normally within 90 days |

We will keep you informed, credit you in the advisory if you wish, and coordinate the disclosure date with you. Because FCP is implemented by many independent parties, fixes to the specification may need an embargo period so that implementers can update first.

## Scope

In scope:

- The specification in `spec/`, including requirements whose correct implementation is unsafe or whose omission makes attacks likely (for example server-side request forgery, replay, signature bypass, credential leakage across tenants or origins, data over-sharing).
- The JSON Schemas in `schema/` where they accept dangerous input that the specification says must be rejected.
- The scripts in `scripts/`.

Out of scope:

- Implementations of FCP maintained by others.
- The fictional example systems in `examples/` (their domains use the reserved `.example` top-level domain and do not exist). The example signing secret is public by design.

## Security of the protocol

The security baseline every implementation must meet is in [chapter 9 of the specification](spec/2026-12-22/09-security.md). A full threat model is planned before the first final version.
