// Regenerates the two skills checklists from the version's requirements.json.
// Usage: npm run build:checklists [-- --check]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, VERSION_DIR } from "./lib.mjs";
const repo = ROOT;
const check = process.argv.includes("--check");
const V = VERSION_DIR;
const req = JSON.parse(readFileSync(join(repo, "spec", V, "requirements.json"), "utf8")).requirements;
const PREFIXES = ["DISC", "CALL", "OUT", "ERR", "RES", "TRG", "OPT", "SEC", "REL", "VER", "CONF", "PROF", "MCP"];
const LEVELS = ["core", "async", "triggers", "options", "conversational", "realtime", "test_mode", "mcp_binding", "worker_pull", "http_signatures"];
const chapters = [...new Set(req.map((r) => r.chapter))].sort();
const title = {};
for (const c of chapters) {
  const h1 = readFileSync(join(repo, "spec", V, c + ".md"), "utf8").split("\n")[0];
  const m = /^# (\d+)\. (.+)$/.exec(h1);
  title[c] = `${m[2]} (chapter ${m[1]})`;
}
const abs = (t) => t.replace(/\]\(([0-9a-z-]+\.md)(#[^)]*)?\)/g, (_, f, a) => `](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/blob/main/spec/${V}/${f}${a || ""})`);
const HEAD = {
  host: [
    `# Host requirement checklist (FCP ${V})`,
    "",
    `Generated from [\`requirements.json\`](https://raw.githubusercontent.com/Flow-Connect-Protocal/flow-connect-protocol/main/spec/${V}/requirements.json): every \`MUST\` that binds a host (role \`host\` or \`both\`), level by level, in the specification's own words. \`core\` is what every host needs; add the sections for each level or profile you claim (FCP-CONF-002, FCP-CONF-004). A gateway that serves FCP actions as MCP tools is a host too, so \`core\` plus \`mcp_binding\` apply to it. \`SHOULD\` and \`MAY\` requirements are in the chapters.`,
  ],
  system: [
    `# System requirement checklist (FCP ${V})`,
    "",
    `Generated from [\`requirements.json\`](https://raw.githubusercontent.com/Flow-Connect-Protocal/flow-connect-protocol/main/spec/${V}/requirements.json): every \`MUST\` that binds a system (role \`system\` or \`both\`), level by level, in the specification's own words. \`core\` is what every system needs; add the sections for each level or profile you list in \`capabilities\` (FCP-CONF-002). \`SHOULD\` and \`MAY\` requirements are in the chapters.`,
  ],
};
function gen(role) {
  const other = role === "host" ? "system" : "host";
  const mine = req.filter((r) => r.keyword === "MUST" && r.applies_to !== other);
  const out = [...HEAD[role], ""];
  out.push(`Regenerate from a clone of the repository (change \`core\` and \`${role}\` as needed):`, "", "```sh");
  out.push(`node -e 'const r=require("./spec/${V}/requirements.json").requirements;for(const x of r)if(x.level==="core"&&x.keyword==="MUST"&&x.applies_to!=="${other}")console.log(x.id,x.text)'`);
  out.push("```", "");
  const core = mine.filter((r) => r.level === "core");
  const groups = PREFIXES.map((p) => {
    const nums = core.filter((r) => r.id.split("-")[1] === p).map((r) => r.id.split("-")[2]).sort();
    return nums.length ? `FCP-${p}-${nums.join(", ")}` : null;
  }).filter(Boolean);
  out.push(`Core IDs at a glance: ${groups.join(" · ")}.`, "");
  for (const level of LEVELS) {
    const rs = mine.filter((r) => r.level === level);
    if (!rs.length) continue;
    out.push(`## Level \`${level}\`: ${role} MUST (${rs.length})`, "", "");
    for (const c of chapters) {
      const cs = rs.filter((r) => r.chapter === c);
      if (!cs.length) continue;
      out.push(`### ${title[c]}`, "");
      for (const r of cs) out.push(`- [ ] **${r.id}** ${abs(r.text)}`);
      out.push("");
    }
  }
  return out.join("\n") + "\n";
}
const files = { host: "skills/fcp-host-builder/references/host-checklist.md", system: "skills/fcp-system-builder/references/system-checklist.md" };
let bad = 0;
for (const [role, f] of Object.entries(files)) {
  const text = gen(role);
  const p = join(repo, f);
  if (check) {
    const cur = readFileSync(p, "utf8");
    if (cur !== text) { bad++; console.log(`DIFFERS: ${f}`); writeFileSync(`/private/tmp/claude-501/s/208126655507/scratchpad/${role}.gen.md`, text); }
    else console.log(`identical: ${f}`);
  } else { writeFileSync(p, text); console.log(`wrote ${f}`); }
}
process.exit(bad ? 1 : 0);
