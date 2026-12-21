#!/usr/bin/env node
// Validates one or more FCP manifests with the FCP repository's own validator
// (scripts/validate.mjs): the JSON Schemas plus every manifest check of
// section 3.7 that can be tested offline. For a manifest fetched from a URL it
// also checks the response headers of FCP-DISC-017 and the size limit of
// FCP-DISC-022.
//
// Usage:
//   node validate-manifest.mjs [--fcp-repo <path>] [--header "Name: value"] <manifest.json | https://...> [more ...]
//
// It needs a local clone of https://github.com/Flow-Connect-Protocal/flow-connect-protocol
// with `npm install` done. The clone is found from --fcp-repo, the FCP_REPO
// environment variable, or by walking up from this script and from the current
// directory. Nothing in the clone is changed: the validator runs in a temporary
// copy that holds your manifest beside the repository's examples.
//
// A manifest that lists actions as summaries (href) needs the detail documents:
// for a file, put them in an "actions" folder next to it, named <action id>.json;
// for a URL, they are fetched from each href.
//
// Exit code: 0 when every given manifest passes, 1 otherwise.
// Keep identical copies in skills/fcp-system-builder/scripts and
// skills/fcp-manifest-review/scripts.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_MANIFEST_BYTES = 1048576; // FCP-DISC-022

function usage(msg) {
  if (msg) console.error(`error: ${msg}\n`);
  console.error(
    "usage: node validate-manifest.mjs [--fcp-repo <path>] [--header \"Name: value\"] <manifest.json | https://...> [more ...]",
  );
  process.exit(2);
}

// ------------------------------------------------------------------ args --
const args = process.argv.slice(2);
let repoArg = process.env.FCP_REPO || null;
const headers = {};
const inputs = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--fcp-repo") repoArg = args[++i];
  else if (a === "--header") {
    const h = args[++i] || "";
    const at = h.indexOf(":");
    if (at < 1) usage(`bad --header ${h}`);
    headers[h.slice(0, at).trim()] = h.slice(at + 1).trim();
  } else if (a === "-h" || a === "--help") usage();
  else inputs.push(a);
}
if (!inputs.length) usage("give at least one manifest file or https URL");

// ------------------------------------------------------- find the FCP repo --
function isRepo(dir) {
  return (
    dir &&
    existsSync(join(dir, "scripts", "validate.mjs")) &&
    existsSync(join(dir, "scripts", "lib.mjs")) &&
    existsSync(join(dir, "schema")) &&
    existsSync(join(dir, "examples", "manifests"))
  );
}
function walkUp(start) {
  let dir = resolve(start);
  for (;;) {
    if (isRepo(dir)) return dir;
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}
const repo = repoArg ? resolve(repoArg) : walkUp(dirname(fileURLToPath(import.meta.url))) || walkUp(process.cwd());
if (!isRepo(repo)) {
  usage(
    "no FCP repository found. Clone it and install its dependencies, then pass --fcp-repo:\n" +
      "  git clone https://github.com/Flow-Connect-Protocal/flow-connect-protocol\n" +
      "  cd flow-connect-protocol && npm install",
  );
}
if (!existsSync(join(repo, "node_modules", "ajv"))) usage(`dependencies missing: run npm install in ${repo}`);

// --------------------------------------------------- temporary workspace --
const work = mkdtempSync(join(tmpdir(), "fcp-validate-"));
const links = [];
const linkDir = (target, path) => {
  symlinkSync(target, path, process.platform === "win32" ? "junction" : "dir");
  links.push(path);
};
function cleanup() {
  for (const l of links.reverse()) {
    try {
      if (lstatSync(l).isSymbolicLink()) unlinkSync(l);
    } catch {
      // already gone
    }
  }
  rmSync(work, { recursive: true, force: true });
}

const pre = []; // problems found before the validator runs, per candidate
let exitCode = 0;
try {
  mkdirSync(join(work, "scripts"));
  for (const f of readdirSync(join(repo, "scripts"))) {
    if (f.endsWith(".mjs")) copyFileSync(join(repo, "scripts", f), join(work, "scripts", f));
  }
  copyFileSync(join(repo, "package.json"), join(work, "package.json"));
  for (const d of ["schema", "spec", "node_modules"]) linkDir(join(repo, d), join(work, d));
  mkdirSync(join(work, "examples", "manifests"), { recursive: true });
  linkDir(join(repo, "examples", "messages"), join(work, "examples", "messages"));
  for (const d of readdirSync(join(repo, "examples", "manifests"))) {
    linkDir(join(repo, "examples", "manifests", d), join(work, "examples", "manifests", d));
  }

  const candidates = [];
  for (const [i, input] of inputs.entries()) {
    const name = `_candidate-${i + 1}`;
    const dir = join(work, "examples", "manifests", name);
    mkdirSync(join(dir, "actions"), { recursive: true });
    const problems = [];
    let text;
    if (/^https:\/\//.test(input)) {
      text = await fetchManifest(input, problems);
      if (text !== null) await fetchDetails(text, dir, problems);
    } else if (/^http:\/\//.test(input)) {
      problems.push("FCP-SEC-001: manifests are served over HTTPS only; plaintext HTTP is not allowed");
    } else {
      const file = resolve(input);
      if (!existsSync(file)) problems.push(`file not found: ${file}`);
      else {
        text = readFileSync(file, "utf8");
        const actionsDir = join(dirname(file), "actions");
        if (existsSync(actionsDir)) {
          for (const f of readdirSync(actionsDir)) {
            if (f.endsWith(".json")) copyFileSync(join(actionsDir, f), join(dir, "actions", f));
          }
        }
      }
    }
    if (typeof text === "string") {
      const bytes = Buffer.byteLength(text, "utf8");
      if (bytes > MAX_MANIFEST_BYTES) problems.push(`FCP-DISC-022: manifest is ${bytes} bytes; the limit is 1 MiB (1,048,576 bytes)`);
      try {
        JSON.parse(text);
        writeFileSync(join(dir, "manifest.json"), text);
      } catch (err) {
        problems.push(`FCP-DISC-001: not valid JSON: ${err.message}`);
      }
    }
    if (!existsSync(join(dir, "manifest.json"))) rmSync(dir, { recursive: true, force: true });
    candidates.push({ input, name, problems });
  }

  const run = spawnSync(process.execPath, [join(work, "scripts", "validate.mjs")], { cwd: work, encoding: "utf8" });
  const lines = `${run.stdout || ""}${run.stderr || ""}`.split("\n");
  const other = [];
  for (const line of lines) {
    if (!/^(error|warning) /.test(line)) continue;
    const c = candidates.find((x) => line.includes(`examples/manifests/${x.name}/`) || line.includes(`examples/manifests/${x.name}:`));
    if (c) (c.lines ||= []).push(line.replace(`examples/manifests/${c.name}/`, ""));
    else if (line.startsWith("error")) other.push(line);
  }

  for (const c of candidates) {
    const errs = [...c.problems.map((p) => `error    ${p}`), ...(c.lines || []).filter((l) => l.startsWith("error"))];
    const warns = (c.lines || []).filter((l) => l.startsWith("warning"));
    console.log(`\n${c.input}`);
    for (const l of [...warns, ...errs]) console.log(`  ${l}`);
    console.log(`  => ${errs.length} error(s), ${warns.length} warning(s)`);
    if (errs.length) exitCode = 1;
  }
  if (other.length) {
    console.log("\nThe validator also reported errors that are not about your manifest(s); the FCP clone may be modified or out of date:");
    for (const l of other) console.log(`  ${l}`);
    exitCode = 1;
  }
  if (run.status !== 0 && run.status !== 1) {
    console.log(`\nThe validator exited with status ${run.status}:\n${run.stderr}`);
    exitCode = 1;
  }
  console.log(
    "\nOffline checks only. Also confirm by hand: the operator controls the domain of system.id (M2),\n" +
      "effects are truthful (FCP-SEC-029), and the manifest is served with Content-Type, ETag and\n" +
      "Cache-Control max-age (FCP-DISC-017) and the right Vary header (FCP-DISC-029).",
  );
} finally {
  cleanup();
}
process.exit(exitCode);

// ---------------------------------------------------------------- fetching --
async function get(url) {
  return fetch(url, {
    headers: { Accept: "application/json", "FCP-Version": "2026-12-22", ...headers },
    redirect: "manual",
  });
}

async function fetchManifest(url, problems) {
  let res;
  try {
    res = await get(url);
  } catch (err) {
    problems.push(`could not fetch ${url}: ${err.message}`);
    return null;
  }
  if (res.status >= 300 && res.status < 400) {
    problems.push(`${url} answered ${res.status} (redirect); hosts do not follow redirects (FCP-SEC-003), so serve the manifest at a stable URL (FCP-DISC-014)`);
    return null;
  }
  if (res.status !== 200) {
    problems.push(`${url} answered HTTP ${res.status}, expected 200`);
    return null;
  }
  checkHeaders("manifest", res, problems);
  return res.text();
}

async function fetchDetails(text, dir, problems) {
  let m;
  try {
    m = JSON.parse(text);
  } catch {
    return;
  }
  for (const a of Array.isArray(m.actions) ? m.actions : []) {
    if (!a || typeof a.href !== "string") continue;
    if (!/^https:\/\//.test(a.href)) continue; // the schema check reports it
    try {
      const res = await get(a.href);
      if (res.status !== 200) {
        problems.push(`detail document ${a.href} answered HTTP ${res.status}, expected 200`);
        continue;
      }
      checkHeaders(`detail document ${a.href}`, res, problems, { maxAge: false });
      writeFileSync(join(dir, "actions", `${a.id}.json`), await res.text());
    } catch (err) {
      problems.push(`could not fetch detail document ${a.href}: ${err.message}`);
    }
  }
}

function checkHeaders(what, res, problems, { maxAge = true } = {}) {
  const ct = res.headers.get("content-type") || "";
  const etag = res.headers.get("etag");
  const cc = res.headers.get("cache-control") || "";
  if (!/^application\/json\b/i.test(ct)) problems.push(`${what}: Content-Type is "${ct}", expected application/json (FCP-DISC-017)`);
  if (!etag) problems.push(`${what}: no ETag header (${maxAge ? "FCP-DISC-017" : "FCP-DISC-023"})`);
  if (!cc) problems.push(`${what}: no Cache-Control header (${maxAge ? "FCP-DISC-017" : "FCP-DISC-023"})`);
  else if (maxAge && !/(^|[\s,])max-age=\d+/i.test(cc)) problems.push(`${what}: Cache-Control "${cc}" has no max-age (FCP-DISC-017)`);
  // Whether the manifest varies by credentials or language (FCP-DISC-029) cannot
  // be known from one fetch; print what was served so a person can judge.
  if (maxAge) {
    console.log(`note: ${what} served with Cache-Control "${cc}" and Vary "${res.headers.get("vary") || ""}"`);
  }
}
