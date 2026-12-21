# 8. Options

Many inputs are best chosen from a list the system knows: a clinic's services, the depots in a region, the stores that carry a product. A field marked `x-fcp-options` tells the host to fetch that list from the system while the author configures the step. Dependencies between fields are always explicit JSON Pointers, never inferred.

This chapter belongs to the `options` level. Static lists need no endpoint: use `enum`, or `oneOf` with `const` and `title` ([2.4](02-data-model.md#24-schemas)).

## 8.1 Declaring a field with options

```json
"service_id":   { "type": "string", "title": "Service",   "x-fcp-options": { "searchable": true } },
"clinician_id": { "type": "string", "title": "Clinician", "x-fcp-options": { "depends_on": ["/service_id"] } }
```

| Member | Meaning |
|---|---|
| `searchable` | The host may send what the author typed as `query`. |
| `depends_on` | JSON Pointers into the same input. The host sends those values, and refetches when they change. |

On an array schema, the options are values for its items (for example a list of stores).

- **[FCP-OPT-001]** _(system · options)_ A system that marks any field with `x-fcp-options` MUST list `options` in its `capabilities` and serve `POST {base_url}/options`.
- **[FCP-OPT-002]** _(system · options)_ `depends_on` MUST list every input member the options depend on, and every entry MUST resolve to a member of the same input schema.

## 8.2 Request and response

```http
POST /fcp/options HTTP/1.1
Host: api.lakeside-clinic.example
Authorization: Bearer <access token from the stored connection>
FCP-Version: 2026-12-22
Content-Type: application/json

{ "action": "find_slots", "revision": 2, "field": "/clinician_id", "input": { "service_id": "physio" }, "cursor": null, "locale": "en-GB" }

HTTP/1.1 200 OK
Content-Type: application/json

{
  "items": [
    { "value": "cl_okafor", "title": "Dr Okafor", "description": "Physiotherapist, Riverside" },
    { "value": "cl_patel", "title": "Ms Patel", "description": "Physiotherapist, Hillside" }
  ],
  "next_cursor": null,
  "ttl_s": 300
}
```

| Request member | Meaning |
|---|---|
| `action` or `trigger` | Whose field it is (an action input, or a trigger filter). Exactly one. |
| `revision` | Revision of that action or trigger. |
| `field` | JSON Pointer to the field. |
| `input` | Only the members named in the field's `depends_on`. |
| `query` | Search text, for searchable fields. |
| `cursor` | `null`, or `next_cursor` from the previous page. |
| `locale` | Language for `title` and `description`. |

- **[FCP-OPT-003]** _(system · options)_ The options endpoint MUST accept bodies that validate against `options.schema.json#/$defs/request` and answer 200 with a body that validates against `options.schema.json#/$defs/response`.
- **[FCP-OPT-004]** _(system · options)_ Every returned `value` MUST validate against the field's schema, or against its items schema when the field is an array.
- **[FCP-OPT-005]** _(system · options)_ The options endpoint MUST NOT have side effects.
- **[FCP-OPT-006]** _(system · options)_ A system MUST answer `invalid_input` when `field` does not name a member marked `x-fcp-options` in the given revision.
- **[FCP-OPT-007]** _(system · options)_ A system SHOULD answer an options request within 3 seconds.
- **[FCP-OPT-008]** _(host · options)_ A host MUST send in `input` only the members named in the field's `depends_on`, and never a member marked `x-fcp-secret`.
- **[FCP-OPT-009]** _(host · options)_ A host MUST fetch options again when a value named in `depends_on` changes, and SHOULD clear a selection that is no longer offered.
- **[FCP-OPT-010]** _(host · options)_ A host MAY cache an options answer for `ttl_s` seconds.
- **[FCP-OPT-011]** _(host · options)_ A host MUST NOT reject a templated runtime value only because the options did not list it, unless the field is `x-fcp-static`.
