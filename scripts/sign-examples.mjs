#!/usr/bin/env node
// Re-computes the Standard Webhooks signature on every signed example in
// examples/messages, using the public example secret from scripts/lib.mjs.
// The signed bytes are the compact JSON serialisation of the request body.
//
// Usage: npm run sign-examples
import { readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { EXAMPLE_SIGNING_SECRET, ROOT, headerValue, listFiles, loadJson, webhookSignature } from "./lib.mjs";

let changed = 0;
for (const file of listFiles(join(ROOT, "examples", "messages"), (f) => f.endsWith(".json"))) {
  const ex = loadJson(file);
  const req = ex.request;
  if (!req || req.from !== "system" || !req.headers) continue;
  const id = headerValue(req.headers, "webhook-id");
  const ts = headerValue(req.headers, "webhook-timestamp");
  if (!id || !ts) continue;
  const sig = webhookSignature(EXAMPLE_SIGNING_SECRET, id, ts, JSON.stringify(req.body));
  if (req.headers["webhook-signature"] !== sig) {
    req.headers["webhook-signature"] = sig;
    const before = readFileSync(file, "utf8");
    const after = JSON.stringify(ex, null, 2) + "\n";
    if (before !== after) {
      writeFileSync(file, after);
      changed++;
      console.log(`signed ${relative(ROOT, file)}`);
    }
  }
}
console.log(`${changed} file(s) updated. Example secret: ${EXAMPLE_SIGNING_SECRET}`);
