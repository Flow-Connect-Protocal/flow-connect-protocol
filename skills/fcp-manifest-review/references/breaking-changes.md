# Breaking and compatible changes

§11.2 of FCP `2026-12-22`. Saved flow versions and subscriptions pin the revision they were built against (FCP-VER-010), so a system can change an action without breaking a running flow, provided every breaking change goes into a new revision (FCP-VER-005).

## Breaking changes (need a new revision)

| Area | Breaking change |
|---|---|
| Input | a new required member; a member removed or renamed; a type, format or pattern narrowed; an enum value removed; a default changed; `x-fcp-static` or `x-fcp-secret` added |
| Outcomes | an outcome added that is not `optional`; an outcome removed or renamed; a class changed; `resolves_to` changed; `per_item_of` or `enabled_by` changed |
| Output | a member removed or renamed; a type changed; a required member made optional; an enum value added to a member flows branch on |
| Behaviour | `effects` widened (for example a read-only action now writes); latency class slowed; a context field becomes `required` |
| Triggers | the payload changes as Output does, including an enum value added to a payload member; `subject` or `correlation` changed; `filter` narrowed |

An enum value added to a trigger payload is breaking exactly as for an action output: flows that branch on the member have no path for it, so it needs a new trigger revision. `diff-manifests.mjs` reports it as breaking, and as a blocker inside an existing revision. Advise listing every value up front, or one trigger per kind of event.

## Compatible changes (keep the revision)

New optional input members; new output members; new `optional` outcomes; text and translations; new examples; looser input constraints; new context requests that are not `required`.

## Changes the table does not name

Judge these and explain your reasoning in the finding:

| Change | Suggested reading |
|---|---|
| An `optional` outcome made non-optional | Breaking in effect: flows that left it unwired cannot be republished (FCP-OUT-007), and running flows send it to the flow-level handler. Treat as breaking. |
| A non-optional outcome made `optional` | Compatible. |
| An enum value added to an input member | Compatible (looser input). |
| A new output member on an outcome whose schema has `additionalProperties: false` | Compatible by the table, but hosts holding the old cached manifest reject such results until they revalidate (FCP-VER-013, FCP-DISC-021). Ship the schema change first, the new member after `max-age`, or avoid closed outputs. |
| `effects` narrowed | Compatible for flows; confirm it is true (FCP-SEC-029). |
| Latency class made faster | Compatible. |
| A new `$ref` replacing an inline schema with the same meaning | Compatible if the accepted values are identical; check carefully. |
| A trigger's `delivery` loses `poll` | Breaking in effect for hosts that poll; treat as breaking. |
| A trigger's `filter` widened | Compatible. |
| `x-fcp-options` added or `depends_on` changed | Not breaking for running flows (values were fixed at design time); check FCP-OPT-002. |
| `x-fcp-sensitive` added | Compatible (affects masking only). |
| A context field request removed | Compatible for flows; the host just stops sending it. |

## Lifecycle rules

- Revision numbers increase and are never reused for a different declaration (FCP-VER-006).
- The old revision stays in the manifest with `deprecated: true` and a `sunset` date (M13), and names its successor in `replaced_by` (FCP-VER-007).
- The sunset date is at least 12 months after the day the revision is first published as deprecated, and the revision is served through the sunset date (FCP-VER-008). After it, calls get `unknown_revision` listing the revisions still served in `supported_revisions` (FCP-VER-009), and the revision may leave the manifest. A sunset set sooner: blocker on the sunset date.
- An announced sunset date may move later, never earlier (FCP-VER-008). Moved earlier: blocker.
- Removing a revision on or before its sunset date: blocker (FCP-VER-008).
- A new revision with no breaking change against the previous one: nit (unneeded churn for authors, who must upgrade steps by hand, FCP-VER-012).

## Manifest-level changes

| Change | Reading |
|---|---|
| `system.id` changed | A different system: every connection and trigger type changes. Blocker unless it is a deliberate new system. |
| `base_url` changed | Credentials only go to the origin of `base_url` (FCP-SEC-016); hosts move calls when they revalidate. Check that old and new both work during the cache window. |
| A capability removed | Breaking for flows that use that level (pending actions, triggers, options). |
| An auth method removed | Breaking for connections that use it; coordinate with account owners. |
| Default language changed (first of `languages`) | Every language map must contain the new default (M5); hosts fall back to it (FCP-DISC-002). |
| `connection_test` changed | Must still satisfy M11. |
| `http_signatures.required` turned on | Hosts without the profile can no longer connect (FCP-CONF-007). |
| Protocol version (`fcp`) moved to a newer version | Keep the previous version supported for at least 12 months (FCP-VER-004). |
