# 3. Discover

A system describes itself in one JSON manifest. A user pastes the manifest's URL into a host, together with the credentials and signing secret the system issued; the host fetches the manifest, tests the connection, and from then on renders every action as a step and every trigger as a way to start or wake a run. There is no session and no handshake: the manifest is an ordinary cacheable HTTP resource.

## 3.1 Location

The recommended location is the well-known URI `/.well-known/fcp` ([RFC 8615](https://www.rfc-editor.org/rfc/rfc8615)) on the origin of the system's `base_url`, for example `https://api.lakeside-clinic.example/.well-known/fcp`. Registration of the `fcp` well-known suffix with IANA is pending. A system that cannot use the well-known path, for example one that serves many tenants under different paths, may publish its manifest at any stable https URL.

- **[FCP-DISC-014]** _(system · core)_ A system MUST serve its manifest over HTTPS at a stable URL.
- **[FCP-DISC-015]** _(system · core)_ A system SHOULD serve its manifest at `/.well-known/fcp` on the origin of its `base_url`.
`base_url` is an absolute https URL with no query, no fragment and no trailing slash (manifest check, [3.7](#37-manifest-checks)).

## 3.2 Fetching and caching

```http
GET /.well-known/fcp HTTP/1.1
Host: api.lakeside-clinic.example
Accept: application/json
Accept-Language: cy, en;q=0.8
FCP-Version: 2026-12-22

HTTP/1.1 200 OK
Content-Type: application/json
Content-Language: cy
ETag: "m-7c1e9a40"
Cache-Control: private, max-age=3600
Vary: Authorization, Accept-Language

{ "fcp": "2026-12-22", "system": { ... }, "base_url": "https://api.lakeside-clinic.example/fcp", ... }
```

- **[FCP-DISC-016]** _(system · core)_ A manifest MUST validate against `manifest.schema.json` and pass every manifest check of section 3.7.
- **[FCP-DISC-017]** _(system · core)_ The manifest response MUST carry `Content-Type: application/json`, an `ETag` and a `Cache-Control` header with `max-age`.
- **[FCP-DISC-018]** _(system · core)_ A system SHOULD answer a conditional request whose `If-None-Match` matches the current `ETag` with 304 Not Modified.
- **[FCP-DISC-019]** _(system · core)_ Arrays in the manifest MUST keep the same order across fetches while their content is unchanged.
- **[FCP-DISC-020]** _(host · core)_ A host MUST send `FCP-Version` when fetching a manifest or an action detail document.
- **[FCP-DISC-021]** _(host · core)_ A host MUST revalidate a cached manifest no later than when its `max-age` expires, sending `If-None-Match` when it holds an `ETag`.

## 3.3 Size and the action index

A manifest stays small enough to fetch on every revalidation. A system with a large catalogue lists some or all actions as **summaries**: `id`, `revision`, `title`, optional `description`, `effects`, `latency`, `deprecated`, `sunset`, and an `href` where the full action declaration is served.

```json
{
  "id": "reserve_item",
  "revision": 2,
  "title": { "id": "Reservasi barang", "en": "Reserve an item" },
  "effects": ["writes"],
  "latency": "instant",
  "href": "https://api.toko-nusantara.example/fcp/manifest/actions/reserve_item/2"
}
```

- **[FCP-DISC-022]** _(system · core)_ A manifest MUST NOT exceed 1 MiB (1,048,576 bytes); a system whose full declarations would exceed it MUST list actions as summaries with `href`.
- **[FCP-DISC-023]** _(system · core)_ A detail document served at `href` MUST validate against `action.schema.json`, pass the manifest checks that apply to an action, carry the same `id` and `revision` as its summary, and be served, like the manifest, with `Content-Type: application/json`, an `ETag` and a `Cache-Control` header with `max-age`.
- **[FCP-DISC-024]** _(host · core)_ A host MUST fetch the detail document of a summarised action before rendering it as a step, and MUST treat it as part of the manifest for caching, validation and pinning.

## 3.4 Connection test and examples

`connection_test` names a current read-only action whose input has no required members. Every action includes at least one example, and the `input` and `output` of every example validate against the action's input schema and the named outcome's output schema. Both are manifest checks ([3.7](#37-manifest-checks)). Hosts use the examples to simulate steps offline.

An example may carry a `context` object whose `locale` (a BCP 47 tag) names the run locale the example shows. A system whose outputs hold text in the language of `context.locale`, such as the titles of `choices` ([FCP-PROF-009](13-profiles.md#131-conversational)), can then give one example per language, and a host that simulates a step for a run can pick the example whose locale matches the run's, the way it picks text from a language map ([FCP-DISC-002](02-data-model.md#23-human-text-and-languages)).

- **[FCP-DISC-025]** _(system · core)_ A system SHOULD include at least one example for every outcome of every action.

## 3.5 Validation and connection creation by the host

A host creates a connection once, when a user adds the system:

1. Fetch the manifest from the pasted URL (through the egress controls of [9.3](09-security.md#93-egress-controls)).
2. Validate it and every detail document it needs.
3. Show the user the system's name, `base_url` host, auth methods, capabilities and the effects of its actions.
4. Collect credentials for one auth method and the signing secret, and store them in the vault.
5. Call `connection_test` and show the outcome.

When the user already has a connection whose manifest carries the same `system.id`, the new connection reaches another deployment of the same system, typically its test or live side (2.2). It is still a separate connection, with its own credentials and signing secret.

- **[FCP-DISC-026]** _(host · core)_ A host MUST validate every fetched manifest and detail document against its schema and the manifest checks of section 3.7, and MUST reject an invalid document as a whole.
- **[FCP-DISC-027]** _(host · core)_ When creating a connection, a host MUST call the `connection_test` action with the new credentials and show its result to the user before saving the connection.
- **[FCP-DISC-028]** _(host · core)_ When a manifest cannot be fetched or fails validation, a host MUST keep live flows running on the last good copy, MUST alert the connection owner, and, once `max-age` plus a grace period of at least 24 hours has passed, MUST block publishing flow versions that use the connection until a valid manifest is fetched.

## 3.6 Variation by credentials and language

A manifest may differ by the credentials presented (an account sees only the actions it is entitled to) and by `Accept-Language` (schema titles in the requested language). Shared caches must not mix those variants.

- **[FCP-DISC-029]** _(system · core)_ When the manifest varies by credentials or by `Accept-Language`, the response MUST include a `Vary` header naming those request headers, and when it varies by credentials it MUST be marked `Cache-Control: private`.
- **[FCP-DISC-030]** _(host · core)_ A host that sends credentials when fetching a manifest MUST cache the result per connection, never across tenants.

## 3.7 Manifest checks

A manifest that validates against `manifest.schema.json` can still be wrong in ways a schema cannot see. These checks complete the schema. They are the same on both sides: a system runs them before it publishes, and a host runs them on every manifest it fetches ([FCP-DISC-016](#32-fetching-and-caching), [FCP-DISC-026](#35-validation-and-connection-creation-by-the-host)). `npm run validate` in this repository implements every one of them that can be tested offline (it cannot know who controls a domain).

| Check | Rule | Defined in |
|---|---|---|
| M1 | Action ids and outcome names match `^[a-z][a-z0-9_]{0,63}$`. | [2.2](02-data-model.md#22-identifiers) |
| M2 | `system.id` is a reverse-DNS name under a domain the operator controls; every trigger `type` starts with `system.id` and a dot. | [2.2](02-data-model.md#22-identifiers) |
| M3 | `fcp` is the protocol version the manifest follows, and `capabilities` contains `core`. | [11.1](11-versioning-and-extensions.md#111-protocol-version) |
| M4 | `base_url` is an absolute https URL with no query, no fragment and no trailing slash. | [3.1](#31-location) |
| M5 | Every language map contains the default language, and its keys are listed in `languages`. | [2.3](02-data-model.md#23-human-text-and-languages) |
| M6 | Every `input`, `output` and `payload` schema has root `"type": "object"`, and every `$ref` is local or into the FCP shared definitions. | [2.4](02-data-model.md#24-schemas) |
| M7 | Every `input` and `filter` schema uses only the input subset: no `$schema` or `$id`, and every `oneOf` branch is a labelled constant. | [2.4](02-data-model.md#24-schemas) |
| M8 | `x-fcp-*` keywords appear only where allowed, with valid values (`x-fcp-secret` and `x-fcp-static` only as `true`); every `x-fcp-short-title` is at most 20 characters in every language. | [2.5](02-data-model.md#25-field-vocabulary) |
| M9 | Every action declares at least one outcome; outcome names are unique within the action; none is named `error` or `timeout`; every outcome has `name`, `class`, `title` and `output`. | [5.2](05-outcomes-and-errors.md#52-declaring-outcomes) |
| M10 | Every `per_item_of` points into the input to an array of strings or of objects with a string `id`, and is not on a pending outcome; every `enabled_by` points into the input to a boolean. | [5.6](05-outcomes-and-errors.md#56-dynamic-outcomes) |
| M11 | `connection_test` names a current action whose effects are exactly `["reads"]` and whose input has no required members. | [3.4](#34-connection-test-and-examples) |
| M12 | Every action has at least one example; every example names a declared outcome, and its `input` and `output` validate. | [3.4](#34-connection-test-and-examples) |
| M13 | A deprecated revision carries a `sunset` date; `id` and `revision` together are unique in the manifest. | [11.2](11-versioning-and-extensions.md#112-revisions) |
| M14 | Every action `href` has the same origin as `base_url`. | [9.6](09-security.md#96-origin-binding) |

Checks for the other levels are stated with their requirements: pending outcomes in [5.3](05-outcomes-and-errors.md#53-outcome-classes-and-reserved-exits), triggers in [7.1](07-triggers.md#71-declaring-triggers), options in [8.1](08-options.md#81-declaring-a-field-with-options) and profiles in [chapter 13](13-profiles.md).
