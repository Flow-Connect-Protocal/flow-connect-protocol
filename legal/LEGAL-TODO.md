# Legal and administrative to-do

Open legal, naming and registration tasks for the Flow Connect Protocol. None of this is legal advice; each item needs a decision by the maintainers and, where marked, review by counsel.

Priority: **Urgent** (do now, risk grows daily), **Before final** (before the first final protocol version), **Later**.

## Names and marks

| # | Task | Priority | Notes |
|---|---|---|---|
| 1 | Clearance search for "Flow Connect Protocol" and "FCP" in classes 9 and 42 (and 35 if services are offered). | Urgent | "FCP" alone is a common acronym and may be weak or taken; the full name is the main mark. |
| 2 | File the word mark "Flow Connect Protocol" in Tanzania (BRELA). | Urgent | Home filing; can serve as the basis for an international application. |
| 3 | International filing through WIPO (Madrid Protocol), designating at least the United States, the European Union, the United Kingdom and Kenya. | Before final | Alternatively, national filings with the USPTO and EUIPO. |
| 4 | Regional filings in Africa: ARIPO (English-speaking member states) and OAPI (French-speaking member states). | Before final | Check which ARIPO members accept Madrid designations. |
| 5 | Kenya: confirm coverage through Madrid or file directly with KIPI. | Before final | |
| 6 | Have counsel review [TRADEMARK.md](../TRADEMARK.md) (currently marked DRAFT — PENDING LEGAL REVIEW), including the free self-certification terms. | Before final | |
| 7 | Record in writing that the originating organisation holds the marks and domains in trust for the project until they move to a neutral foundation, as [GOVERNANCE.md](../GOVERNANCE.md) states. | Before final | |
| 8 | Logo: design, then register as a figurative mark once stable. | Later | |

## Domains and namespaces

| # | Task | Priority | Notes |
|---|---|---|---|
| 9 | Register `flowconnectprotocol.org` and `flowconnectprotocol.dev` (and consider `.com`). | Urgent | Problem type URIs and schema `$id`s already use `https://flowconnectprotocol.org/`. Until it is registered, anyone could take it. |
| 10 | Serve the schemas and a page per problem type at their URIs once the domain exists. | Before final | Implementations never fetch them, but people will. |
| 11 | Create a dedicated GitHub organisation for the project and transfer this repository to it. | Before final | The repository starts at `github.com/Flow-Connect-Protocal/flow-connect-protocol`; GitHub redirects after a transfer. |
| 12 | Reserve package names: npm (`flow-connect-protocol` and an `@flowconnectprotocol` scope), PyPI, Packagist, crates.io, Maven Central, NuGet, pub.dev, RubyGems; Go modules follow the domain. | Urgent | Reserve before announcing to avoid squatting. |
| 13 | Reserve matching social and community handles where useful. | Later | |

## Licensing and intellectual property

| # | Task | Priority | Notes |
|---|---|---|---|
| 14 | Counsel review of the licence split: Apache-2.0 for specification text, schemas, examples and code; CC BY 4.0 for documentation prose outside `spec/`. Confirm the split is clear and enforceable under Tanzanian and Kenyan law and in the main implementer markets. | Before final | Also confirm the copyright line in [NOTICE](../NOTICE). |
| 15 | Patent position for people who implement the specification without using the project's code. Apache-2.0 grants a patent licence for contributions; decide whether an explicit patent commitment for specification implementers is needed. | Before final | Options include a non-assertion pledge by the originating organisation, or item 16. |
| 16 | Community Specification License 1.0 for the specification text. | **Optional / later** | Not a launch blocker. Revisit if implementers ask for clearer patent terms for specifications or if a foundation requires it. |
| 17 | DCO or CLA. The project uses the Developer Certificate of Origin. Confirm that a DCO is enough for a later move to a foundation, or decide to adopt a CLA. | Before final | |
| 18 | Confirm that no third-party text is copied into the specification beyond short quotations (Standard Webhooks, CloudEvents, IETF documents are cited, not copied). | Before final | |
| 19 | Confirm the example systems do not resemble real organisations closely enough to cause confusion. All use `.example` domains (RFC 2606) and are marked fictional. | Before final | The Tanzanian utility examples carry an "illustrative only" note in their descriptions. |

## Registrations with standards bodies

| # | Task | Priority | Notes |
|---|---|---|---|
| 20 | Register the well-known URI suffix `fcp` in the IANA "Well-Known URIs" registry (RFC 8615, expert review). | Before final | Needs a stable specification URL; the domain (item 9) first. |
| 21 | Register the `FCP-Version` header field in the IANA "Hypertext Transfer Protocol (HTTP) Field Name Registry" (RFC 9110, section 16.3), provisionally at first. | Before final | |
| 22 | Decide whether FCP needs its own media types (for example for manifests). Today it uses `application/json`, `application/problem+json` and `application/cloudevents+json`. | Later | Register with IANA if adopted. |
| 23 | List the CloudEvents extension attributes `fcpsubscription`, `fcprevision` and `fcpmode` with the CloudEvents project's documented extensions. | Later | Optional. |

## Organisation

| # | Task | Priority | Notes |
|---|---|---|---|
| 24 | Choose a neutral home: for example the Linux Foundation (Joint Development Foundation for specifications, or LF Projects), or another standards or open-source foundation. Agree timing and what transfers (marks, domains, repository). | Later | A charter-level decision under GOVERNANCE.md. |
| 25 | Data-protection review of the specification's privacy rules (data minimisation, `contact.ref`, audit records) against the Tanzania Personal Data Protection Act 2022, the Kenya Data Protection Act 2019, the GDPR and other major regimes. | Before final | FCP does not process data itself; the review checks that implementations can comply. |
| 26 | Set a dedicated address for code-of-conduct reports once the project domain exists. | Later | |
