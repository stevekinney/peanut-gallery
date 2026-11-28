# Structural readiness checklist

Apply this checklist when preparing or grooming a Ready contract. A finding filed straight to Backlog from current-session evidence enters this check during grooming. Each issue in a batch receives the complete check and its own reviewer verdict before its Ready write.

Use the checklist below when a repository has no structural checker. Record `pass`, `fail`, or `not applicable` with the observed source and revision. Do not turn an unresolved owner choice into a ticket.

- Exactly one work-type label and exactly one risk label are present.
- Brief, Current behavior, Acceptance criteria, Verification, and Delivery boundary exist and are non-empty.
- Acceptance criteria have unique identifiers, are numbered, binary, and include at least one criterion.
- Every criterion has an expected observation, method, evidence stage, and reviewer artifact.
- Evidence due after review names its trigger, collector, and recording destination.
- At least one verification entry is a runnable command.
- Every current-behavior claim names an existing path, symbol, anchor commit, and verified or assumed state.
- Every cited path exists on the target base unless explicitly marked new. A path marked new must be absent on that base.
- Every cited dependency is a native relation in the correct direction.
- The dependency graph has no cycle. Project issues belong to a milestone. Each exit issue owns a distinct deliverable and depends on the issues that supply its inputs.
- No `TBD`, `TODO`, `???`, or angle-bracket placeholder remains in the contract.
- Interface work maps every agreed design row to exactly one issue, cites one pinned design revision, and requires a recorded walkthrough.
- The delivery boundary covers the last required observation.

`junior-engineer` still checks whether a plausible wrong implementation would pass, whether the first real caller is named, and whether any consequential choice remains open. Inspect the actual command, tested files, fixture, assertions and exit status. Check that it covers every promised subject and that a negative case fails for the right reason. Grep counts can hide a failed command. Read worker-written tests against the agreed acceptance criteria and independently check at least the distinguishing case.

## Decomposition and bootstrap

Draft the fewest independently deliverable issues. One small setup case suggested roughly five or six issues. Use that observation as a prompt to consolidate work that shares one outcome. Create a milestone exit issue only for a distinct artifact, such as a spanning regression test. Otherwise take the milestone's evidence from its delivery issues.

For a first project that builds its own readiness checker, gate the checker draft by hand, build and verify it first, and use it with the reviewer for the remaining drafts. Refuse an empty input set and test that refusal. Drafts for work present on the target base must cite the existing behavior and describe the remaining change.
