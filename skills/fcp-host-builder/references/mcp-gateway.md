# MCP gateway (optional, level `mcp_binding`)

Chapter 14 of FCP `2026-12-22`. A gateway holds FCP connections and serves their actions as Model Context Protocol tools (MCP revision 2025-11-25 and later), so one integration serves flows, hybrid flows and AI agents. A gateway is an FCP host towards the system: every host requirement of the levels it claims applies (§14). It reuses the egress client, vault, manifest cache, executor and wait machinery you built for the flow runner.

## Mapping

| FCP | MCP |
|---|---|
| One connection | One MCP server, or one group of tools in an aggregating server |
| Action (current revision) | Tool; `name` = action `id`, optionally `{prefix}_` + id in aggregating servers (FCP-MCP-001) |
| `title`, `description` | Tool `title`, `description`, in the session's language |
| `input` | `inputSchema` without members marked `x-fcp-secret` or `x-fcp-static` and without members referenced by an outcome's `per_item_of` or `enabled_by` (FCP-MCP-007) |
| `outcomes` | `outputSchema` (below) |
| Result | `structuredContent` `{ outcome, output, item? }` + a text block with the same JSON, `isError: false` (FCP-MCP-003) |
| Problem (system or host-side) | `isError: true`, the problem's `type`, `title`, `detail` as text; never turned into an outcome (FCP-MCP-004) |
| `effects` | `annotations` (below) and `_meta` |
| `revision`, `effects`, `latency`, outcome classes | `_meta` under `org.flowconnectprotocol/` (FCP-MCP-006) |
| Triggers, options | Not mapped in this version |

## Output schema

FCP-MCP-002: an object schema requiring `outcome` and `output`, with a `oneOf` of one branch per outcome:

```json
{
  "type": "object",
  "required": ["outcome", "output"],
  "oneOf": [
    { "properties": { "outcome": { "const": "booked" }, "output": { "...": "the booked output schema" } } },
    { "properties": { "outcome": { "const": "slot_taken" }, "output": { "...": "the slot_taken output schema" } } }
  ]
}
```

Include pending outcomes as branches too (their result also arrives as a tool result). Inline or bundle the shared `$ref`s (`money`, `e164`…) so MCP clients do not have to resolve FCP URLs.

## Annotations

§14.4 (FCP-MCP-011):

| Annotation | Value |
|---|---|
| `readOnlyHint` | `true` exactly when `effects` is `["reads"]` |
| `destructiveHint` | `true` when `effects` contains `writes`, `money`, `irreversible` or an extension effect; otherwise `false` |
| `idempotentHint` | `true` only for read-only actions (each tool call is a new visit with a new key) |
| `openWorldHint` | `true` when `effects` contains `notifies_person` or `shares_data`; otherwise `false` |

```json
"_meta": {
  "org.flowconnectprotocol/revision": 3,
  "org.flowconnectprotocol/effects": ["writes", "notifies_person"],
  "org.flowconnectprotocol/latency": "interactive",
  "org.flowconnectprotocol/outcomes": { "booked": "success", "slot_taken": "negative", "not_registered": "negative" }
}
```

Ask the person for confirmation, or require the MCP client to, before running a tool whose effects include `money`, `irreversible` or `notifies_person` (FCP-MCP-012).

## What the model never sees

- Secrets, static values and the members referenced by `per_item_of` or `enabled_by` come from the gateway's configuration of the connection, never from the model (FCP-MCP-007). The last group is static for every host (FCP-OUT-011) even when the schema does not mark it `x-fcp-static`: those values decide which outcomes exist, so they stay fixed for the tool.
- The gateway builds `context` itself: `run_id` per MCP session, `step_id` per tool, `visit` counting that tool's calls in the session; never context values from the model (FCP-MCP-008).
- A new Idempotency-Key per tool call, reused for the gateway's own retries of that call (FCP-MCP-009). With the key derivation of §10.2 this follows from `visit` counting calls.
- Conversational context fields only under §13.1 as configured for the connection, never because a model asked (FCP-MCP-010).
- Manifest text goes into tool titles and descriptions as data (FCP-MCP-013, FCP-SEC-030); warn operators that MCP clients treat server-provided descriptions and annotations as untrusted.

## Results and pending outcomes

- Apply the §5.7 checks to every result before returning it (FCP-MCP-005). A failed check is an `isError: true` result with the host-side problem type.
- Pending: return the pending result as the tool result, `structuredContent` with `outcome`, `output` and `operation { id, expires_at }`; never expose `status_url` or the resume token (FCP-MCP-014).
- Offer a read-only tool `fcp_get_operation` taking `operation_id`, returning the pending result while pending and the final result once it exists (FCP-MCP-015). Scope it to operations started in the same session or tenant.
- If the MCP client supports task-augmented tool calls, you may run a pending action as a task that completes with the final result (FCP-MCP-016).
- Do not expose an action whose pending outcome you cannot follow; receive resumes or poll on the client's behalf as any FCP host does (FCP-MCP-017).

## Test checklist

- Tool list: one tool per current action revision; secrets, static members and `per_item_of`/`enabled_by` members absent from `inputSchema`; annotations match the table for `["reads"]`, `["writes"]`, `["money"]`, `["notifies_person"]`, an extension effect.
- A negative outcome returns `isError: false`; a 503 problem returns `isError: true`; an undeclared outcome returns `isError: true` with `undeclared_outcome`.
- Two calls of the same tool in one session send different Idempotency-Keys; a gateway retry of one call reuses its key.
- A model-supplied `context` or `contact.phone` argument is ignored. A `contact.phone` the gateway sends under FCP-MCP-010 carries `contact.phone_attestation` like any host's (FCP-PROF-040).
- A pending action returns `operation.id` and `expires_at` only; `fcp_get_operation` returns the final result after a resume.
