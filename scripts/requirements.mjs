#!/usr/bin/env node
// Builds requirements.json and the generated requirement lists in 12-conformance.md,
// inside the version folder named by VERSION_DIR in lib.mjs (spec/<version>/),
// from the requirement lines in the specification.
//
// A requirement line is a Markdown list item of this exact shape:
//   - **[FCP-CALL-007]** _(host · core)_ The host MUST ...
// where the parenthesis names who it applies to (system, host or both) and the
// conformance level or profile it belongs to.
//
// Usage: npm run requirements        (rewrites the generated files)
//        imported by validate.mjs    (checks they are up to date)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PROTOCOL_STATUS, PROTOCOL_VERSION, SPEC_DIR, VERSION_DIR } from "./lib.mjs";

export const PREFIXES = ["DISC", "CALL", "OUT", "ERR", "RES", "TRG", "OPT", "SEC", "REL", "VER", "CONF", "PROF", "MCP"];
export const LEVELS = ["core", "async", "triggers", "options", "conversational", "realtime", "test_mode", "worker_pull", "http_signatures", "mcp_binding"];
const APPLIES = ["system", "host", "both"];
const LINE = /^\s*[-*]\s+\*\*\[(FCP-([A-Z]+)-(\d{3}))\]\*\*\s+_\(([a-z]+)\s+·\s+([a-z_]+)\)_\s+(.+?)\s*$/;
const KEYWORD = /\b(MUST NOT|MUST|SHALL NOT|SHALL|REQUIRED|SHOULD NOT|SHOULD|NOT RECOMMENDED|RECOMMENDED|MAY|OPTIONAL)\b/;
const BEGIN = "<!-- BEGIN GENERATED: requirement lists (npm run requirements) -->";
const END = "<!-- END GENERATED -->";

function normaliseKeyword(k) {
  if (k.startsWith("MUST") || k.startsWith("SHALL") || k === "REQUIRED") return "MUST";
  if (k.startsWith("SHOULD") || k.endsWith("RECOMMENDED")) return "SHOULD";
  return "MAY";
}

export function buildRequirements() {
  const errors = [];
  const requirements = [];
  const seen = new Set();
  const files = readdirSync(SPEC_DIR).filter((f) => f.endsWith(".md")).sort();
  for (const file of files) {
    const chapter = file.replace(/\.md$/, "");
    const lines = readFileSync(join(SPEC_DIR, file), "utf8").split("\n");
    let fence = false;
    let generated = false;
    for (const [i, line] of lines.entries()) {
      const where = `${file}:${i + 1}`;
      if (line.startsWith(BEGIN)) generated = true;
      if (line.startsWith(END)) generated = false;
      if (/^\s*```/.test(line)) fence = !fence;
      if (fence || generated) continue;
      const m = LINE.exec(line);
      if (!m) {
        if (/\*\*\[FCP-[A-Z]+-\d+\]\*\*/.test(line)) errors.push(`${where}: malformed requirement line`);
        if (file !== "index.md" && KEYWORD.test(line.replace(/`[^`]*`/g, ""))) {
          errors.push(`${where}: BCP 14 keyword outside a requirement line: ${line.trim().slice(0, 80)}`);
        }
        continue;
      }
      const [, id, prefix, , applies, level, text] = m;
      if (!PREFIXES.includes(prefix)) errors.push(`${where}: unknown prefix ${prefix}`);
      if (!APPLIES.includes(applies)) errors.push(`${where}: applies_to must be system, host or both`);
      if (!LEVELS.includes(level)) errors.push(`${where}: unknown level ${level}`);
      if (seen.has(id)) errors.push(`${where}: duplicate requirement id ${id}`);
      seen.add(id);
      const kw = KEYWORD.exec(text.replace(/`[^`]*`/g, ""));
      if (!kw) errors.push(`${where}: ${id} has no BCP 14 keyword`);
      requirements.push({
        id,
        chapter,
        level,
        applies_to: applies,
        keyword: kw ? normaliseKeyword(kw[1]) : "MUST",
        text,
      });
    }
  }

  const summary = { by_chapter: {}, by_level: {}, by_keyword: {} };
  for (const r of requirements) {
    summary.by_chapter[r.chapter] = (summary.by_chapter[r.chapter] || 0) + 1;
    summary.by_level[r.level] = (summary.by_level[r.level] || 0) + 1;
    summary.by_keyword[r.keyword] = (summary.by_keyword[r.keyword] || 0) + 1;
  }
  const doc = {
    protocol_version: PROTOCOL_VERSION,
    status: PROTOCOL_STATUS,
    note: `Generated from the requirement lines in spec/${VERSION_DIR}/*.md by npm run requirements. Do not edit by hand.`,
    count: requirements.length,
    summary,
    requirements,
  };
  const json = JSON.stringify(doc, null, 2) + "\n";

  // Generated lists for chapter 12.
  const esc = (s) => s.replace(/\|/g, "\\|");
  const out = [BEGIN, ""];
  out.push("| Level | System MUST | Host MUST | SHOULD | MAY | Total |", "|---|---:|---:|---:|---:|---:|");
  for (const level of LEVELS) {
    const rs = requirements.filter((r) => r.level === level);
    if (!rs.length) continue;
    const n = (f) => rs.filter(f).length;
    out.push(
      `| \`${level}\` | ${n((r) => r.keyword === "MUST" && r.applies_to !== "host")} | ${n((r) => r.keyword === "MUST" && r.applies_to !== "system")} | ${n((r) => r.keyword === "SHOULD")} | ${n((r) => r.keyword === "MAY")} | ${rs.length} |`,
    );
  }
  out.push("", "Requirements that apply to both roles appear in both lists.", "");
  for (const level of LEVELS) {
    const rs = requirements.filter((r) => r.level === level && r.keyword === "MUST");
    if (!rs.length) continue;
    out.push(`### Level \`${level}\``, "");
    for (const [role, label] of [["system", "System MUST"], ["host", "Host MUST"]]) {
      const list = rs.filter((r) => r.applies_to === role || r.applies_to === "both");
      out.push(`#### ${label} (${list.length})`, "");
      if (!list.length) {
        out.push("None.", "");
        continue;
      }
      out.push("| ID | Chapter | Requirement |", "|---|---|---|");
      for (const r of list) out.push(`| ${r.id} | [${r.chapter}](${r.chapter}.md) | ${esc(r.text)} |`);
      out.push("");
    }
  }
  out.push(END);
  const confPath = join(SPEC_DIR, "12-conformance.md");
  const conf = readFileSync(confPath, "utf8");
  const start = conf.indexOf(BEGIN);
  const stop = conf.indexOf(END);
  let conformance = conf;
  if (start === -1 || stop === -1) errors.push("12-conformance.md: generated block markers not found");
  else conformance = conf.slice(0, start) + out.join("\n") + conf.slice(stop + END.length);

  return { json, conformance, errors, requirements };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const built = buildRequirements();
  writeFileSync(join(SPEC_DIR, "requirements.json"), built.json);
  writeFileSync(join(SPEC_DIR, "12-conformance.md"), built.conformance);
  for (const e of built.errors) console.error(`error  ${e}`);
  console.log(`${built.requirements.length} requirements written to spec/${VERSION_DIR}/requirements.json`);
  process.exit(built.errors.length ? 1 : 0);
}
