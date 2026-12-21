# AGENTS.md

Instructions for AI coding agents working **on** this repository: the Flow Connect Protocol (FCP) specification, its JSON Schemas, examples and tooling. To build an FCP system or host in another codebase, use the skills in [`skills/`](skills/) instead.

## Layout

| Path | Contents |
|---|---|
| `spec/2026-12-22/` | The specification (index, chapters 01 to 14, appendices A and B) and the generated `requirements.json` |
| `schema/2026-12-22/` | JSON Schemas (2020-12), `$id`s under `https://flowconnectprotocol.org/schema/2026-12-22/` |
| `examples/manifests/` | Nine fictional example systems (`manifest.json`, some with `actions/<id>.json`) |
| `examples/messages/` | Example request and response exchanges, validated against schemas and manifests |
| `scripts/` | `validate.mjs`, `requirements.mjs`, `sign-examples.mjs`, `build-llms-full.mjs`, shared `lib.mjs` |
| `skills/` | Agent Skills for people building with FCP |
| `llms.txt`, `llms-full.txt` | Index for AI assistants; the whole spec in one file (generated) |
| `packages/` | Reserved for reference implementations |

## Commands

```sh
npm install
npm run validate        # schemas, manifests, messages, requirement IDs; must pass before you finish
npm run requirements    # regenerate requirements.json and the lists in 12-conformance.md after editing requirement lines
npm run sign-examples   # re-sign example messages after changing a signed body
npm run build:llms      # regenerate llms-full.txt after changing the spec text
npm run build:checklists # regenerate the skills' requirement checklists after npm run requirements
```

Node.js 20 or later. `npm run validate` must pass on every change.

## Rules

- **Spec and schemas agree.** A change to a message or manifest member changes the prose and the schema together. Where they disagree, the prose wins and the schema is the defect (spec index, "Precedence").
- **Every normative rule has a requirement ID.** A requirement is its own list line: `- **[FCP-XXX-nnn]** _(system|host|both · level)_ ... MUST ...`. Upper-case BCP 14 keywords appear only on requirement lines (the validator checks this). Run `npm run requirements` after adding or changing one; never edit `requirements.json` or the generated block of `12-conformance.md` by hand.
- **IDs never change.** Never renumber or reuse an ID. A withdrawn requirement keeps its ID, marked withdrawn. New requirements take the next free number in their prefix.
- **Published dated folders are frozen** except for editorial fixes (typos, broken links, wording that changes no requirement, schema or example behaviour). Any other change goes into `spec/draft/` and `schema/draft/`, created as described in [CONTRIBUTING.md](CONTRIBUTING.md#versions-and-folders), and normative changes go through an FCP Enhancement Proposal.
- **Examples must validate.** Every example manifest and message passes `npm run validate`. Example systems are fictional, use `.example` domains, and never use the name, brand or identifiers of a real organisation. Signed examples use the public example secret in `scripts/lib.mjs`.
- **Normative text is vendor-neutral and domain-neutral.** No product, company or customer names in the spec, schemas, examples or skills.
- **Plain, clear English.** Short sentences; define terms once; follow `.editorconfig` (2 spaces, LF, final newline).
- **Sign off every commit** under the Developer Certificate of Origin: `git commit -s` ([CONTRIBUTING.md](CONTRIBUTING.md#developer-certificate-of-origin)).
- **Security reports** never go in public issues: see [SECURITY.md](SECURITY.md).

## Before you finish

1. `npm run validate` passes.
2. Requirements regenerated if requirement lines changed; examples re-signed if signed bodies changed; `llms-full.txt` rebuilt if spec text changed.
3. The change is in the right folder (dated folder only for editorial fixes).
4. `CHANGELOG.md` updated for anything beyond editorial fixes.
