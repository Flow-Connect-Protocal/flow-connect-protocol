# FCP Governance

FCP is an open standard. This document says who decides what, how, and how that changes over time. The people in each role are listed in [MAINTAINERS.md](MAINTAINERS.md), not here.

## Originating organisation

FCP was created by [Momo Telecommunications](https://momo.tz), which wrote the first draft and supplies the founding lead. Being the originator gives it no special rights: it is bound by the same rules as every other organisation, including the one-third cap on core seats below.

## Principles

- **Open.** Discussions, proposals, votes and decisions happen in public, in this repository and its Discussions, except security reports and code-of-conduct cases.
- **Individuals, not companies.** Seats belong to people. A person keeps their seat if they change employer, subject to the employer cap.
- **No single employer in control.** No employer may hold more than one third of the core maintainer seats, including the originating organisation.
- **Recorded.** Every decision that changes the specification, the charter or this document is recorded with its outcome and votes.
- **Charter first.** Proposals are judged against [CHARTER.md](CHARTER.md).

## Roles

| Role | Who | Can |
|---|---|---|
| **Contributor** | Anyone who opens an issue, a discussion, a pull request or an implementation report. | Propose anything. |
| **Implementer** | Anyone maintaining a public FCP host, system, gateway or library who has filed an implementation report. | Everything a contributor can; their reports carry weight in decisions. |
| **Working group member** | Contributors who join a working group. | Draft and review proposals in the group's area. |
| **Core maintainer** | People elected to the core group, listed in MAINTAINERS.md. | Merge changes, sponsor proposals, vote on decisions. |
| **Founding lead** | One core maintainer named in MAINTAINERS.md, for a limited term. | Run the project's day-to-day work and break ties during the founding period. |

### Core maintainers

- The core group has at least three and at most eleven seats.
- New core maintainers are nominated by a core maintainer and elected by a two-thirds majority of the core group. Nominees are expected to have a record of substantial contributions, reviews or implementations.
- **Employer cap:** no employer, together with its affiliates, may hold more than one third of the core seats. If a change of employment or a merger breaks the cap, the affected maintainers agree within 60 days which of them steps down to emeritus; if they do not, the most recently elected steps down.
- While the group has fewer than three members, the founding period applies (below) and the cap is applied as soon as the group reaches three.
- A core maintainer who is inactive for six months may be moved to emeritus by a majority vote. Emeritus maintainers may return by election.

### Founding lead

- The founding lead is named in MAINTAINERS.md.
- The term ends at whichever comes first: the publication of the first final protocol version (one no longer labelled "Preview"), or 24 months after the first public preview. It cannot be renewed.
- During the term, the founding lead may break tied votes and may act alone on urgent security fixes, recording the action afterwards.
- After the term, the core group elects a chair for one-year terms by simple majority. A chair may serve at most two consecutive terms.

### Working groups

The core group may charter working groups for areas such as security, conformance tests, profiles or a particular binding. Each group has a written scope, at least one core maintainer as sponsor, public meetings or threads, and recorded outcomes. Working groups propose; the core group decides.

## Decisions

| Decision | How it is made |
|---|---|
| Editorial changes (typos, clarity, examples) with no normative effect | One core maintainer approves the pull request. |
| Normative changes to the specification | Through an FCP Enhancement Proposal ([CONTRIBUTING.md](CONTRIBUTING.md)), accepted by a simple majority of the core group, with at least half the group voting, and merged into the `draft/` folders. |
| Publishing a new dated protocol version | Two-thirds majority of the core group, after a public review period of at least 14 days for a preview and at least 30 days for a final version. |
| Changes to the charter, this document or the trademark policy | Two-thirds majority of the core group, after a public review period of at least 14 days. |
| Electing or removing a core maintainer | Two-thirds majority of the core group. The person concerned does not vote. |
| Security fixes | The founding lead or any two core maintainers, in private, recorded publicly after disclosure. |

- Lazy consensus is the default for small matters: a proposal stands if no core maintainer objects within 7 days.
- Votes are cast in public on the relevant issue or pull request, except elections, which may be held by secret ballot.
- Every decision of the last three rows above is added to `decisions/` in this repository (or to the decision log the core group designates) with the date, the question, the result and the votes.
- Conflicts of interest are declared before voting.

## Neutral home

The project intends to move to a neutral foundation once it has implementations from several organisations. Until then, the repository and the trademark are held by the originating organisation in trust for the project, under this document and [TRADEMARK.md](TRADEMARK.md). Moving to a foundation is a charter-level decision.

## Changes to this document

This document changes only by the process for charter changes above.
