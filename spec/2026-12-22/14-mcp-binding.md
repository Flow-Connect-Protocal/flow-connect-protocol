# 14. MCP binding

Flows and AI agents need the same systems. The [Model Context Protocol](https://modelcontextprotocol.io/specification/) (MCP) gives AI clients tools; FCP gives flows actions with declared outcomes. Because an FCP action already has a typed input, typed outputs per outcome and declared effects, it maps mechanically to an MCP tool. One integration then serves deterministic flows, hybrid flows that hand a choice to a model, and AI agents.

This chapter defines that mapping for a **gateway**: software that holds FCP connections and serves them as MCP tools. A gateway acts as an FCP host towards the system, so every host requirement of the levels it claims applies to it. A system may also serve MCP itself using the same mapping. The binding targets MCP revision 2025-11-25 and later.

## 14.1 Mapping

| FCP | MCP |
|---|---|
| One connection (system account) | One MCP server, or one group of tools in an aggregating server |
| Action (current revision) | Tool |
| `id` | Tool `name` (with an optional prefix in aggregating servers) |
| `title`, `description` | Tool `title`, `description`, in the session's language |
| `input` | `inputSchema`, without secret or static members (14.3) |
| `outcomes` | `outputSchema`: an object whose `outcome` member tags a `oneOf` over the outcomes (14.2) |
| Result `{outcome, output, item?}` | `structuredContent` with the same members, plus a text block with its JSON |
| Success, negative and pending outcomes | A tool result with `isError: false` |
| Problem, or a host-side problem type | A tool result with `isError: true` and the problem as text |
| `effects` | `annotations` (14.4) and `_meta` |
| `revision`, `latency`, `effects`, outcome classes | `_meta` under the prefix `org.flowconnectprotocol/` |
| Pending outcome and its operation | A pending result; the final outcome via MCP tasks when the client supports them, otherwise via the `fcp_get_operation` tool (14.5) |
| Triggers, options | Not mapped in this version |

## 14.2 Output schema

The tool's `outputSchema` lists every outcome. Below is the clinic example's `book_appointment` as a tool (the slot list in `slot_taken` is shortened here). A model, or the client that runs it, can branch on `outcome` exactly as a flow branches on exits:

```json
{
  "name": "book_appointment",
  "title": "Book an appointment",
  "description": "Books a slot that find_slots returned and sends the patient a confirmation.",
  "inputSchema": {
    "type": "object",
    "required": ["patient_phone", "service_id", "slot_id"],
    "properties": {
      "patient_phone": { "type": "string", "format": "e164", "title": "Patient phone" },
      "service_id": { "type": "string", "title": "Service" },
      "slot_id": { "type": "string", "title": "Time slot" },
      "reason": { "type": "string", "title": "Reason for visit", "maxLength": 280 }
    },
    "additionalProperties": false
  },
  "outputSchema": {
    "type": "object",
    "required": ["outcome", "output"],
    "oneOf": [
      {
        "properties": {
          "outcome": { "const": "booked" },
          "output": { "type": "object", "required": ["appointment_id", "starts_at"], "properties": { "appointment_id": { "type": "string" }, "starts_at": { "type": "string", "format": "date-time" } } }
        }
      },
      {
        "properties": {
          "outcome": { "const": "slot_taken" },
          "output": { "type": "object", "required": ["alternatives"], "properties": { "alternatives": { "type": "array", "maxItems": 3 } } }
        }
      },
      {
        "properties": {
          "outcome": { "const": "not_registered" },
          "output": { "type": "object", "properties": { "registration_url": { "type": "string", "format": "uri" } } }
        }
      }
    ]
  },
  "annotations": { "readOnlyHint": false, "destructiveHint": true, "idempotentHint": false, "openWorldHint": true },
  "_meta": {
    "org.flowconnectprotocol/revision": 3,
    "org.flowconnectprotocol/effects": ["writes", "notifies_person"],
    "org.flowconnectprotocol/latency": "interactive",
    "org.flowconnectprotocol/outcomes": { "booked": "success", "slot_taken": "negative", "not_registered": "negative" }
  }
}
```

A tool call that ends in `slot_taken` returns:

```json
{
  "content": [ { "type": "text", "text": "{\"outcome\":\"slot_taken\",\"output\":{\"alternatives\":[{\"slot_id\":\"sl_4471\",\"starts_at\":\"2027-04-06T10:30:00+01:00\"}]}}" } ],
  "structuredContent": { "outcome": "slot_taken", "output": { "alternatives": [ { "slot_id": "sl_4471", "starts_at": "2027-04-06T10:30:00+01:00" } ] } },
  "isError": false
}
```

- **[FCP-MCP-001]** _(host · mcp_binding)_ A gateway MUST expose each action it offers as one MCP tool whose `name` is the action `id`, optionally preceded by a prefix and an underscore in servers that aggregate several connections.
- **[FCP-MCP-002]** _(host · mcp_binding)_ The tool's `outputSchema` MUST be an object schema requiring `outcome` and `output`, with a `oneOf` holding one branch per outcome in which `outcome` is a `const` of the outcome name and `output` is the outcome's output schema.
- **[FCP-MCP-003]** _(host · mcp_binding)_ A gateway MUST return every validated result as `structuredContent` holding `outcome`, `output` and, when present, `item`, together with a text content block holding the same JSON, and MUST set `isError` to `false` for success, negative and pending outcomes.
- **[FCP-MCP-004]** _(host · mcp_binding)_ A gateway MUST report problems, including host-side problem types, as a tool result with `isError` set to `true` and the problem's `type`, `title` and `detail` as text, and MUST NOT turn a problem into an outcome.
- **[FCP-MCP-005]** _(host · mcp_binding)_ A gateway MUST apply the checks of section 5.7 to every result before returning it to the MCP client.
- **[FCP-MCP-006]** _(host · mcp_binding)_ A gateway MUST put the action's `revision`, `effects`, `latency` and outcome classes in the tool's `_meta` under the `org.flowconnectprotocol/` prefix.

## 14.3 Inputs and context the model never sees

A model chooses the inputs a person could reasonably choose. Secrets, static configuration and run context come from the gateway. Static members are those marked `x-fcp-static` and those an outcome's `per_item_of` or `enabled_by` points to, which a host treats as static whether or not they are marked ([FCP-OUT-011](05-outcomes-and-errors.md#56-dynamic-outcomes)): they decide which outcomes exist, so a model must not change them from call to call.

- **[FCP-MCP-007]** _(host · mcp_binding)_ A gateway MUST remove from the `inputSchema` every member marked `x-fcp-secret` or `x-fcp-static` and every member referenced by an outcome's `per_item_of` or `enabled_by`, and supply their values from its own configuration of the connection.
- **[FCP-MCP-008]** _(host · mcp_binding)_ A gateway MUST build `context` itself, with a `run_id` per MCP session, a `step_id` per tool, and a `visit` that counts that tool's calls within the session, and MUST NOT accept context values from the model.
- **[FCP-MCP-009]** _(host · mcp_binding)_ A gateway MUST derive a new Idempotency-Key for every MCP tool call and reuse it for the gateway's own retries of that call.
- **[FCP-MCP-010]** _(host · mcp_binding)_ A gateway MUST send conversational context fields only under the rules of [13.1](13-profiles.md#131-conversational), as configured for the connection, never because a model asked for them.

## 14.4 Effects and annotations

MCP annotations are hints. FCP effects are advisory claims too ([9.9](09-security.md#99-metadata-is-advisory)); the mapping keeps the conservative reading.

| MCP annotation | Value |
|---|---|
| `readOnlyHint` | `true` exactly when `effects` is `["reads"]` |
| `destructiveHint` | `true` when `effects` contains `writes`, `money`, `irreversible` or an extension effect; otherwise `false` |
| `idempotentHint` | `true` only for read-only actions (each MCP tool call is a new visit with a new key) |
| `openWorldHint` | `true` when `effects` contains `notifies_person` or `shares_data`; otherwise `false` |

- **[FCP-MCP-011]** _(host · mcp_binding)_ A gateway MUST set the tool `annotations` as the table of section 14.4 specifies.
- **[FCP-MCP-012]** _(host · mcp_binding)_ A gateway SHOULD ask the person for confirmation, or require the MCP client to, before running a tool whose effects include `money`, `irreversible` or `notifies_person`.
- **[FCP-MCP-013]** _(host · mcp_binding)_ A gateway MUST pass manifest text into tool titles and descriptions as data, and SHOULD warn its operators that MCP clients treat annotations and descriptions from servers as untrusted.

## 14.5 Pending outcomes

When an action answers with a pending outcome, the agent gets the pending result at once. How it later learns the final outcome depends on what the MCP client supports.

- **[FCP-MCP-014]** _(host · mcp_binding)_ For an action that returns a pending outcome, a gateway MUST return the pending result as the tool result, with `structuredContent` holding `outcome`, `output` and an `operation` object with `id` and `expires_at`, and MUST NOT expose `status_url` or the resume token.
- **[FCP-MCP-015]** _(host · mcp_binding)_ A gateway that offers actions with pending outcomes MUST also offer a read-only tool named `fcp_get_operation`, taking an `operation_id`, which returns the pending result while the operation is pending and the final result once it exists.
- **[FCP-MCP-016]** _(host · mcp_binding)_ When the MCP client supports task-augmented tool calls, a gateway MAY run an action with a pending outcome as an MCP task that completes with the final result.
- **[FCP-MCP-017]** _(host · mcp_binding)_ A gateway MUST NOT expose an action whose pending outcome it cannot follow, and MUST receive resumes or poll on behalf of the client as an FCP host does.
