# Structural readiness checklist

Use the [bundled draft checker](checker-format.md) or an equivalent repository checker and review the observations below. Record `pass`, `fail`, or `not applicable` with the observed source and revision. Do not turn an unresolved owner choice into a ticket.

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
