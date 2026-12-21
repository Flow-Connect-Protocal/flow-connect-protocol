# FCP skills for AI coding assistants

Four Agent Skills (folders with a `SKILL.md`) that teach a coding assistant to build and review Flow Connect Protocol implementations in your own codebase, in any language. Each folder holds a `SKILL.md` plus references, templates and scripts it loads when needed. Every rule they state cites a requirement ID of the specification ([`spec/2026-12-22/`](../spec/2026-12-22/index.md)).

| Skill | Use it to |
|---|---|
| [`fcp-system-builder`](fcp-system-builder/SKILL.md) | Turn an existing API into an FCP system |
| [`fcp-host-builder`](fcp-host-builder/SKILL.md) | Add FCP to a flow builder or workflow engine |
| [`fcp-flow-designer`](fcp-flow-designer/SKILL.md) | Decide flow, hybrid or AI, and wire FCP steps in a flow |
| [`fcp-manifest-review`](fcp-manifest-review/SKILL.md) | Review a manifest, or a change between two versions |

Install by copying a folder into `~/.claude/skills/` or a project's `.claude/skills/` (other assistants that read `SKILL.md` folders: their own skills folder). The scripts need Node.js 20 or later; `validate-manifest.mjs` also needs a local clone of this repository with `npm install` done.

When the specification changes, update the skills in the same change: requirement IDs, the generated checklists (`references/*-checklist.md`) and the examples they quote.
