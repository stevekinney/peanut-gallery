# Draft checker format

`check-drafts.ts` checks drafts headed for `Ready` by default. Pass `--status backlog` when recording a draft in Backlog; that mode keeps header, identity, relation and duplicate checks but defers the complete contract gate until grooming moves the issue to Ready.

Issue identifiers use `TEAM-number` after tracker creation. During a batch write, use the explicit provisional form `TEAM-Pnumber` and keep a provisional-to-real map beside the write state. Rewrite every body and relation after the tracker returns real identifiers before the issue enters Ready.

Non-issue files may remain beside drafts when passed explicitly with `--helper <filename>`. Helper files are excluded without being parsed as issue drafts. The folder must still contain at least one issue draft.

In a `Files` bullet, a path created by an earlier issue may be written as `` `path` (created by TEAM-Pnumber) ``. The named issue must be present in the same batch and must declare that exact path with `(new)`; otherwise the Ready check fails. A path marked `(new)` must not already exist on the target base.

Use `--json` for the stable machine-readable result: `{ "issues": number, "project": boolean, "findings": [{ "rule": string, "file": string, "message": string }], "status": "ready" | "backlog" }`. Exit 0 means no findings; exit 1 means findings; exit 2 means usage error; exit 3 means missing folder or base reference.

Run the Ready check from the installed planning skill directory. This keeps a brief beside the issue without parsing it:

```sh
node scripts/check-drafts.ts planning --repository /path/to/repository --main-reference origin/main --helper brief.md --json
```

The following is a complete accepted issue draft when `abcdef1` exists in the selected repository and `src/example.ts` exists on that base:

```markdown
---
id: 6f1c2a52-1d5e-4c1e-9d8a-0a1b2c3d4e5f
identifier: RDY-P1
provisional: true
title: Verify an example
team: RDY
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

The provisional key must be replaced in the issue body, relation fields and persisted write map before the issue is sent to the tracker or moved to Ready.
