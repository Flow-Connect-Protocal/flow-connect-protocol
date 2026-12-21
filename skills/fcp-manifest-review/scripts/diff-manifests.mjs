#!/usr/bin/env node
// Compares two FCP manifests and classifies every change with the
// breaking-change rules of section 11.2 (chapter 11, Versioning).
//
// Usage: node diff-manifests.mjs <old-manifest.json> <new-manifest.json> [--today YYYY-MM-DD]
//
// Actions listed as summaries (href) are read from an "actions" folder next to
// each manifest file (<action id>.json), as the FCP repository keeps them.
// No dependencies; Node.js 20 or later.
//
// Each change is tagged:
//   breaking    a change section 11.2 lists as breaking
//   compatible  a change section 11.2 lists as compatible
//   check       a change a person must judge (the script cannot tell narrowing from widening, etc.)
//   info        worth knowing, no rule attached
// A breaking change inside an existing revision is a blocker (FCP-VER-005).
// Exit code: 1 when any blocker was found, else 0.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const args = process.argv.slice(2);
let today = new Date().toISOString().slice(0, 10);
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--today") today = args[++i];
  else files.push(args[i]);
}
if (files.length !== 2) {
  console.error("usage: node diff-manifests.mjs <old-manifest.json> <new-manifest.json> [--today YYYY-MM-DD]");
  process.exit(2);
}

function load(file) {
  const path = resolve(file);
  const m = JSON.parse(readFileSync(path, "utf8"));
  const actions = [];
  for (const a of m.actions || []) {
    if (a.href) {
      const detail = join(dirname(path), "actions", `${a.id}.json`);
      if (existsSync(detail)) {
        const d = JSON.parse(readFileSync(detail, "utf8"));
        if (d.id === a.id && d.revision === a.revision) {
          actions.push(d);
          continue;
        }
      }
      actions.push({ ...a, _summaryOnly: true });
    } else actions.push(a);
  }
  return { path, m, actions, triggers: m.triggers || [] };
}

const OLD = load(files[0]);
const NEW = load(files[1]);

const LATENCY = ["instant", "interactive", "slow", "deferred"];
const groups = [];
let current = null;
function group(title) {
  current = { title, items: [], verdicts: [] };
  groups.push(current);
  return current;
}
const add = (kind, where, msg) => current.items.push({ kind, where, msg });
const verdict = (sev, msg) => current.verdicts.push({ sev, msg });
const J = (v) => JSON.stringify(v);
const sameJson = (a, b) => J(a) === J(b);
const setOf = (x) => new Set(x === undefined ? [] : Array.isArray(x) ? x : [x]);
const minus = (a, b) => [...a].filter((x) => !b.has(x));

// ------------------------------------------------------------ manifest level --
group("manifest");
{
  const a = OLD.m;
  const b = NEW.m;
  if (a.fcp !== b.fcp) add("info", "fcp", `protocol version ${a.fcp} -> ${b.fcp}`);
  if (a.system?.id !== b.system?.id) add("check", "system.id", `${a.system?.id} -> ${b.system?.id}: every trigger type starts with system.id (M2), so existing subscriptions and saved flows stop matching`);
  if (a.base_url !== b.base_url) add("check", "base_url", `${a.base_url} -> ${b.base_url}: connections send credentials only to the origin of base_url (FCP-SEC-016); hosts must see the new manifest before calls move`);
  const ca = setOf(a.capabilities);
  const cb = setOf(b.capabilities);
  for (const c of minus(ca, cb)) add("check", "capabilities", `"${c}" removed: hosts stop offering what depends on it (§12.3)`);
  for (const c of minus(cb, ca)) add("info", "capabilities", `"${c}" added: confirm it is implemented (FCP-CONF-001)`);
  const authA = new Set((a.auth || []).map((x) => x.type));
  const authB = new Set((b.auth || []).map((x) => x.type));
  for (const t of minus(authA, authB)) add("check", "auth", `method ${t} removed: existing connections that use it stop working`);
  for (const t of minus(authB, authA)) add("info", "auth", `method ${t} added`);
  if ((a.languages || [])[0] !== (b.languages || [])[0]) add("check", "languages", `default language ${a.languages?.[0]} -> ${b.languages?.[0]}: every language map must contain the default (M5)`);
  for (const l of minus(setOf(a.languages), setOf(b.languages))) add("info", "languages", `language ${l} removed`);
  for (const l of minus(setOf(b.languages), setOf(a.languages))) add("compatible", "languages", `language ${l} added (text and translations are compatible changes)`);
  if (a.connection_test !== b.connection_test) add("info", "connection_test", `${a.connection_test} -> ${b.connection_test}`);
  if (!sameJson(a.http_signatures, b.http_signatures)) add("check", "http_signatures", "settings changed: a host without the profile refuses a connection when required is true (FCP-CONF-007)");
  if (!sameJson(a.system?.name, b.system?.name) || !sameJson(a.system?.description, b.system?.description)) add("compatible", "system", "name or description changed (text)");
}

// ----------------------------------------------------------- schema compare --
function deref(node, root, depth = 0) {
  let cur = node;
  while (cur && typeof cur.$ref === "string" && cur.$ref.startsWith("#") && depth < 20) {
    let t = root;
    for (const raw of cur.$ref.slice(1).split("/").slice(1)) {
      t = t?.[raw.replace(/~1/g, "/").replace(/~0/g, "~")];
    }
    if (!t) break;
    const { $ref, ...siblings } = cur;
    cur = { ...t, ...siblings };
    depth++;
  }
  return cur;
}
function types(s) {
  if (!s) return null;
  if (s.type !== undefined) return setOf(s.type);
  if (s.const !== undefined) return new Set([jsonType(s.const)]);
  if (Array.isArray(s.enum)) return new Set(s.enum.map(jsonType));
  return null;
}
function jsonType(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (Number.isInteger(v)) return "integer";
  return typeof v;
}
const consts = (s) =>
  Array.isArray(s?.enum) ? new Set(s.enum.map(J)) : Array.isArray(s?.oneOf) && s.oneOf.every((x) => x && "const" in x) ? new Set(s.oneOf.map((x) => J(x.const))) : null;

const LOWER = ["minLength", "minimum", "exclusiveMinimum", "minItems"];
const UPPER = ["maxLength", "maximum", "exclusiveMaximum", "maxItems"];

// mode "input" (input and filter schemas: host sends, system validates) or
// "output" (outputs and payloads: system sends, hosts validate and map).
function cmp(a0, b0, path, mode, roots, label) {
  const a = deref(a0, roots.a);
  const b = deref(b0, roots.b);
  if (!a || !b) return;
  const at = `${label} ${path || "/"}`;
  const isInput = mode === "input";
  const row = isInput ? (label.startsWith("filter") ? "Triggers: filter narrowed" : "Input") : label.startsWith("payload") ? "Triggers: payload" : "Output";

  if (a.$ref !== b.$ref && (a.$ref || b.$ref)) add("breaking", at, `$ref ${a.$ref || "(none)"} -> ${b.$ref || "(none)"}: the type changed (§11.2 ${row})`);

  const ta = types(a);
  const tb = types(b);
  if (ta && tb && !sameJson([...ta].sort(), [...tb].sort())) {
    const widened = [...ta].every((t) => tb.has(t) || (t === "integer" && tb.has("number")));
    if (isInput && widened) add("compatible", at, `type ${[...ta]} -> ${[...tb]} (looser input constraint)`);
    else add("breaking", at, `type ${[...ta]} -> ${[...tb]} (§11.2 ${row}: a type changed)`);
  }

  const ea = consts(a);
  const eb = consts(b);
  if (ea && eb) {
    const removed = minus(ea, eb);
    const added = minus(eb, ea);
    if (isInput) {
      if (removed.length) add("breaking", at, `enum value(s) removed: ${removed.join(", ")} (§11.2 ${row})`);
      if (added.length) add("compatible", at, `enum value(s) added: ${added.join(", ")} (looser input constraint)`);
    } else {
      if (added.length) {
        const why = label.startsWith("payload")
          ? "an enum value added to a trigger payload needs a new trigger revision, exactly as for an action output"
          : "breaking when flows branch on this member";
        add("breaking", at, `enum value(s) added: ${added.join(", ")} (§11.2 ${row}: ${why})`);
      }
      if (removed.length) add("info", at, `enum value(s) no longer produced: ${removed.join(", ")}`);
    }
  } else if (ea && !eb) add(isInput ? "compatible" : "check", at, "enum removed");
  else if (!ea && eb) add(isInput ? "breaking" : "info", at, isInput ? `enum added: input narrowed (§11.2 ${row})` : "enum added");
  if (a.const !== undefined && b.const !== undefined && !sameJson(a.const, b.const)) add("breaking", at, `const ${J(a.const)} -> ${J(b.const)}`);

  if (isInput && !sameJson(a.default, b.default)) add("breaking", at, `default ${J(a.default)} -> ${J(b.default)} (§11.2 Input: a default changed)`);

  for (const kw of ["format", "pattern"]) {
    if (a[kw] === b[kw]) continue;
    if (isInput) {
      if (a[kw] === undefined) add("breaking", at, `${kw} added: ${b[kw]} (§11.2 Input: narrowed)`);
      else if (b[kw] === undefined) add("compatible", at, `${kw} removed (looser input constraint)`);
      else add(kw === "format" ? "breaking" : "check", at, `${kw} ${a[kw]} -> ${b[kw]}${kw === "pattern" ? ": breaking if narrowed (§11.2 Input)" : " (§11.2 Input)"}`);
    } else add("check", at, `${kw} ${a[kw] ?? "(none)"} -> ${b[kw] ?? "(none)"}: breaking if flows rely on the old form (§11.2 ${row}: a type changed)`);
  }

  if (isInput) {
    for (const kw of LOWER) {
      if (a[kw] === b[kw]) continue;
      if (b[kw] !== undefined && (a[kw] === undefined || b[kw] > a[kw])) add("breaking", at, `${kw} ${a[kw] ?? "(none)"} -> ${b[kw]} (§11.2 Input: narrowed)`);
      else add("compatible", at, `${kw} ${a[kw]} -> ${b[kw] ?? "(none)"} (looser input constraint)`);
    }
    for (const kw of UPPER) {
      if (a[kw] === b[kw]) continue;
      if (b[kw] !== undefined && (a[kw] === undefined || b[kw] < a[kw])) add("breaking", at, `${kw} ${a[kw] ?? "(none)"} -> ${b[kw]} (§11.2 Input: narrowed)`);
      else add("compatible", at, `${kw} ${a[kw]} -> ${b[kw] ?? "(none)"} (looser input constraint)`);
    }
    if (a.multipleOf !== b.multipleOf) add("check", at, `multipleOf ${a.multipleOf ?? "(none)"} -> ${b.multipleOf ?? "(none)"}`);
    if (!a.uniqueItems && b.uniqueItems) add("breaking", at, "uniqueItems added (§11.2 Input: narrowed)");
    for (const x of ["x-fcp-static", "x-fcp-secret"]) {
      if (!a[x] && b[x]) add("breaking", at, `${x} added (§11.2 Input)`);
      if (a[x] && !b[x]) add("check", at, `${x} removed: hosts stop treating the value as ${x === "x-fcp-secret" ? "a vaulted secret" : "fixed at design time"}`);
    }
    if (!sameJson(a["x-fcp-options"], b["x-fcp-options"])) add("check", at, `x-fcp-options ${J(a["x-fcp-options"]) ?? "(none)"} -> ${J(b["x-fcp-options"]) ?? "(none)"}: depends_on must list every member the options depend on (FCP-OPT-002)`);
    if (a.additionalProperties !== false && b.additionalProperties === false) add("breaking", at, "additionalProperties set to false (§11.2 Input: narrowed)");
  }
  if (a["x-fcp-sensitive"] !== b["x-fcp-sensitive"]) add("compatible", at, `x-fcp-sensitive ${a["x-fcp-sensitive"] ?? "(none)"} -> ${b["x-fcp-sensitive"] ?? "(none)"} (annotation only)`);

  const pa = a.properties || {};
  const pb = b.properties || {};
  const ra = setOf(a.required);
  const rb = setOf(b.required);
  for (const k of Object.keys(pa)) {
    if (!(k in pb)) add("breaking", `${label} ${path}/${k}`, `member removed or renamed (§11.2 ${row})`);
  }
  for (const k of Object.keys(pb)) {
    if (k in pa) continue;
    const where = `${label} ${path}/${k}`;
    if (isInput) {
      if (rb.has(k)) add("breaking", where, `new required member (§11.2 ${row})`);
      else add("compatible", where, "new optional member");
    } else {
      add("compatible", where, "new member");
      if (b.additionalProperties === false) {
        add("check", where, "the output schema is closed (additionalProperties: false): hosts still holding the old cached manifest reject results that carry this member until they revalidate (FCP-VER-013, FCP-DISC-021)");
      }
    }
  }
  for (const k of Object.keys(pa)) {
    if (!(k in pb)) continue;
    const where = `${label} ${path}/${k}`;
    if (isInput) {
      if (!ra.has(k) && rb.has(k)) add("breaking", where, `member became required (§11.2 ${row})`);
      if (ra.has(k) && !rb.has(k)) add("compatible", where, "member no longer required (looser input constraint)");
    } else {
      if (ra.has(k) && !rb.has(k)) add("breaking", where, `required member made optional (§11.2 ${row})`);
      if (!ra.has(k) && rb.has(k)) add("info", where, "member is now always present");
    }
    cmp(pa[k], pb[k], `${path}/${k}`, mode, roots, label);
  }
  if (a.items && b.items && typeof a.items === "object" && typeof b.items === "object") cmp(a.items, b.items, `${path}/*`, mode, roots, label);
}

// ----------------------------------------------------------- action compare --
function compareAction(a, b, label) {
  if (a._summaryOnly || b._summaryOnly) {
    add("check", label, "summary only (no detail document next to the manifest): input and outcomes not compared");
  }
  if (!sameJson(a.title, b.title) || !sameJson(a.description, b.description)) add("compatible", "title/description", "text or translations changed");
  const ea = setOf(a.effects);
  const eb = setOf(b.effects);
  const widened = minus(eb, ea);
  if (widened.length) add("breaking", "effects", `widened with ${widened.join(", ")} (§11.2 Behaviour)`);
  const narrowed = minus(ea, eb);
  if (narrowed.length) add("check", "effects", `no longer declares ${narrowed.join(", ")}: confirm the action really cannot do this any more (FCP-SEC-029)`);
  if (a.latency !== b.latency && a.latency && b.latency) {
    if (LATENCY.indexOf(b.latency) > LATENCY.indexOf(a.latency)) add("breaking", "latency", `${a.latency} -> ${b.latency}: slowed (§11.2 Behaviour)`);
    else add("compatible", "latency", `${a.latency} -> ${b.latency}: faster`);
  }
  if (a._summaryOnly || b._summaryOnly) return;

  cmp(a.input, b.input, "", "input", { a: a.input, b: b.input }, "input");

  const oa = Object.fromEntries((a.outcomes || []).map((o) => [o.name, o]));
  const ob = Object.fromEntries((b.outcomes || []).map((o) => [o.name, o]));
  for (const n of Object.keys(oa)) if (!ob[n]) add("breaking", `outcome ${n}`, "removed or renamed (§11.2 Outcomes)");
  for (const n of Object.keys(ob)) {
    if (oa[n]) continue;
    if (ob[n].optional) add("compatible", `outcome ${n}`, "new optional outcome");
    else add("breaking", `outcome ${n}`, "new outcome that is not optional: every saved flow would have an unwired exit (§11.2 Outcomes)");
  }
  for (const n of Object.keys(oa)) {
    const x = oa[n];
    const y = ob[n];
    if (!y) continue;
    const at = `outcome ${n}`;
    if (x.class !== y.class) add("breaking", at, `class ${x.class} -> ${y.class} (§11.2 Outcomes)`);
    if (!sameJson([...setOf(x.resolves_to)].sort(), [...setOf(y.resolves_to)].sort())) add("breaking", at, `resolves_to ${J(x.resolves_to)} -> ${J(y.resolves_to)} (§11.2 Outcomes)`);
    for (const kw of ["per_item_of", "enabled_by"]) if (x[kw] !== y[kw]) add("breaking", at, `${kw} ${x[kw] ?? "(none)"} -> ${y[kw] ?? "(none)"} (§11.2 Outcomes)`);
    if (!!x.optional !== !!y.optional) {
      if (x.optional) add("check", at, "no longer optional: flows that left it unwired cannot be published again until it is wired (FCP-OUT-007); treat as breaking");
      else add("compatible", at, "now optional");
    }
    if (!sameJson(x.title, y.title) || !sameJson(x.description, y.description)) add("compatible", at, "title or description changed");
    cmp(x.output, y.output, "", "output", { a: x.output, b: y.output }, `output of ${n}`);
  }

  const ca = Object.fromEntries((a.context || []).map((c) => [c.field, c]));
  const cb = Object.fromEntries((b.context || []).map((c) => [c.field, c]));
  for (const f of Object.keys(cb)) {
    if (!ca[f]) add(cb[f].required ? "breaking" : "compatible", `context ${f}`, cb[f].required ? "new required context field (§11.2 Behaviour)" : "new context request that is not required");
    else if (!ca[f].required && cb[f].required) add("breaking", `context ${f}`, "became required (§11.2 Behaviour)");
    else if (!sameJson(ca[f].purpose, cb[f].purpose)) add("compatible", `context ${f}`, "purpose text changed");
  }
  for (const f of Object.keys(ca)) if (!cb[f]) add("info", `context ${f}`, "no longer requested");
  if (!sameJson(a.examples, b.examples)) add("compatible", "examples", "examples changed (new examples are compatible)");
}

function compareTrigger(a, b) {
  if (!sameJson(a.title, b.title) || !sameJson(a.description, b.description)) add("compatible", "title/description", "text or translations changed");
  cmp(a.payload, b.payload, "", "output", { a: a.payload, b: b.payload }, "payload");
  if (a.subject !== b.subject) add("breaking", "subject", `${a.subject} -> ${b.subject} (§11.2 Triggers)`);
  if (!sameJson(a.correlation, b.correlation)) add("breaking", "correlation", `${J(a.correlation)} -> ${J(b.correlation)} (§11.2 Triggers)`);
  if (a.filter && b.filter) cmp(a.filter, b.filter, "", "input", { a: a.filter, b: b.filter }, "filter");
  else if (a.filter && !b.filter) add("breaking", "filter", "filter removed: hosts that subscribed with one are refused (§11.2 Triggers)");
  else if (!a.filter && b.filter) add("compatible", "filter", "filter added");
  const da = setOf(a.delivery);
  const db = setOf(b.delivery);
  for (const d of minus(da, db)) add("check", "delivery", `${d} removed: hosts that poll stop receiving events`);
  for (const d of minus(db, da)) add("compatible", "delivery", `${d} added`);
  if (!sameJson(a.profiles, b.profiles)) add("check", "profiles", "conversational contact pointers changed");
}

// ------------------------------------------------------- walk the revisions --
function walk(kind, listA, listB, idOf, compare) {
  const key = (x) => `${idOf(x)}@${x.revision}`;
  const A = new Map(listA.map((x) => [key(x), x]));
  const B = new Map(listB.map((x) => [key(x), x]));
  const ids = [...new Set([...listA, ...listB].map(idOf))].sort();
  for (const id of ids) {
    const revsA = listA.filter((x) => idOf(x) === id).map((x) => x.revision).sort((p, q) => p - q);
    const revsB = listB.filter((x) => idOf(x) === id).map((x) => x.revision).sort((p, q) => p - q);
    for (const r of [...new Set([...revsA, ...revsB])].sort((p, q) => p - q)) {
      const a = A.get(`${id}@${r}`);
      const b = B.get(`${id}@${r}`);
      if (a && b) {
        group(`${kind} ${id} revision ${r} (in both manifests)`);
        compare(a, b, `${kind} ${id}`);
        checkLifecycle(a, b);
        if (current.items.some((i) => i.kind === "breaking")) {
          verdict("blocker", `breaking change inside existing revision ${r}: publish it as a new revision and keep serving ${r} (FCP-VER-005)`);
        }
      } else if (a && !b) {
        group(`${kind} ${id} revision ${r} (removed)`);
        if (a.deprecated && a.sunset && a.sunset < today) add("info", "lifecycle", `retired after its sunset ${a.sunset}: calls must now get unknown_revision listing the revisions still served in supported_revisions (FCP-VER-009)`);
        else verdict("blocker", a.deprecated ? `revision removed before the end of its sunset date ${a.sunset}: keep serving it through that date (FCP-VER-008)` : "revision removed without being deprecated first: deprecate it with a sunset at least 12 months after the deprecation is first published, and keep serving it through that date (FCP-VER-008)");
      } else if (b) {
        group(`${kind} ${id} revision ${r} (new)`);
        const prevA = revsA.filter((x) => x < r).pop();
        if (revsA.length && r <= Math.max(...revsA)) verdict("blocker", `revision ${r} is not higher than revisions already published (${revsA.join(", ")}): revision numbers must increase and are never reused (FCP-VER-006)`);
        if (prevA !== undefined) {
          const prev = A.get(`${id}@${prevA}`);
          add("info", "compared with", `revision ${prevA} of the old manifest`);
          compare(prev, b, `${kind} ${id}`);
          const breaking = current.items.filter((i) => i.kind === "breaking").length;
          if (!breaking) verdict("nit", `no breaking change against revision ${prevA}: compatible changes keep the revision (§11.2), so a new revision was not needed`);
          if (B.has(`${id}@${prevA}`)) {
            const old = B.get(`${id}@${prevA}`);
            if (!old.deprecated) add("info", "lifecycle", `revision ${prevA} is still served and not deprecated`);
          }
        } else add("info", "lifecycle", "new " + kind);
      }
    }
  }
}

function checkLifecycle(a, b) {
  if (!a.deprecated && b.deprecated) {
    if (!b.sunset) verdict("blocker", "deprecated without a sunset date (M13)");
    else {
      const min = new Date(`${today}T00:00:00Z`);
      min.setUTCFullYear(min.getUTCFullYear() + 1);
      const earliest = min.toISOString().slice(0, 10);
      if (b.sunset < earliest) {
        verdict("blocker", `sunset ${b.sunset} is less than 12 months after the deprecation is first published (taken as today, ${today}): set the sunset to ${earliest} or later, and keep serving the revision through it (FCP-VER-008)`);
      } else add("info", "lifecycle", `deprecated, sunset ${b.sunset}`);
    }
    if (!b.replaced_by) verdict("should-fix", "deprecated revision has no replaced_by (FCP-VER-007)");
  }
  if (a.deprecated && b.deprecated && a.sunset && b.sunset && b.sunset < a.sunset) {
    verdict("blocker", `sunset moved earlier (${a.sunset} -> ${b.sunset}): an announced sunset date may move later, never earlier (FCP-VER-008)`);
  }
}

walk("action", OLD.actions, NEW.actions, (x) => x.id, compareAction);
walk("trigger", OLD.triggers, NEW.triggers, (x) => x.type, compareTrigger);

// ------------------------------------------------------------------ report --
console.log(`FCP manifest diff (rules of section 11.2), today ${today}`);
console.log(`  old: ${OLD.path}`);
console.log(`  new: ${NEW.path}\n`);
let blockers = 0;
let shown = 0;
for (const g of groups) {
  if (!g.items.length && !g.verdicts.length) continue;
  shown++;
  console.log(`== ${g.title}`);
  for (const v of g.verdicts) {
    if (v.sev === "blocker") blockers++;
    console.log(`  ${v.sev.toUpperCase().padEnd(11)} ${v.msg}`);
  }
  for (const i of g.items) console.log(`  ${i.kind.padEnd(11)} ${i.where}: ${i.msg}`);
  console.log("");
}
if (!shown) console.log("No differences found.\n");
console.log(`${blockers} blocker(s). Judge every "check" line by hand; the script compares schemas structurally and cannot prove narrowing or widening.`);
process.exit(blockers ? 1 : 0);
