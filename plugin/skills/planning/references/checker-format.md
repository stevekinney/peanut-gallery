# Draft checker format

`check-drafts.ts` checks drafts headed for the ready state by default. Pass `--status backlog` when recording a draft in the backlog; that mode keeps header, identity, relation and duplicate checks but defers the complete contract gate until grooming.

The `team` header is the tracker's team or project key, in capitals; it is also the prefix of every identifier. For a tracker with no such key, choose a short prefix and keep it. A label is any text. A label written `Group/value` belongs to that group, and the project's `.peanut-gallery.json` may require one label from a group or restrict its values under `tracker.labelGroups`. With no configuration, no label is required.

Issue identifiers use `TEAM-number`. Before the tracker has assigned one, use the explicit provisional form `TEAM-Pnumber` and keep a provisional-to-real map beside the write state. Rewrite every body and relation after the tracker returns real identifiers, before the issue is marked ready.

Non-issue files may remain beside drafts when passed explicitly with `--helper <filename>`. Helper files are excluded without being parsed as issue drafts. The folder must still contain at least one issue draft.

In a `Files` bullet, a path created by an earlier issue may be written as `` `path` (created by TEAM-Pnumber) ``. The named issue must be present in the same batch and must declare that exact path with `(new)`; otherwise the check fails. A path marked `(new)` must not already exist on the target base.

Use `--json` for the stable machine-readable result: `{ "issues": number, "project": boolean, "findings": [{ "rule": string, "file": string, "message": string }], "status": "ready" | "backlog" }`. Exit 0 means no findings; exit 1 means findings; exit 2 means usage error; exit 3 means a missing folder, a missing base reference or an invalid `.peanut-gallery.json`.

Paths are checked against the project's base branch: `baseBranch` from the configuration, otherwise the remote's default branch. Pass `--base-reference <ref>` to choose another.

Run the check from the planning skill's directory. This keeps a brief beside the issue without parsing it:

```sh
node scripts/check-drafts.ts /path/to/repository/planning --repository /path/to/repository --helper brief.md --json
```

The following is a complete accepted issue draft when `abcdef1` exists in the selected repository and `src/example.ts` exists on that base:

```markdown
---
id: 6f1c2a52-1d5e-4c1e-9d8a-0a1b2c3d4e5f
identifier: DEMO-P1
provisional: true
title: Verify an example
team: DEMO
labels: [Type/feature, Risk/routine]
relations:
  blockedBy: []
  blocks: []
  related: []
---
## Brief
Verify the result of the example.
## Current behavior
Anchor: abcdef1
- `src/example.ts` exports `example` (verified).
## Acceptance criteria
- AC-1: The example test observes exit zero.
## Files
- `src/example.ts`
## Verification
### AC-1
- Observation: exit zero
- Method: run the example test
- Command: `node --test`
- Due: local
- Artifact: test output
## Delivery boundary
Boundary: merge
```

`Anchor:` is the commit of the base branch the plan was researched against. Use the full hash in real drafts; the checker requires the commit to exist in the repository. Delivery diffs from it when the issue is claimed.

The provisional key must be replaced in the issue body, relation fields and persisted write map before the issue is marked ready.
