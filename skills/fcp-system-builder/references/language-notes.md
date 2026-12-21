# Language notes

There is no official FCP SDK yet. SDKs and reference implementations are coming (the FCP repository reserves `packages/` for them). Until then an FCP system is your web framework plus a JSON Schema 2020-12 validator, a table, and an HMAC function. The notes below are framework-agnostic hints for three common stacks; adapt them to the project you are in.

Applies to every stack:

- Keep the manifest as data (a JSON file or a builder that emits the same JSON every time) and generate nothing per request except headers. Compute the `ETag` from the bytes you serve.
- Load `defs.schema.json` from a local copy and register it under its `$id` (`https://flowconnectprotocol.org/schema/2026-12-22/defs.schema.json`) so `$ref`s resolve without network access. Compile each input and output schema once, keyed by action id and revision.
- Register an `e164` format (`^\+[1-9][0-9]{1,14}$`) and make sure `date`, `date-time` and `uri` are checked, not ignored: hosts treat them as assertions (FCP-DISC-005), so your outputs must pass them.
- Money is an integer `amount_minor` plus a currency code. Convert from decimal amounts with a decimal type, never through floats.
- Outbound requests to host URLs (resume pushes, events) go through your egress checks and do not follow redirects (FCP-SEC-006, FCP-SEC-007).

## Laravel / PHP

- **Routes.** Serve `GET /.well-known/fcp` at the site root. Put the action, status, subscription and options routes outside CSRF protection: `routes/api.php`, or on Laravel 11+ `->withMiddleware(fn ($m) => $m->validateCsrfTokens(except: ['fcp/*']))` in `bootstrap/app.php`. `base_url` is whatever prefix you choose (`https://api.example.com/fcp`, no trailing slash).
- **Decoding.** Decode bodies as objects, `json_decode($request->getContent(), false, 512, JSON_THROW_ON_ERROR)`, so `{}` and `[]` stay distinct and validators that expect `stdClass` work. Associative arrays turn an empty object into `[]`.
- **Encoding.** An empty output must be `{}`: use `new \stdClass()` or `(object) []`. Encode with `JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR`.
- **Validation.** Use a JSON Schema 2020-12 validator such as `opis/json-schema`; register the local `defs.schema.json` file under its `$id` with the validator's resolver, and add the `e164` format. Do not re-express the schema as Laravel validation rules: the schema you publish is the contract.
- **Problems.** `response()->json($problem, $status, ['Content-Type' => 'application/problem+json', 'FCP-Version' => '2026-12-22'])`; the header you pass wins over the default `application/json`. Render every exception on FCP routes as a problem in the exception handler (`withExceptions` on Laravel 11+).
- **Manifest caching.** `$response->setEtag(hash('sha256', $json))` then `if ($response->isNotModified($request)) return $response;` gives the 304 (FCP-DISC-018). Add `Cache-Control: private, max-age=3600` and `Vary: Authorization, Accept-Language` when the manifest varies by them (FCP-DISC-029).
- **Idempotency table.** Unique index on `(account_id, mode, idempotency_key)`; columns for the fingerprint, state, status and the raw response body as text (replay byte for byte). Reserve with `DB::table('fcp_idempotency')->insertOrIgnore([...])`, which returns 0 when the key already exists. Prune rows older than 24 hours plus a margin with a scheduled command.
- **Fingerprint.** Sort object keys recursively, `json_encode` with the flags above, `hash('sha256', ...)` over `{action, revision, input}`.
- **Signing.** `'v1,' . base64_encode(hash_hmac('sha256', "{$id}.{$ts}.{$body}", base64_decode(substr($secret, 6)), true))`, then send exactly `$body`: `Http::withBody($body, 'application/json')->withHeaders([...])->withOptions(['allow_redirects' => false])->post($url)` (Guzzle follows redirects unless told not to). New secrets: `'whsec_' . base64_encode(random_bytes(32))`.
- **Retries.** A queued job per delivery with exponential `backoff()` and `retryUntil()` set to the first attempt plus 72 hours (FCP-RES-018, FCP-TRG-019); re-sign each attempt with a fresh timestamp and the same `webhook-id`.

## Node.js / TypeScript

- **Framework.** Any (Express, Fastify, Hono, Nest). Parse JSON bodies; set response types explicitly: `res.status(s).type('application/problem+json').send(JSON.stringify(p))`.
- **Validation.** Ajv for 2020-12: `import Ajv2020 from "ajv/dist/2020.js"`, `import addFormats from "ajv-formats"`; `const ajv = new Ajv2020({ allErrors: true, strict: false })` (strict mode rejects the `x-fcp-*` keywords; alternatively `ajv.addVocabulary(["x-fcp-secret", "x-fcp-static", "x-fcp-sensitive", "x-fcp-options", "x-fcp-short-title"])`); `addFormats(ajv)`; `ajv.addFormat("e164", /^\+[1-9][0-9]{1,14}$/)`; `ajv.addSchema(defsSchema)` from a local file. This is how the FCP repository's own validator is set up (`scripts/validate.mjs`).
- **Error pointers.** Ajv's `instancePath` is a JSON Pointer; for `required` errors append `/${params.missingProperty}`.
- **Idempotency.** PostgreSQL `INSERT ... ON CONFLICT (account_id, mode, key) DO NOTHING RETURNING id` reserves atomically; an empty result means the key exists. Keep the store durable for at least 24 hours.
- **Structured-field key.** `const m = /^"([\x20\x21\x23-\x5b\x5d-\x7e]{1,255})"$/.exec(header)`: 1 to 255 printable ASCII characters other than `"` and `\`, so there is nothing to unescape (FCP-REL-002); `m[1]` is the key. The spec names no problem for a malformed key; treating it like a missing one (`invalid_input`, FCP-REL-009) is the safe reading.
- **Signing.** `"v1," + createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${id}.${ts}.${body}`).digest("base64")` where `body` is the exact string you send. New secrets: `"whsec_" + randomBytes(32).toString("base64")`.
- **Outbound.** `fetch(url, { redirect: "manual" })`; for egress checks resolve with `dns.promises.lookup(host, { all: true })`, check every address, and connect to the checked address (for example with an undici `Agent` whose `connect.lookup` returns it), so a second lookup cannot change it.
- **Numbers.** `amount_minor` must be an integer: check `Number.isInteger`.

## Python

- **Framework.** FastAPI, Flask or Django. FastAPI answers body-model validation failures with its own 422: for the action route, read `await request.body()` and validate with `jsonschema` yourself, or install a `RequestValidationError` handler that returns an `invalid_input` problem with status 400. Django: mark the routes `@csrf_exempt`.
- **Validation.** `jsonschema` with `Draft202012Validator`; resolve the shared definitions locally with `referencing`: `Registry().with_resource(DEFS_ID, Resource.from_contents(defs))`, passed as `registry=`. Use a `FormatChecker()` and add `@checker.checks("e164")`; install `jsonschema[format]` so `date-time` and `uri` are really checked.
- **Error pointers.** Build them from `error.absolute_path`: `"/" + "/".join(str(p).replace("~", "~0").replace("/", "~1") for p in path)`; for `required` errors, add the missing property name.
- **Responses.** `JSONResponse(problem, status_code=s, media_type="application/problem+json", headers={"FCP-Version": "2026-12-22"})`.
- **Idempotency.** A unique constraint on `(account_id, mode, key)`; reserve with `INSERT ... ON CONFLICT DO NOTHING RETURNING id` (or catch `IntegrityError` in Django).
- **Signing.** `"v1," + base64.b64encode(hmac.new(base64.b64decode(secret.removeprefix("whsec_")), f"{msg_id}.{ts}.".encode() + body, hashlib.sha256).digest()).decode()`, where `body` is the exact bytes you send. New secrets: `"whsec_" + base64.b64encode(secrets.token_bytes(32)).decode()`.
- **Serialisation.** `json.dumps(obj, separators=(",", ":"), ensure_ascii=False)` gives compact JSON like JavaScript's `JSON.stringify`, which is what the FCP example signatures are computed over.
- **Outbound.** `httpx` does not follow redirects by default; `requests` does, so pass `allow_redirects=False`.
- **Money.** `int` for `amount_minor`; `decimal.Decimal` for conversions; never `float`.
