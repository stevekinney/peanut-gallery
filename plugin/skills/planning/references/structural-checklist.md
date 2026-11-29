# Structural readiness checklist

Apply this checklist when preparing or grooming a Ready contract. A finding filed straight to Backlog from current-session evidence enters this check during grooming. Each issue in a batch receives the complete check and its own reviewer verdict before its Ready write.

Use the checklist below when a repository has no structural checker. Record `pass`, `fail`, or `not applicable` with the observed source and revision. Do not turn an unresolved owner choice into a ticket.

From the installed planning skill directory run `node scripts/check-drafts.ts <draft-folder> --repository <checkout> --main-reference <base-sha>`. Use the fetched target commit. Exit 0 means the structural rules passed, 1 reports findings by file, 2 indicates incorrect usage, and 3 indicates missing inputs. Record the base and result. CI and both hosts use the same library. Verify live tracker state, command behavior and owner choices separately.

Give each issue a Markdown file. Use `project.md` for the project record when applicable. Issue front matter uses plain scalar values, inline lists and one level of nested fields. Use a random UUIDv4 for `id`, a stable issue key for `identifier`, plus `title`, `team`, `labels` and `relations`. For new issues the key is local to the draft graph. Create by UUID, read back the actual tracker identifier and resolve relations to those returned objects. Declare the three relation lists explicitly (`blockedBy`, `blocks`, `related`). Project issues also name their `project` and `milestone`. Project front matter contains `id`, `name`, `team` and `milestones`. Use `external` to list referenced issues outside the draft set. Verify those issues through the connector.

In the body use level-two headings. Start Current behavior with `Anchor: <commit>` and list each premise as a bullet containing the path and symbol in separate code spans plus `(verified)` or `(assumed)`. Under Acceptance criteria use `- AC-1: …` and under Verification add a corresponding `### AC-1` heading with bullet fields `Observation`, `Method`, `Due` and `Artifact`. Put executable commands in backticks in a `Command` field. State `Boundary: merge`, `publication`, `deployment` or `observation` under Delivery boundary.

- Apply the owning team’s label contract. Readyset requires one Type and one Risk. Interborough requires one Work Type.
- Brief, Current behavior, Acceptance criteria, Verification, and Delivery boundary exist and are non-empty.
- Acceptance criteria have unique identifiers, are numbered, binary, and include at least one criterion.
- Every criterion has an expected observation, method, evidence stage, and reviewer artifact.
- Evidence due after review names its trigger, collector, and recording destination.
- At least one verification entry is a runnable command.
- Every current-behavior claim names an existing path, symbol, anchor commit, and verified or assumed state.
- Every cited path exists on the target base unless explicitly marked new or attributed to a named blocker that declares it new. A path marked new must be absent on that base.
- Every cited dependency is a native relation in the correct direction.
- The dependency graph has no cycle. Project issues belong to a milestone. Each exit issue owns a distinct deliverable and depends on the issues that supply its inputs.
- No `TBD`, `TODO`, `???`, or angle-bracket placeholder remains in the contract.
- The project Decisions settle cross-issue interfaces before individual Ready drafts are reviewed. Interface work maps every audited board row to exactly one issue, cites its merge commit on main, and requires a recorded walkthrough.
- The delivery boundary covers the last required observation.

`junior-engineer` still checks whether a plausible wrong implementation would pass, whether the first real caller is named, and whether any consequential choice remains open. Inspect the actual command, tested files, fixture, assertions and exit status. Check that it covers every promised subject and that a negative case fails for the right reason. Grep counts can hide a failed command. Read worker-written tests against the agreed acceptance criteria and independently check at least the distinguishing case.

Evidence-backed Backlog intake is a separate gate: it may record an issue without a `junior-engineer` pass. A draft entering `Ready` still requires the reviewer gate, with zero open questions, after this deterministic check passes. Do not treat Backlog intake as approval to dispatch work.

## Decomposition and bootstrap

Draft the fewest independently deliverable issues. One small setup case suggested roughly five or six issues. Use that observation as a prompt to consolidate work that shares one outcome. Create a milestone exit issue only for a distinct artifact, such as a spanning regression test. Otherwise take the milestone's evidence from its delivery issues.

For a first project that builds its own readiness checker, gate the checker draft by hand, build and verify it first, and use it with the reviewer for the remaining drafts. Refuse an empty input set and test that refusal. Drafts for work present on the target base must cite the existing behavior and describe the remaining change.
