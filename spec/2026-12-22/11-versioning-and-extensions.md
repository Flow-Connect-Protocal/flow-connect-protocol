# 11. Versioning and extensions

Flows run for years. A saved flow has to keep working after the system ships new features, after FCP itself moves on, and after a host adds extensions. FCP has three version layers, each with its own rules: the protocol version (a date), the revision of each action and trigger (an integer), and namespaced extensions with stages of maturity.

## 11.1 Protocol version

The protocol version is the date this specification was published, written `YYYY-MM-DD`. This version is `2026-12-22`, a final version: its requirements, schemas and examples do not change, and a published version takes only editorial fixes that change no requirement. Each version lives in its own folders, `spec/2026-12-22/` and `schema/2026-12-22/`, and its schemas have `$id`s under `https://flowconnectprotocol.org/schema/2026-12-22/`; the next version is prepared in `draft/` folders. Hosts send it on every request; systems answer with the version they speak.

```http
FCP-Version: 2026-12-22
```

A host that sends a version the system does not support receives `unsupported_version` listing `supported_versions`, and either retries with one it supports or reports the connection as incompatible.

- **[FCP-VER-001]** _(host · core)_ A host MUST send `FCP-Version` on every request it makes to a system, set to the protocol version the connection uses.
- **[FCP-VER-002]** _(system · core)_ A system MUST answer `unsupported_version` (400), listing every version it supports in `supported_versions`, when a request's `FCP-Version` is missing or not supported.
- **[FCP-VER-003]** _(both · core)_ Resumes and event deliveries MUST carry the `FCP-Version` of the connection.
- **[FCP-VER-004]** _(system · core)_ After a new protocol version is published, a system SHOULD keep supporting the previous one for at least 12 months.

## 11.2 Revisions

Every action and every trigger has an integer `revision`. Saved flow versions and subscriptions pin the revision they were built against, so a system can change an action without breaking a single running flow. A system serves old and new revisions side by side and marks the old one deprecated.

**Breaking changes** need a new revision:

| Area | Breaking change |
|---|---|
| Input | a new required member; a member removed or renamed; a type, format or pattern narrowed; an enum value removed; a default changed; `x-fcp-static` or `x-fcp-secret` added |
| Outcomes | an outcome added that is not `optional`; an outcome removed or renamed; a class changed; `resolves_to` changed; `per_item_of` or `enabled_by` changed |
| Output | a member removed or renamed; a type changed; a required member made optional; an enum value added to a member flows branch on |
| Behaviour | `effects` widened (for example a read-only action now writes); latency class slowed; a context field becomes `required` |
| Triggers | the payload changes as Output does, including an enum value added to a payload member; `subject` or `correlation` changed; `filter` narrowed |

An enum value added to a trigger payload is breaking exactly as it is for an action output: a flow that branches on the member has no path for the new value, so the trigger needs a new revision. Design for it up front: list every value the member can take in the first revision, or declare a separate trigger for each kind of event.

A deprecated revision carries `deprecated: true` and a `sunset` date (manifest check M13, [3.7](03-discover.md#37-manifest-checks)). The deprecation is announced on the day the manifest first publishes the revision as deprecated with a `sunset` date. The sunset date is at least 12 months after the announcement and never moves earlier, though it may move later. The revision is served through the sunset date and answered with `unknown_revision` after it, so authors always have at least a year to upgrade.

**Compatible changes** keep the revision: new optional input members; new output members; new `optional` outcomes; text and translations; new examples; looser input constraints; new context requests that are not `required`.

```json
{ "id": "reserve_item", "revision": 1, "deprecated": true, "sunset": "2028-06-30",
  "replaced_by": { "id": "reserve_item", "revision": 2 }, "...": "" }
```

- **[FCP-VER-005]** _(system · core)_ A system MUST publish a new revision for any breaking change listed in section 11.2, and MUST NOT make such a change to an existing revision.
- **[FCP-VER-006]** _(system · core)_ Revision numbers MUST increase, and a revision number MUST NOT be reused for a different declaration.
- **[FCP-VER-007]** _(system · core)_ A system SHOULD name the successor of a deprecated revision in `replaced_by`.
- **[FCP-VER-008]** _(system · core)_ A system MUST set the `sunset` date of a deprecated revision at least 12 months after the day it first published the revision as deprecated, MUST NOT move an announced sunset date earlier, and MUST keep serving the revision through its sunset date.
- **[FCP-VER-009]** _(system · core)_ After the sunset date a system MUST answer calls to the retired revision with `unknown_revision`, listing in `supported_revisions` the revisions of the action it still serves.
- **[FCP-VER-010]** _(host · core)_ A host MUST pin every published flow version to the revisions of the actions and triggers it uses, and MUST NOT move a published flow version to a new revision automatically.
- **[FCP-VER-011]** _(host · core)_ A host MUST warn the owners of flow versions that use a deprecated revision, and SHOULD show the `sunset` date and `replaced_by` target.
- **[FCP-VER-012]** _(host · core)_ When an author upgrades a step to a new revision, a host MUST show which input members and outcomes changed, and MUST require every new non-optional outcome to be wired before publishing.

## 11.3 Unknown members

Additive change is how FCP stays compatible: new optional members appear in manifests and messages, and old receivers ignore them. A receiver never fails because a sender is newer.

- **[FCP-VER-013]** _(both · core)_ A receiver MUST ignore object members it does not recognise in manifests, messages and problem details; this does not apply to an instance checked against a schema its sender declared closed, such as an output whose outcome schema sets `additionalProperties` to `false`.
- **[FCP-VER-014]** _(both · core)_ A receiver MUST NOT fail on an unknown value of an open vocabulary (effects, capabilities, context fields, auth types), and a host MUST NOT offer an auth type it does not know.
- **[FCP-VER-015]** _(host · core)_ A host MUST NOT pass values from unrecognised members of a result into flow variables.

## 11.4 Extensions

Extensions add features without waiting for a new protocol version. Each extension has a reverse-DNS id owned by its author, a version, and a stage. Its data lives in `ext` objects, keyed by the extension id, at the manifest, action, trigger, request, context, result or problem level.

```json
"extensions": [
  { "id": "com.example.geo", "version": "0.3.0", "stage": "experimental", "spec_url": "https://geo.example/fcp-ext" }
],
"ext": { "com.example.geo": { "regions": ["KE-30", "KE-47"] } }
```

| Stage | Meaning |
|---|---|
| `experimental` | May change or vanish without notice. Not used in production by default. |
| `beta` | Has a written specification and at least one host and one system implementing it. Changes are announced. |
| `stable` | Frozen. Changes need a new extension id or a new major version. A stable extension is a candidate for a later core protocol version through the FCP enhancement process. |

The names `fcp`, `org.flowconnectprotocol` and anything under `org.flowconnectprotocol.` are reserved for this project.

- **[FCP-VER-016]** _(both · core)_ Extension data MUST be placed only in `ext` objects, keyed by the extension's reverse-DNS id, and extension vocabulary values (effects, capabilities, context fields, auth types) MUST be reverse-DNS names.
- **[FCP-VER-017]** _(system · core)_ A system that uses an extension MUST declare it in the manifest's `extensions` with its id, version and stage.
- **[FCP-VER-018]** _(system · core)_ An extension MUST NOT change the meaning of a core member, and a system MUST answer correctly when a host ignores all extension data.
- **[FCP-VER-019]** _(host · core)_ A host SHOULD NOT act on extension data of an `experimental` extension in live mode unless an administrator enabled that extension.
- **[FCP-VER-020]** _(both · core)_ Implementers other than this project MUST NOT define extension ids under `org.flowconnectprotocol`.
