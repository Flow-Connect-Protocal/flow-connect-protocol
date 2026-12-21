#!/usr/bin/env node
// Validates every FCP schema, example manifest and example message, checks the
// manifest rules that JSON Schema cannot express, verifies example signatures,
// and checks that the version's requirements.json matches the specification text.
//
// Usage: npm run validate
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import {
  EXAMPLE_SIGNING_SECRET,
  PROBLEM_BASE,
  PROTOCOL_VERSION,
  ROOT,
  SCHEMA_BASE,
  SCHEMA_DIR,
  SPEC_DIR,
  VERSION_DIR,
  getPointer,
  headerValue,
  listFiles,
  loadJson,
  webhookSignature,
} from "./lib.mjs";
import { buildRequirements } from "./requirements.mjs";

const MANIFEST_DIR = join(ROOT, "examples", "manifests");
const MESSAGE_DIR = join(ROOT, "examples", "messages");
const DEFS_ID = `${SCHEMA_BASE}defs.schema.json`;

const errors = [];
const warnings = [];
let checks = 0;
const rel = (f) => relative(ROOT, f);
const fail = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
const ok = () => checks++;

// ---------------------------------------------------------------- schemas --

const KNOWN_CAPABILITIES = ["core", "async", "triggers", "options", "conversational", "realtime", "test_mode", "worker_pull", "http_signatures"];
const CONVERSATIONAL_FIELDS = ["channel", "contact.ref", "contact.phone", "contact.name"];
const CORE_CONTEXT = ["run_id", "step_id", "visit", "locale", "timezone", "deadline_ms", "mode"];
const READ_ONLY = (effects) => effects.every((e) => e === "reads");

function newAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: false, validateFormats: true });
  addFormats(ajv);
  ajv.addFormat("e164", /^\+[1-9][0-9]{1,14}$/);
  return ajv;
}

// The strict variant forbids members a schema does not declare. It is a lint
// for this repository's examples only: real receivers ignore unknown members.
function makeStrict(node) {
  if (Array.isArray(node)) return node.map(makeStrict);
  if (node === null || typeof node !== "object") return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    out[k] = k === "properties" || k === "$defs" ? Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, makeStrict(pv)])) : makeStrict(v);
  }
  if (
    out.type === "object" &&
    out.properties &&
    !("additionalProperties" in out) &&
    !("unevaluatedProperties" in out) &&
    !("propertyNames" in out)
  ) {
    out.unevaluatedProperties = false;
  }
  return out;
}

const schemaFiles = readdirSync(SCHEMA_DIR).filter((f) => f.endsWith(".schema.json")).sort();
const schemas = {};
const ajv = newAjv();
const strictAjv = newAjv();
for (const file of schemaFiles) {
  const schema = loadJson(join(SCHEMA_DIR, file));
  if (schema.$id !== SCHEMA_BASE + file) fail(`schema/${VERSION_DIR}/${file}`, `$id must be ${SCHEMA_BASE + file}`);
  if (schema.$schema !== "https://json-schema.org/draft/2020-12/schema") fail(`schema/${VERSION_DIR}/${file}`, "$schema must be JSON Schema 2020-12");
  schemas[file] = schema;
  ajv.addSchema(schema);
  // Embedded schemas inside manifests may only reference defs.schema.json, so
  // the strict variant of defs must stay open for them.
  strictAjv.addSchema(file === "defs.schema.json" ? schema : makeStrict(schema));
}
for (const file of schemaFiles) {
  try {
    ajv.getSchema(SCHEMA_BASE + file) || fail(`schema/${VERSION_DIR}/${file}`, "could not compile");
    strictAjv.getSchema(SCHEMA_BASE + file);
    ok();
  } catch (err) {
    fail(`schema/${VERSION_DIR}/${file}`, `does not compile: ${err.message}`);
  }
}

function fmt(errs) {
  return (errs || []).slice(0, 6).map((e) => `${e.instancePath || "/"} ${e.message}${e.params && e.params.unevaluatedProperty ? ` (${e.params.unevaluatedProperty})` : ""}${e.params && e.params.additionalProperty ? ` (${e.params.additionalProperty})` : ""}`).join("; ");
}

function validateAgainst(where, ref, data) {
  const id = ref.startsWith("https://") ? ref : SCHEMA_BASE + ref;
  const v = ajv.getSchema(id);
  if (!v) return fail(where, `unknown schema ${ref}`);
  if (!v(data)) return fail(where, `does not validate against ${ref}: ${fmt(v.errors)}`);
  const s = strictAjv.getSchema(id);
  if (s && !s(data)) return fail(where, `has members ${ref} does not declare (strict lint): ${fmt(s.errors)}`);
  ok();
}

// Embedded (input / output / payload) schemas are compiled on their own.
const embedded = newAjv();
for (const file of schemaFiles) embedded.addSchema(schemas[file]);
const compiled = new WeakMap();
function compileEmbedded(where, schema) {
  if (compiled.has(schema)) return compiled.get(schema);
  try {
    const fn = embedded.compile(schema);
    compiled.set(schema, fn);
    return fn;
  } catch (err) {
    fail(where, `schema does not compile: ${err.message}`);
    const noop = () => true;
    compiled.set(schema, noop);
    return noop;
  }
}
function checkInstance(where, schema, data, label) {
  const fn = compileEmbedded(where, schema);
  if (!fn(data)) fail(where, `${label} does not validate: ${fmt(fn.errors)}`);
  else ok();
}

// ---------------------------------------------------------- schema helpers --

function deref(schema, root) {
  let cur = schema;
  for (let i = 0; i < 10 && cur && typeof cur.$ref === "string"; i++) {
    const [base, frag = ""] = cur.$ref.split("#");
    const doc = base === "" ? root : base === DEFS_ID ? schemas["defs.schema.json"] : null;
    if (!doc) return cur;
    const target = getPointer(doc, frag);
    if (!target.found) return null;
    // Sibling keywords next to $ref still apply; prefer the referencing node's own properties if any.
    cur = cur.properties || cur.items || cur.type ? { ...target.value, ...cur, $ref: undefined } : target.value;
  }
  return cur;
}

// Resolve a JSON Pointer (instance location) to the subschema describing it.
function schemaAt(root, pointer) {
  if (pointer === "") return root;
  let cur = deref(root, root);
  for (const raw of pointer.slice(1).split("/")) {
    const token = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!cur) return null;
    if (cur.properties && cur.properties[token]) cur = deref(cur.properties[token], root);
    else if (cur.items && (/^[0-9]+$/.test(token) || token === "-")) cur = deref(cur.items, root);
    else return null;
  }
  return cur;
}

function typeOf(schema) {
  if (!schema) return undefined;
  if (schema.type) return schema.type;
  if (schema.enum) return typeof schema.enum[0];
  return undefined;
}

function walkSchema(node, visit, path = "") {
  if (!node || typeof node !== "object") return;
  visit(node, path);
  for (const key of ["properties", "$defs", "patternProperties"]) {
    if (node[key]) for (const [k, v] of Object.entries(node[key])) walkSchema(v, visit, `${path}/${key}/${k}`);
  }
  for (const key of ["items", "additionalProperties", "not", "if", "then", "else", "contains", "propertyNames", "unevaluatedProperties", "unevaluatedItems"]) {
    if (node[key] && typeof node[key] === "object") walkSchema(node[key], visit, `${path}/${key}`);
  }
  for (const key of ["oneOf", "anyOf", "allOf", "prefixItems"]) {
    if (Array.isArray(node[key])) node[key].forEach((v, i) => walkSchema(v, visit, `${path}/${key}/${i}`));
  }
}

function checkEmbeddedSchema(where, schema, { input = false } = {}) {
  if (!schema || schema.type !== "object") fail(where, "root of an input, output or payload schema must have type object");
  walkSchema(schema, (node, path) => {
    const at = `${where}${path}`;
    if (typeof node.$ref === "string" && !node.$ref.startsWith("#") && !node.$ref.startsWith(`${DEFS_ID}#`)) {
      fail(at, `$ref must be local or point at ${DEFS_ID}: ${node.$ref}`);
    }
    if (typeof node.$ref === "string" && node.$ref.startsWith(`${DEFS_ID}#`)) {
      const frag = node.$ref.slice(DEFS_ID.length + 1);
      if (!getPointer(schemas["defs.schema.json"], frag).found) fail(at, `$ref target does not exist: ${node.$ref}`);
    }
    if ("x-fcp-secret" in node && node["x-fcp-secret"] !== true) fail(at, "x-fcp-secret must be true (leave it out otherwise)");
    if ("x-fcp-static" in node && node["x-fcp-static"] !== true) fail(at, "x-fcp-static must be true (leave it out otherwise)");
    if ("x-fcp-sensitive" in node && !["redact", "last4"].includes(node["x-fcp-sensitive"])) fail(at, "x-fcp-sensitive must be redact or last4");
    if ("x-fcp-short-title" in node) {
      const st = node["x-fcp-short-title"];
      const values = typeof st === "string" ? [st] : Object.values(st || {});
      if (values.length === 0 || values.some((v) => typeof v !== "string" || v.length > 20)) fail(at, "x-fcp-short-title must be at most 20 characters");
    }
    if (!input && ("x-fcp-options" in node || "x-fcp-secret" in node || "x-fcp-static" in node)) {
      fail(at, "x-fcp-options, x-fcp-secret and x-fcp-static belong in input or filter schemas only");
    }
  });
  ok();
}

// ---------------------------------------------------------------- manifests --

function checkI18n(where, text, languages) {
  if (!text) return;
  const def = languages[0];
  if (!(def in text)) fail(where, `language map lacks the default language "${def}"`);
  for (const lang of Object.keys(text)) if (!languages.includes(lang)) fail(where, `language "${lang}" is not listed in languages`);
  ok();
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function usesOptions(schema) {
  let found = false;
  walkSchema(schema, (n) => {
    if (n["x-fcp-options"]) found = true;
  });
  return found;
}

function checkAction(where, action, manifest) {
  const langs = manifest.languages;
  const caps = manifest.capabilities;
  checkI18n(`${where}/title`, action.title, langs);
  checkI18n(`${where}/description`, action.description, langs);
  checkEmbeddedSchema(`${where}/input`, action.input, { input: true });

  // x-fcp-options needs the options capability; depends_on must resolve.
  walkSchema(action.input, (node, path) => {
    const opts = node["x-fcp-options"];
    if (!opts) return;
    if (!caps.includes("options")) fail(`${where}/input${path}`, "x-fcp-options used but capabilities lacks options");
    for (const dep of opts.depends_on || []) {
      if (!schemaAt(action.input, dep)) fail(`${where}/input${path}`, `depends_on ${dep} does not resolve into the input schema`);
      else ok();
    }
  });

  const names = new Set();
  const byName = {};
  for (const [i, o] of action.outcomes.entries()) {
    const ow = `${where}/outcomes/${i}`;
    if (names.has(o.name)) fail(ow, `duplicate outcome name ${o.name}`);
    names.add(o.name);
    byName[o.name] = o;
    checkI18n(`${ow}/title`, o.title, langs);
    checkI18n(`${ow}/description`, o.description, langs);
    checkEmbeddedSchema(`${ow}/output`, o.output);
    if (o.per_item_of !== undefined) {
      const target = schemaAt(action.input, o.per_item_of);
      if (!target) fail(ow, `per_item_of ${o.per_item_of} does not resolve into the input schema`);
      else if (typeOf(target) !== "array") fail(ow, `per_item_of ${o.per_item_of} must point at an array`);
      else {
        const items = deref(target.items, action.input);
        const t = typeOf(items);
        if (t !== "string" && !(t === "object" && items.properties && items.properties.id)) {
          fail(ow, "per_item_of items must be strings or objects with a string id");
        } else ok();
      }
    }
    if (o.enabled_by !== undefined) {
      const target = schemaAt(action.input, o.enabled_by);
      if (!target) fail(ow, `enabled_by ${o.enabled_by} does not resolve into the input schema`);
      else if (typeOf(target) !== "boolean") fail(ow, `enabled_by ${o.enabled_by} must point at a boolean`);
      else ok();
    }
  }
  const pending = action.outcomes.filter((o) => o.class === "pending");
  for (const p of pending) {
    for (const target of p.resolves_to) {
      if (!byName[target]) fail(`${where}/outcomes/${p.name}`, `resolves_to names undeclared outcome ${target}`);
      else if (byName[target].class === "pending") fail(`${where}/outcomes/${p.name}`, `resolves_to must name final outcomes, ${target} is pending`);
      else ok();
    }
  }
  if (pending.length && !caps.includes("async")) fail(where, "declares a pending outcome but capabilities lacks async");
  if (action.latency === "deferred" && !pending.length) fail(where, "latency deferred requires a pending outcome");
  if (action.latency === "slow" && !pending.length) warn(where, "latency slow without a pending outcome cannot run on real-time channels");

  for (const [i, c] of (action.context || []).entries()) {
    checkI18n(`${where}/context/${i}/purpose`, c.purpose, langs);
    if (CONVERSATIONAL_FIELDS.includes(c.field) && !caps.includes("conversational")) {
      fail(`${where}/context/${i}`, `requests ${c.field} but capabilities lacks conversational`);
    }
  }

  // Examples: declared outcome, valid input and output, per-item consistency.
  const covered = new Set();
  for (const [i, ex] of action.examples.entries()) {
    const ew = `${where}/examples/${i}`;
    checkI18n(`${ew}/title`, ex.title, langs);
    // context.locale (3.4): a BCP 47 tag (schema). Warn when it matches no listed
    // language, exactly or by its primary subtag, since a host would then fall
    // back to the default language (FCP-DISC-002).
    const locale = ex.context && ex.context.locale;
    if (typeof locale === "string") {
      const lower = langs.map((l) => l.toLowerCase());
      const tag = locale.toLowerCase();
      if (!lower.includes(tag) && !lower.includes(tag.split("-")[0])) {
        warn(ew, `context.locale ${locale} matches no entry of languages, exactly or by its primary subtag`);
      } else ok();
    }
    const o = byName[ex.outcome];
    if (!o) {
      fail(ew, `outcome ${ex.outcome} is not declared`);
      continue;
    }
    covered.add(ex.outcome);
    checkInstance(ew, action.input, ex.input, "example input");
    checkInstance(ew, o.output, ex.output, `example output for ${ex.outcome}`);
    if (o.per_item_of) {
      const items = getPointer(ex.input, o.per_item_of);
      const keys = items.found && Array.isArray(items.value) ? items.value.map((it) => (typeof it === "string" ? it : it && it.id)) : [];
      if (ex.item === undefined || !keys.includes(ex.item)) fail(ew, `item must be one of the input items at ${o.per_item_of}`);
      else ok();
    } else if (ex.item !== undefined) fail(ew, "item is only allowed for per_item_of outcomes");
    if (o.enabled_by) {
      const flag = getPointer(ex.input, o.enabled_by);
      const target = schemaAt(action.input, o.enabled_by);
      const value = flag.found ? flag.value : target && target.default;
      if (value !== true) fail(ew, `outcome ${o.name} is only enabled when ${o.enabled_by} is true`);
      else ok();
    }
  }
  for (const o of action.outcomes) if (!covered.has(o.name)) warn(where, `outcome ${o.name} has no example`);

  if (action.replaced_by && !manifest.actions.some((a) => a.id === action.replaced_by.id && (!action.replaced_by.revision || a.revision === action.replaced_by.revision))) {
    fail(`${where}/replaced_by`, "replaced_by does not name an action in this manifest");
  }
  if (action.sunset && !action.deprecated) warn(where, "sunset given but deprecated is not true");
}

function checkTrigger(where, trigger, manifest) {
  const langs = manifest.languages;
  checkI18n(`${where}/title`, trigger.title, langs);
  checkI18n(`${where}/description`, trigger.description, langs);
  if (!trigger.type.startsWith(manifest.system.id + ".")) fail(where, `type must start with the system id ${manifest.system.id}.`);
  checkEmbeddedSchema(`${where}/payload`, trigger.payload);
  if (trigger.filter) {
    checkEmbeddedSchema(`${where}/filter`, trigger.filter, { input: true });
    if (usesOptions(trigger.filter) && !manifest.capabilities.includes("options")) fail(`${where}/filter`, "x-fcp-options used but capabilities lacks options");
  }
  for (const ptr of [trigger.subject, ...trigger.correlation]) {
    const s = schemaAt(trigger.payload, ptr);
    if (!s) fail(where, `pointer ${ptr} does not resolve into the payload schema`);
    else if (["object", "array"].includes(typeOf(s))) fail(where, `pointer ${ptr} must name a scalar member`);
    else ok();
  }
  const contact = trigger.profiles && trigger.profiles.conversational && trigger.profiles.conversational.contact;
  if (contact) {
    if (!manifest.capabilities.includes("conversational")) warn(where, "profiles.conversational given but capabilities lacks conversational");
    for (const ptr of Object.values(contact)) if (!schemaAt(trigger.payload, ptr)) fail(where, `contact pointer ${ptr} does not resolve`);
  }
  for (const [i, ex] of trigger.examples.entries()) checkInstance(`${where}/examples/${i}`, trigger.payload, ex, "example payload");
}

function checkManifest(dir) {
  const file = join(dir, "manifest.json");
  const where = rel(file);
  const m = loadJson(file);
  validateAgainst(where, "manifest.schema.json", m);
  if (!m.languages || !m.actions) return null;

  checkI18n(`${where}/system/name`, m.system.name, m.languages);
  checkI18n(`${where}/system/description`, m.system.description, m.languages);
  for (const [i, a] of m.auth.entries()) checkI18n(`${where}/auth/${i}/title`, a.title, m.languages);
  for (const cap of m.capabilities) if (!KNOWN_CAPABILITIES.includes(cap)) warn(where, `unknown capability ${cap}`);
  if (m.auth.some((a) => a.type === "none") && !m.capabilities.includes("test_mode")) fail(where, "auth type none requires the test_mode capability");
  if (m.http_signatures && !m.capabilities.includes("http_signatures")) fail(where, "http_signatures block requires the http_signatures capability");
  if (m.capabilities.includes("http_signatures") && !m.http_signatures) fail(where, "http_signatures capability requires the http_signatures block");

  // Resolve index entries (href) to their detail documents.
  const full = [];
  const seen = new Set();
  for (const [i, entry] of m.actions.entries()) {
    const aw = `${where}/actions/${i}`;
    const key = `${entry.id}@${entry.revision}`;
    if (seen.has(key)) fail(aw, `duplicate action ${entry.id} revision ${entry.revision}`);
    seen.add(key);
    if (entry.href) {
      if (originOf(entry.href) !== originOf(m.base_url)) fail(aw, "href must share the origin of base_url");
      const detailFile = join(dir, "actions", `${entry.id}.json`);
      if (!existsSync(detailFile)) {
        fail(aw, `no detail document ${rel(detailFile)} for index entry`);
        continue;
      }
      const detail = loadJson(detailFile);
      validateAgainst(rel(detailFile), "action.schema.json", detail);
      if (detail.id !== entry.id || detail.revision !== entry.revision) fail(rel(detailFile), "id and revision must match the index entry");
      for (const k of ["effects", "latency", "deprecated"]) {
        if (entry[k] !== undefined && JSON.stringify(entry[k]) !== JSON.stringify(detail[k])) fail(aw, `${k} differs from the detail document`);
      }
      full.push({ where: rel(detailFile), action: detail });
    } else {
      full.push({ where: aw, action: entry });
    }
  }
  const resolved = { ...m, actions: full.map((f) => f.action) };
  for (const { where: aw, action } of full) checkAction(aw, action, resolved);

  const ids = new Set(full.map((f) => f.action.id));
  const test = full.find((f) => f.action.id === m.connection_test && !f.action.deprecated);
  if (!test) fail(where, `connection_test ${m.connection_test} does not name a current action`);
  else {
    if (!READ_ONLY(test.action.effects)) fail(where, "connection_test action must be read-only (effects: [reads])");
    if ((test.action.input.required || []).length) fail(where, "connection_test action must have no required input");
    ok();
  }
  if (!ids.size) fail(where, "no actions");

  const triggers = m.triggers || [];
  const tseen = new Set();
  for (const [i, t] of triggers.entries()) {
    const key = `${t.type}@${t.revision}`;
    if (tseen.has(key)) fail(`${where}/triggers/${i}`, `duplicate trigger ${key}`);
    tseen.add(key);
    checkTrigger(`${where}/triggers/${i}`, t, m);
  }
  if (triggers.length && !m.capabilities.includes("triggers")) fail(where, "declares triggers but capabilities lacks triggers");
  if (!triggers.length && m.capabilities.includes("triggers")) fail(where, "capabilities lists triggers but no trigger is declared");
  const anyPending = full.some((f) => f.action.outcomes.some((o) => o.class === "pending"));
  if (m.capabilities.includes("async") && !anyPending) warn(where, "capabilities lists async but no action declares a pending outcome");
  const anyOptions = full.some((f) => usesOptions(f.action.input)) || triggers.some((t) => t.filter && usesOptions(t.filter));
  if (m.capabilities.includes("options") && !anyOptions) warn(where, "capabilities lists options but no field uses x-fcp-options");
  return resolved;
}

const manifests = {};
for (const name of readdirSync(MANIFEST_DIR).sort()) {
  const dir = join(MANIFEST_DIR, name);
  if (!existsSync(join(dir, "manifest.json"))) continue;
  const m = checkManifest(dir);
  if (m) manifests[name] = m;
}
if (Object.keys(manifests).length < 6) fail("examples/manifests", "at least six example manifests are required");

// ----------------------------------------------------------------- messages --

const findAction = (m, id, revision) => m.actions.find((a) => a.id === id && (revision === undefined || a.revision === revision));
const findTrigger = (m, type, revision) =>
  (m.triggers || []).filter((t) => t.type === type && (revision === undefined || t.revision === revision)).sort((a, b) => b.revision - a.revision)[0];

function checkHeaders(where, msg, required) {
  for (const [name, expected] of Object.entries(required)) {
    const v = headerValue(msg.headers, name);
    if (v === undefined) fail(where, `missing header ${name}`);
    else if (expected !== true && v !== expected) fail(where, `header ${name} must be ${expected}, got ${v}`);
    else ok();
  }
}

function checkSignature(where, req) {
  const id = headerValue(req.headers, "webhook-id");
  const ts = headerValue(req.headers, "webhook-timestamp");
  const sig = headerValue(req.headers, "webhook-signature");
  if (!id || !ts || !sig) return fail(where, "signed delivery needs webhook-id, webhook-timestamp and webhook-signature");
  if (!/^[0-9]+$/.test(ts)) fail(where, "webhook-timestamp must be integer seconds");
  const expected = webhookSignature(EXAMPLE_SIGNING_SECRET, id, ts, JSON.stringify(req.body));
  if (!sig.split(" ").includes(expected)) fail(where, "webhook-signature does not verify with the example secret (run npm run sign-examples)");
  else ok();
}

function checkProblemResponse(where, res) {
  checkHeaders(where, res, { "Content-Type": "application/problem+json" });
  validateAgainst(`${where} body`, "problem.schema.json", res.body);
  if (res.body.status !== res.status) fail(where, "problem status must equal the HTTP status");
  const name = String(res.body.type).replace(PROBLEM_BASE, "");
  if (["rate_limited", "unavailable"].includes(name) && headerValue(res.headers, "Retry-After") === undefined) fail(where, `${name} requires Retry-After`);
  return name;
}

function checkOutputForOutcome(where, action, body, { allowPending, pendingName }) {
  const o = action.outcomes.find((x) => x.name === body.outcome);
  if (!o) return fail(where, `outcome ${body.outcome} is not declared by ${action.id} revision ${action.revision}`);
  if (pendingName) {
    const p = action.outcomes.find((x) => x.name === pendingName);
    if (!p || !p.resolves_to.includes(body.outcome)) fail(where, `outcome ${body.outcome} is not in resolves_to of ${pendingName}`);
  }
  if (o.class === "pending" && !allowPending) fail(where, "pending outcome returned where a final outcome is required");
  if (o.class !== "pending" && allowPending === "only") fail(where, "HTTP 202 must carry a pending outcome");
  checkInstance(where, o.output, body.output, `output of ${o.name}`);
  return o;
}

function checkCallLike(where, ex, m, action, requestBody) {
  const req = ex.request;
  // An unsupported_version example deliberately sends another protocol version.
  const versionProblem = ex.response.body && ex.response.body.type === `${PROBLEM_BASE}unsupported_version`;
  // An invalid_input example may deliberately send a malformed Idempotency-Key.
  const invalidInputProblem = ex.response.body && ex.response.body.type === `${PROBLEM_BASE}invalid_input`;
  checkHeaders(`${where} request`, req, { "FCP-Version": versionProblem ? true : PROTOCOL_VERSION, "Content-Type": "application/json", "Idempotency-Key": true });
  const key = headerValue(req.headers, "Idempotency-Key");
  if (!invalidInputProblem && key && !/^"[\x20-\x21\x23-\x5b\x5d-\x7e]{1,255}"$/.test(key)) fail(`${where} request`, "Idempotency-Key must be a quoted structured-field string");
  if (req.url !== `${m.base_url}/actions/${ex.action}`) fail(`${where} request`, `url must be ${m.base_url}/actions/${ex.action}`);
  validateAgainst(`${where} request body`, "call-request.schema.json", requestBody);
  checkInstance(`${where} request body`, action.input, requestBody.input, "input");
  // Data minimisation: only core context plus requested fields.
  const requested = new Set((action.context || []).map((c) => c.field));
  for (const k of Object.keys(requestBody.context)) {
    if (CORE_CONTEXT.includes(k) || k === "ext") continue;
    if (k === "test_outcome") continue;
    if (k === "channel" && requested.has("channel")) continue;
    if (k === "contact") {
      for (const ck of Object.keys(requestBody.context.contact)) {
        // phone_attestation is part of contact.phone, never requested on its own (FCP-CALL-015, FCP-PROF-040);
        // the schema requires the two together.
        if (ck === "phone_attestation" && requestBody.context.contact.phone !== undefined) continue;
        if (!requested.has(`contact.${ck}`) && !(ck === "ref" && [...requested].some((f) => f.startsWith("contact.")))) {
          fail(`${where} request body`, `context.contact.${ck} sent but not requested by the action`);
        }
      }
      continue;
    }
    fail(`${where} request body`, `context.${k} sent but not requested by the action`);
  }
  for (const c of action.context || []) {
    if (!c.required) continue;
    const [head, sub] = c.field.split(".");
    const has = sub ? requestBody.context[head] && requestBody.context[head][sub] !== undefined : requestBody.context[head] !== undefined;
    if (!has) fail(`${where} request body`, `required context field ${c.field} missing`);
  }
  if (requestBody.context.mode === "test" && !m.capabilities.includes("test_mode")) fail(where, "mode test sent to a system without test_mode");
  if (requestBody.context.test_outcome && !action.outcomes.some((o) => o.name === requestBody.context.test_outcome)) fail(where, "test_outcome names an undeclared outcome");
  const hasPending = action.outcomes.some((o) => o.class === "pending");
  if (hasPending && !requestBody.resume) fail(`${where} request body`, "calls to actions with a pending outcome must carry resume");
  if (!hasPending && requestBody.resume) warn(`${where} request body`, "resume sent to an action without a pending outcome");
}

function checkExchange(file) {
  const where = rel(file);
  const ex = loadJson(file);
  for (const k of ["title", "kind", "request", "response"]) if (!(k in ex)) return fail(where, `missing ${k}`);
  const { request: req, response: res } = ex;
  for (const [label, part, keys] of [["request", req, ["from", "method", "url", "headers"]], ["response", res, ["status", "headers"]]]) {
    for (const k of keys) if (!(k in part)) fail(where, `${label} missing ${k}`);
  }
  if (req.body !== undefined && req.schema) validateAgainst(`${where} request body`, req.schema, req.body);
  if (res.body !== undefined && res.schema) validateAgainst(`${where} response body`, res.schema, res.body);
  if (res.body !== undefined && !res.schema) fail(where, "response body without schema");
  if (req.body !== undefined && !req.schema) fail(where, "request body without schema");

  const m = ex.manifest ? manifests[ex.manifest] : null;
  if (ex.manifest && !m) return fail(where, `unknown manifest ${ex.manifest}`);
  const action = m && ex.action ? findAction(m, ex.action, req.body && req.body.revision) : null;
  if (ex.action && !action) return fail(where, `action ${ex.action} (revision ${req.body && req.body.revision}) not in manifest ${ex.manifest}`);
  const isProblem = res.status >= 400;

  switch (ex.kind) {
    case "manifest_fetch": {
      if (req.method !== "GET") fail(where, "manifest fetch must be GET");
      checkHeaders(`${where} request`, req, { "FCP-Version": PROTOCOL_VERSION });
      if (res.status === 200) {
        checkHeaders(`${where} response`, res, { "Content-Type": "application/json", ETag: true, "Cache-Control": true });
        if (!ex.response.body_file) fail(where, "manifest fetch response needs body_file");
        else if (!existsSync(join(dirname(file), ex.response.body_file))) fail(where, `body_file ${ex.response.body_file} not found`);
      } else if (res.status === 304) {
        if (!headerValue(req.headers, "If-None-Match")) fail(where, "304 only answers a conditional request");
        checkHeaders(`${where} response`, res, { ETag: true });
      }
      break;
    }
    case "call": {
      checkCallLike(where, ex, m, action, req.body);
      // Test mode (FCP-PROF-020, FCP-PROF-036): the answer follows test_outcome; a final
      // outcome of a pending outcome is reached through that pending outcome.
      const testOutcome = req.body.context && req.body.context.mode === "test" ? req.body.context.test_outcome : undefined;
      const testPending = testOutcome
        ? action.outcomes.find((o) => o.class === "pending" && (o.name === testOutcome || o.resolves_to.includes(testOutcome)))
        : undefined;
      if (res.status === 200) {
        if (res.schema !== "result.schema.json#/$defs/sync") fail(where, "HTTP 200 results use result.schema.json#/$defs/sync");
        if (testOutcome && testPending) fail(where, `test_outcome ${testOutcome} must be answered with HTTP 202 and the pending outcome ${testPending.name} (FCP-PROF-036)`);
        else if (testOutcome && res.body.outcome !== testOutcome) fail(where, `a test-mode call answers with the outcome test_outcome names (${testOutcome}) (FCP-PROF-020)`);
        const o = checkOutputForOutcome(`${where} response`, action, res.body, { allowPending: false });
        if (o && o.per_item_of) {
          const items = getPointer(req.body.input, o.per_item_of);
          const keys = items.found ? items.value.map((it) => (typeof it === "string" ? it : it.id)) : [];
          if (!keys.includes(res.body.item)) fail(`${where} response`, "item must be one of the request's items");
        }
        if (o && o.enabled_by) {
          const flag = getPointer(req.body.input, o.enabled_by);
          const def = schemaAt(action.input, o.enabled_by);
          if ((flag.found ? flag.value : def && def.default) !== true) fail(`${where} response`, `${o.name} is not enabled for this input`);
        }
      } else if (res.status === 202) {
        if (res.schema !== "result.schema.json#/$defs/pending") fail(where, "HTTP 202 results use result.schema.json#/$defs/pending");
        checkOutputForOutcome(`${where} response`, action, res.body, { allowPending: "only" });
        if (originOf(res.body.operation.status_url) !== originOf(m.base_url)) fail(where, "status_url must share the origin of base_url");
        if (testOutcome) {
          if (!testPending) fail(where, `test_outcome ${testOutcome} is not pending and is not in any resolves_to: answer it with HTTP 200 (FCP-PROF-020)`);
          else if (res.body.outcome !== testPending.name) fail(where, `test_outcome ${testOutcome} must be answered with the pending outcome ${testPending.name} (FCP-PROF-036)`);
          else if (testOutcome !== testPending.name && res.body.operation.poll_after_s > 10) {
            fail(where, "an operation that resolves to test_outcome needs poll_after_s of at most 10 (FCP-PROF-036)");
          }
        }
      } else if (isProblem) {
        const name = checkProblemResponse(`${where} response`, res);
        if (name === "unsupported_version" && headerValue(req.headers, "FCP-Version") === PROTOCOL_VERSION) {
          fail(where, "unsupported_version answers a request that named another protocol version");
        }
      } else fail(where, `unexpected status ${res.status} for a call`);
      break;
    }
    case "operation_status": {
      if (req.method !== "GET") fail(where, "status polling must be GET");
      if (originOf(req.url) !== originOf(m.base_url)) fail(where, "status_url must share the origin of base_url");
      checkHeaders(`${where} request`, req, { "FCP-Version": PROTOCOL_VERSION });
      const act = findAction(m, ex.action);
      if (res.status === 202) {
        checkHeaders(`${where} response`, res, { "Retry-After": true });
        if (res.body.outcome !== ex.pending_outcome) fail(where, "pending status must repeat the pending outcome");
        checkOutputForOutcome(`${where} response`, act, res.body, { allowPending: "only" });
      } else if (res.status === 200) {
        if (res.schema !== "operation-status.schema.json#/$defs/final") fail(where, "HTTP 200 status uses operation-status.schema.json#/$defs/final");
        checkOutputForOutcome(`${where} response`, act, res.body, { allowPending: false, pendingName: ex.pending_outcome });
      } else if (isProblem) checkProblemResponse(`${where} response`, res);
      break;
    }
    case "operation_cancel": {
      if (req.method !== "DELETE") fail(where, "cancel must be DELETE");
      if (originOf(req.url) !== originOf(m.base_url)) fail(where, "status_url must share the origin of base_url");
      if (![204, 405].includes(res.status) && !isProblem) fail(where, "cancel answers 204 (or 405 when unsupported)");
      // 405 is not a problem type (FCP-RES-026); other error answers are problems, and a
      // 410 is gone: the operation already has a final result (FCP-RES-035).
      if (isProblem && res.status !== 405) {
        const name = checkProblemResponse(`${where} response`, res);
        if (res.status === 410 && name !== "gone") fail(where, "a 410 answer to a cancel is the problem gone (FCP-RES-035)");
      }
      break;
    }
    case "resume":
    case "heartbeat": {
      if (req.from !== "system" || req.method !== "POST") fail(where, "resume is a POST from the system");
      checkHeaders(`${where} request`, req, { "FCP-Version": PROTOCOL_VERSION, "Content-Type": "application/json" });
      checkSignature(`${where} request`, req);
      const want = ex.kind === "resume" ? "resume-request.schema.json#/$defs/final" : "resume-request.schema.json#/$defs/heartbeat";
      if (req.schema !== want) fail(where, `request schema must be ${want}`);
      if (ex.kind === "resume" && res.status === 200) {
        checkOutputForOutcome(`${where} request`, findAction(m, ex.action), req.body, { allowPending: false, pendingName: ex.pending_outcome });
      }
      if (isProblem) checkProblemResponse(`${where} response`, res);
      break;
    }
    case "subscribe":
    case "renew":
    case "unsubscribe": {
      checkHeaders(`${where} request`, req, { "FCP-Version": PROTOCOL_VERSION });
      if (ex.kind === "subscribe") {
        if (req.method !== "POST" || req.url !== `${m.base_url}/subscriptions`) fail(where, `subscribe is POST ${m.base_url}/subscriptions`);
        const t = findTrigger(m, req.body.trigger, req.body.revision);
        if (!t) return fail(where, `trigger ${req.body.trigger} not declared`);
        if (req.body.filter) {
          if (!t.filter) fail(where, "trigger declares no filter");
          else checkInstance(`${where} request body`, t.filter, req.body.filter, "filter");
        }
        if (res.status === 201) {
          const loc = headerValue(res.headers, "Location");
          if (!loc) fail(where, "201 needs a Location header");
          else if (originOf(loc) !== originOf(m.base_url)) fail(where, "Location must share the origin of base_url");
          if (res.body.trigger !== req.body.trigger) fail(where, "response trigger must match request");
        }
      } else if (ex.kind === "renew") {
        if (req.method !== "POST" || !req.url.endsWith("/renew")) fail(where, "renew is POST {Location}/renew");
      } else if (req.method !== "DELETE" || res.status !== 204) fail(where, "unsubscribe is DELETE {Location} answered 204");
      if (originOf(req.url) !== originOf(m.base_url)) fail(where, "subscription URLs share the origin of base_url");
      if (isProblem) checkProblemResponse(`${where} response`, res);
      break;
    }
    case "event": {
      if (req.from !== "system" || req.method !== "POST") fail(where, "events are POSTed by the system");
      checkHeaders(`${where} request`, req, { "FCP-Version": PROTOCOL_VERSION, "Content-Type": "application/cloudevents+json" });
      checkSignature(`${where} request`, req);
      if (req.schema !== "event.schema.json#/$defs/webhook") fail(where, "pushed events use event.schema.json#/$defs/webhook");
      if (headerValue(req.headers, "webhook-id") !== req.body.id) fail(where, "webhook-id must equal the CloudEvents id");
      checkEvent(`${where} request body`, m, req.body);
      if (res.status === 200 && res.schema !== "event-ack.schema.json") fail(where, "event replies use event-ack.schema.json");
      if (isProblem) checkProblemResponse(`${where} response`, res);
      break;
    }
    case "event_poll": {
      if (req.method !== "GET" || !req.url.startsWith(`${m.base_url}/events?`)) fail(where, `poll is GET ${m.base_url}/events?...`);
      checkHeaders(`${where} request`, req, { "FCP-Version": PROTOCOL_VERSION });
      for (const [i, ev] of (res.body.events || []).entries()) {
        const t = findTrigger(m, ev.type, ev.fcprevision);
        if (t && !t.delivery.includes("poll")) fail(where, `${ev.type} does not declare poll delivery`);
        checkEvent(`${where} response body/events/${i}`, m, ev);
      }
      break;
    }
    case "options": {
      if (req.method !== "POST" || req.url !== `${m.base_url}/options`) fail(where, `options is POST ${m.base_url}/options`);
      checkHeaders(`${where} request`, req, { "FCP-Version": PROTOCOL_VERSION, "Content-Type": "application/json" });
      if (!m.capabilities.includes("options")) fail(where, "system does not declare options");
      const act = findAction(m, req.body.action, req.body.revision);
      if (!act) return fail(where, "options request names an unknown action revision");
      const field = schemaAt(act.input, req.body.field);
      if (!field || !field["x-fcp-options"]) return fail(where, `field ${req.body.field} is not marked x-fcp-options`);
      const deps = field["x-fcp-options"].depends_on || [];
      for (const k of Object.keys(req.body.input)) if (!deps.includes(`/${k}`)) fail(where, `input member ${k} is not in depends_on`);
      if (res.status === 200) {
        const itemSchema = typeOf(field) === "array" ? deref(field.items, act.input) : field;
        for (const it of res.body.items) checkInstance(`${where} response`, { ...itemSchema, "x-fcp-options": undefined }, it.value, `option value ${it.value}`);
      }
      break;
    }
    default:
      fail(where, `unknown kind ${ex.kind}`);
  }
}

function checkEvent(where, m, ev) {
  const t = findTrigger(m, ev.type, ev.fcprevision);
  if (!t) return fail(where, `no trigger ${ev.type} revision ${ev.fcprevision} in the manifest`);
  checkInstance(where, t.payload, ev.data, "event data");
  const subject = getPointer(ev.data, t.subject);
  if (!subject.found || String(subject.value) !== ev.subject) fail(where, `subject must equal the value at ${t.subject}`);
  else ok();
  if (ev.source !== m.base_url) fail(where, "source must be the system's base_url (FCP-TRG-015)");
}

if (existsSync(MESSAGE_DIR)) {
  const files = listFiles(MESSAGE_DIR, (f) => f.endsWith(".json"));
  for (const f of files) checkExchange(f);
  const kinds = new Set(files.map((f) => loadJson(f).kind));
  for (const k of ["call", "operation_status", "resume", "subscribe", "event", "options"]) {
    if (!kinds.has(k)) fail("examples/messages", `no example of kind ${k}`);
  }
}

// ------------------------------------------------------------- requirements --

try {
  const built = buildRequirements();
  const reqFile = join(SPEC_DIR, "requirements.json");
  const current = existsSync(reqFile) ? readFileSync(reqFile, "utf8") : "";
  if (current !== built.json) fail(`spec/${VERSION_DIR}/requirements.json`, "out of date with the specification text (run npm run requirements)");
  else ok();
  const confFile = join(SPEC_DIR, "12-conformance.md");
  if (readFileSync(confFile, "utf8") !== built.conformance) fail(`spec/${VERSION_DIR}/12-conformance.md`, "generated conformance lists are out of date (run npm run requirements)");
  else ok();
  for (const e of built.errors) fail(`spec/${VERSION_DIR}`, e);
  validateAgainst(`spec/${VERSION_DIR}/requirements.json`, "requirements.schema.json", JSON.parse(built.json));
} catch (err) {
  fail(`spec/${VERSION_DIR}`, err.message);
}

// ------------------------------------------------------------------ report --

for (const w of warnings) console.log(`warning  ${w}`);
for (const e of errors) console.log(`error    ${e}`);
console.log(`\n${checks} checks passed, ${warnings.length} warnings, ${errors.length} errors.`);
console.log(`Manifests: ${Object.keys(manifests).join(", ")}`);
process.exit(errors.length ? 1 : 0);
