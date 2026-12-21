# FCP manifest review: {system name} ({system.id})

- **Reviewed:** {manifest URL or file}, {ETag or commit} {and, for a change review: against {old version}}
- **Protocol version:** {fcp}
- **Capabilities:** {capabilities}
- **Date:** {YYYY-MM-DD}
- **Verdict:** {ready | ready after should-fixes | not ready (blockers)}

## Summary

{Two or three sentences: what the system does, the overall state, the most important fixes.}

| Severity | Count |
|---|---|
| Blocker | {n} |
| Should-fix | {n} |
| Nit | {n} |

## Automated checks

- Validator (`validate-manifest.mjs`): {N errors, N warnings | not run, because …}
- Served headers: {Content-Type, ETag, Cache-Control max-age, size | not checked: file review}
- Change classification (`diff-manifests.mjs`): {N breaking, N compatible, N to check | not a change review}

## Findings

### Blockers

1. **{Short title}**
   - Where: `{JSON Pointer, e.g. /actions/2/outcomes/1}`
   - Problem: {what is wrong, in one or two sentences}
   - Rule: {FCP-XXX-nnn | Mn | §x.y}
   - Fix: {the concrete change}

### Should-fix

1. **{Short title}**
   - Where: `{pointer}`
   - Problem: {…}
   - Rule: {…}
   - Fix: {…}

### Nits

1. **{Short title}** (`{pointer}`): {problem and fix in one line} ({rule or "no rule; suggestion"})

## Changes between versions

{For a change review only. One row per changed action or trigger.}

| Action / trigger | Old rev | New rev | Breaking changes | Verdict |
|---|---|---|---|---|
| {id} | {n} | {n} | {list or "none"} | {ok | blocker: …} |

## Not checked

- {e.g. M2: whether the operator controls the domain behind system.id}
- {e.g. whether effects match what the system really does; FCP-SEC-029}
- {e.g. 304 on If-None-Match (FCP-DISC-018); live call behaviour}

## Spec questions

{Anything where the spec itself seemed ambiguous, with the section; or "None".}
