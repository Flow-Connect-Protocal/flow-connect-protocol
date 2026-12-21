// Shared helpers for the FCP repository scripts.
import { createHmac, createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const PROTOCOL_VERSION = "2026-12-22";
export const PROTOCOL_STATUS = "preview";
// Folder under spec/ and schema/ that the scripts work on: the dated folder of
// the current version, or "draft" while the next version is being prepared
// (see CONTRIBUTING.md, "Versions and folders").
export const VERSION_DIR = PROTOCOL_VERSION;
export const SPEC_DIR = join(ROOT, "spec", VERSION_DIR);
export const SCHEMA_DIR = join(ROOT, "schema", VERSION_DIR);
export const SCHEMA_BASE = `https://flowconnectprotocol.org/schema/${VERSION_DIR}/`;
export const PROBLEM_BASE = "https://flowconnectprotocol.org/problems/";

// Signing secret used by every signed example in examples/messages.
// It is public test data: never use it for anything real.
export const EXAMPLE_SIGNING_SECRET =
  "whsec_" + createHash("sha256").update("flow-connect-protocol example signing secret").digest("base64");

export function loadJson(file) {
  const text = readFileSync(file, "utf8");
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`${file}: invalid JSON: ${err.message}`);
  }
}

export function listFiles(dir, predicate = () => true) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full, predicate));
    else if (predicate(full)) out.push(full);
  }
  return out;
}

// Standard Webhooks v1: base64 HMAC-SHA256 over "id.timestamp.body".
// In the examples, body is the compact JSON serialisation of the parsed body.
export function webhookSignature(secret, id, timestamp, rawBody) {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const mac = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest("base64");
  return `v1,${mac}`;
}

// JSON Pointer (RFC 6901) evaluation over an instance.
export function getPointer(doc, pointer) {
  if (pointer === "") return { found: true, value: doc };
  let cur = doc;
  for (const raw of pointer.slice(1).split("/")) {
    const token = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (cur !== null && typeof cur === "object" && Object.prototype.hasOwnProperty.call(cur, token)) {
      cur = cur[token];
    } else {
      return { found: false };
    }
  }
  return { found: true, value: cur };
}

export function headerValue(headers = {}, name) {
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : headers[key];
}
