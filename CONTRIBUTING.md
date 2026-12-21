# Contributing to FCP

Thank you for helping. FCP gets better from people who build flow builders and systems and tell us where it hurts. This guide covers how to raise an issue, how changes to the protocol are made (FCP Enhancement Proposals), and the sign-off we ask for on every commit.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security problems go to [SECURITY.md](SECURITY.md), never to a public issue.

## Ways to help

- **Ask or discuss** in [GitHub Discussions](https://github.com/Flow-Connect-Protocal/flow-connect-protocol/discussions). Start here if you are unsure.
- **Report a problem in the specification** with the "Spec issue" template: something unclear, contradictory or impossible to implement. Quote the requirement ID (for example `FCP-CALL-007`) or the schema file.
- **Report an implementation** with the "Implementation report" template, whether you built a host, a system, a gateway or a library. Reports are how the project learns what works.
- **Fix something small**: typos, examples, clearer wording. Open a pull request directly.
- **Propose a change to the protocol** through an FEP, described below.

## Working on the repository

```sh
npm install
npm run validate        # schemas, example manifests and messages, requirement lists
npm run requirements    # regenerate requirements.json and the lists in chapter 12
npm run sign-examples   # recompute signatures on signed example messages
```

Rules that `npm run validate` enforces, so you do not have to remember them:

- Every normative statement is a requirement line, `- **[FCP-XXX-nnn]** _(role · level)_ text`, with a new ID. BCP 14 keywords in capitals appear nowhere else. IDs are never reused or renumbered once published.
- The specification, the schemas and the examples use the same field names.
- Every example manifest and message validates.
- `requirements.json` and the generated lists in chapter 12 are up to date.

Example systems must be fictional, use `.example` domains, and must not use the name, brand or real identifiers of any real organisation.

## Versions and folders

FCP versions are dates, as in MCP. Each published version lives in its own folders and is never moved:

| Folder | Contents |
|---|---|
| `spec/2026-12-22/` | The specification of version 2026-12-22, status **Preview**, with its `requirements.json`. |
| `schema/2026-12-22/` | Its JSON Schemas, with `$id`s under `https://flowconnectprotocol.org/schema/2026-12-22/`. |

The next version is prepared in **`spec/draft/`** and **`schema/draft/`**. Those folders do not exist until they are needed: when the first change for the next version is accepted, the person merging it copies the latest dated folders to `draft/`, changes the schema `$id`s (and the examples' references to the shared definitions) to `https://flowconnectprotocol.org/schema/draft/…`, and sets `VERSION_DIR` in `scripts/lib.mjs` to `"draft"` so that `npm run validate` and `npm run requirements` work on the draft. Later changes go into `draft/` too.

When the core group publishes the next version ([GOVERNANCE.md](GOVERNANCE.md#decisions)), `draft/` is renamed to the new date, its `$id`s, every `FCP-Version` and `"fcp"` value in the examples and `PROTOCOL_VERSION` in `scripts/lib.mjs` change to that date, and `CHANGELOG.md` records what changed.

A published dated folder takes only editorial fixes: typos, broken links and wording that changes no requirement, schema or example behaviour. Everything else goes into `draft/`.

## FCP Enhancement Proposals (FEPs)

Any change that adds, removes or changes a requirement, a schema member, a problem type, a level or a profile goes through an FEP. Editorial changes do not.

### Stages

| Stage | What must be true to enter it |
|---|---|
| **Idea** | Discussed in GitHub Discussions. Optional but recommended. |
| **Draft** | An issue opened with the FEP template: motivation with real use cases, the proposal with example manifests or messages, and its compatibility (additive or breaking, and which level or profile). |
| **Sponsored** | A core maintainer agrees to sponsor it. The sponsor guides it through review and makes sure it is decided. |
| **Accepted** | A **working prototype** exists and is linked: at least one host or system implements the proposal, publicly. The core group votes, and the vote is recorded on the issue. The change is merged into `spec/draft/` and `schema/draft/` with new requirement IDs (see [Versions and folders](#versions-and-folders)). |
| **Final** | **Conformance tests are mapped to every `MUST` and `SHOULD` requirement the FEP adds or changes**, and at least two independent implementations pass them. The FEP is then included in the next final protocol version. |
| **Withdrawn** or **Rejected** | Recorded with the reason. A rejected FEP may return with substantial new evidence. |

### What reviewers look for

- Does it fit the [charter](CHARTER.md)? In particular: does it stay at the edge between a step and a system, and does it keep the core small?
- Could an existing standard do the job?
- Is it additive? If not, does it follow the breaking-change rules of chapter 11?
- Does it put the cost on hosts (few) rather than systems (many) where it can?
- Is it domain-neutral and builder-neutral?
- Can it be tested?

Extensions (chapter 11) do not need an FEP. Anyone can publish one under their own reverse-DNS namespace. An extension that reaches `stable` and has several implementations is a good FEP candidate for the core.

## Developer Certificate of Origin

We use the [Developer Certificate of Origin 1.1](https://developercertificate.org/) (DCO) instead of a contributor licence agreement. Every commit must carry a sign-off line certifying that you wrote the change or otherwise have the right to submit it under the project's licences:

```text
Signed-off-by: Your Name <you@example.org>
```

`git commit -s` adds it for you. Use your real name; anonymous contributions cannot be accepted.

## Licences of contributions

By contributing, you agree that your contribution is licensed under the licences in [README.md](README.md#licensing): Apache-2.0 for specification text, schemas, examples and code, and CC BY 4.0 for documentation prose outside `spec/`. Apache-2.0 includes a patent licence from each contributor for their contribution.
