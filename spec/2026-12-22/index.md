# Flow Connect Protocol (FCP): Specification

**Version:** 2026-12-22 · **Status:** FINAL. Ready for production. The requirements of this version do not change; later changes are published as new dated versions.

> MCP connects AI to systems. FCP connects flows to systems.

The Flow Connect Protocol lets any flow builder (WhatsApp, SMS, USSD, IVR and chatbot builders, and workflow-automation tools) discover, call and be woken by any external system through typed actions. Each action declares a closed set of named outcomes, each with its own typed output, so a flow branches on real results deterministically: no AI, no custom code, and no requirement that builders look alike.

## Contents

| Chapter | Title | Requirement prefix |
|---|---|---|
| [01](01-overview.md) | Overview (non-normative) | — |
| [02](02-data-model.md) | Data model | `DISC` |
| [03](03-discover.md) | Discover | `DISC` |
| [04](04-call.md) | Call | `CALL` |
| [05](05-outcomes-and-errors.md) | Outcomes and errors | `OUT`, `ERR` |
| [06](06-resume.md) | Resume | `RES` |
| [07](07-triggers.md) | Triggers | `TRG` |
| [08](08-options.md) | Options | `OPT` |
| [09](09-security.md) | Security | `SEC` |
| [10](10-reliability.md) | Reliability | `REL` |
| [11](11-versioning-and-extensions.md) | Versioning and extensions | `VER` |
| [12](12-conformance.md) | Conformance | `CONF` |
| [13](13-profiles.md) | Profiles | `PROF` |
| [14](14-mcp-binding.md) | MCP binding | `MCP` |
| [A](appendix-a-problem-types.md) | Problem types | — |
| [B](appendix-b-examples.md) | Examples (non-normative) | — |

Machine-readable companions:

- [`requirements.json`](requirements.json): every requirement with its ID, chapter, level, role and keyword. Generated from this text by `npm run requirements`.
- [`/schema/2026-12-22/`](../../schema/2026-12-22/): JSON Schema 2020-12 for the manifest and every message.
- [`/examples/`](../../examples/): example manifests and messages. All of them validate (`npm run validate`).

## Conventions

The key words "MUST", "MUST NOT", "REQUIRED", "SHALL", "SHALL NOT", "SHOULD", "SHOULD NOT", "RECOMMENDED", "NOT RECOMMENDED", "MAY", and "OPTIONAL" in this document are to be interpreted as described in BCP 14 ([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119), [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174)) when, and only when, they appear in all capitals, as shown here.

### Requirement IDs

Every normative requirement has its own line with a stable ID, the role it binds and the conformance level it belongs to. In the Markdown source a requirement line looks like this:

```markdown
- **[FCP-REL-002]** _(host · core)_ A host MUST send an `Idempotency-Key` header ...
```

- The ID has the form `FCP-<PREFIX>-<NNN>`. Prefixes: `DISC`, `CALL`, `OUT`, `ERR`, `RES`, `TRG`, `OPT`, `SEC`, `REL`, `VER`, `CONF`, `PROF`, `MCP`.
- The role is `system`, `host` or `both`.
- The level is one of `core`, `async`, `triggers`, `options`, a profile (`conversational`, `realtime`, `test_mode`, `worker_pull`, `http_signatures`), or `mcp_binding`.
- IDs are never reused or renumbered. A withdrawn requirement keeps its ID, marked withdrawn, so conformance tests that cite it stay traceable.
- Text outside requirement lines is explanatory. Upper-case BCP 14 keywords appear only in requirement lines (and in this conventions section); a check in `npm run validate` enforces this.

### Precedence

Where the prose and a JSON Schema in `/schema/2026-12-22/` disagree, the prose wins and the disagreement is a defect to report. Examples are non-normative.

### Notation

- `{base_url}` and similar braces stand for values taken from the manifest or from an earlier message.
- "Member" and "object" are used as in [RFC 8259](https://www.rfc-editor.org/rfc/rfc8259).
- A JSON Pointer ([RFC 6901](https://www.rfc-editor.org/rfc/rfc6901)) "into the input" is evaluated against the `input` object of a call; "into the payload" against an event's `data`.
- HTTP terms follow [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110).

## Terminology

| Term | Meaning |
|---|---|
| **System** | Any owner of an API that offers actions or triggers through FCP: a clinic, a utility, a lender, a carrier, a registry, a shop. |
| **Host** | Any flow builder together with the runner that executes its flows. |
| **Flow author** | The person who builds a flow in a host. |
| **Connection** | The host's stored binding to one account on one system: manifest URL, credentials, signing secret(s) and limits. Created once per tenant and reused by every step that uses that system. |
| **Manifest** | The JSON document a system publishes to declare itself, its authentication, actions and triggers. |
| **Action** | One operation a system offers. A host renders each action as one step. |
| **Revision** | An integer version of one action or trigger. Saved flows pin the revision they were built against. |
| **Outcome** | One declared way an action can end, with a name, a class and a typed output. |
| **Exit** | A branch out of a step in a host. Each effective outcome is an exit, plus the reserved exits `error` and `timeout`. |
| **Run** | One execution of a flow. |
| **Step** | One node of a flow. A step that uses an action is an action step. |
| **Visit** | One entry of a run into a step. Loops create several visits of the same step. |
| **Operation** | The work behind a pending outcome, identified by the system and polled at its status URL. |
| **Wait** | The host's record that a run is waiting for an operation's final outcome or for an event. |
| **Trigger** | An event type a system can deliver. Events start runs or wake waiting runs. |
| **Problem** | A technical failure, reported as RFC 9457 problem details from a closed list of types. |
| **Level** | A named set of features an implementation can claim: `core`, `async`, `triggers`, `options`. |
| **Profile** | An optional set of features for a particular kind of host or system: `conversational`, `realtime`, `test_mode`, `worker_pull`, `http_signatures`. |
| **Tenant** | The account inside a host (a business or workspace) that owns flows and connections. |

## Constants

| Constant | Value |
|---|---|
| Protocol version | `2026-12-22` |
| Version header | `FCP-Version` |
| Well-known manifest path | `/.well-known/fcp` (IANA registration pending) |
| Problem type base URI | `https://flowconnectprotocol.org/problems/` (domain registration pending) |
| Schema base URI | `https://flowconnectprotocol.org/schema/2026-12-22/` |
| MCP `_meta` prefix | `org.flowconnectprotocol/` |

The domain `flowconnectprotocol.org` is not yet registered by the project. Until it is, the URIs above are identifiers only; implementations never dereference them.

## References

Normative:

- [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119), [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174): requirement keywords.
- [RFC 8259](https://www.rfc-editor.org/rfc/rfc8259): JSON. [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110): HTTP semantics. [RFC 8446](https://www.rfc-editor.org/rfc/rfc8446) / [RFC 5246](https://www.rfc-editor.org/rfc/rfc5246): TLS.
- [JSON Schema 2020-12](https://json-schema.org/draft/2020-12): schemas. [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901): JSON Pointer.
- [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457): problem details.
- [RFC 8615](https://www.rfc-editor.org/rfc/rfc8615): well-known URIs.
- [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339): dates and times. [BCP 47](https://www.rfc-editor.org/info/bcp47): language tags. IANA time zone database. [ITU-T E.164](https://www.itu.int/rec/T-REC-E.164): phone numbers. ISO 4217: currencies.
- [RFC 9651](https://www.rfc-editor.org/rfc/rfc9651): structured field values (for `Idempotency-Key`).
- The IETF HTTPAPI working group's "Idempotency-Key HTTP Header Field" specification, cited for its semantics (key per request, stored response, 409 while in flight, 422 on reuse with a different request). It was still an Internet-Draft when this text was written.
- [RFC 6749](https://www.rfc-editor.org/rfc/rfc6749) section 4.4: OAuth 2.0 client credentials grant.
- [Standard Webhooks](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md) v1: signing of resumes and events.
- [CloudEvents 1.0](https://github.com/cloudevents/spec): event envelope, JSON format.
- [W3C Trace Context](https://www.w3.org/TR/trace-context/): `traceparent`, `tracestate`.

Normative for profiles only:

- [RFC 9421](https://www.rfc-editor.org/rfc/rfc9421): HTTP Message Signatures (`http_signatures`). [RFC 9530](https://www.rfc-editor.org/rfc/rfc9530): digest fields.
- [Model Context Protocol](https://modelcontextprotocol.io/specification/) (revision 2025-11-25 or later): the MCP binding.

Informative: [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html), [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785) (JSON canonicalization, one way to fingerprint requests), [RFC 8588](https://www.rfc-editor.org/rfc/rfc8588) (SHAKEN, one way a network attests a voice caller ID), [Language Server Protocol](https://microsoft.github.io/language-server-protocol/) (the precedent for standardising only a seam).
