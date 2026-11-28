# Structural readiness checklist

Use this checklist when a repository has no structural checker. Record `pass`, `fail`, or `not applicable` with the observed source and revision. Do not turn an unresolved owner choice into a ticket.

- Exactly one work-type label and exactly one risk label are present.
- Brief, Current behavior, Acceptance criteria, Verification, and Delivery boundary exist and are non-empty.
- Acceptance criteria have unique identifiers, are numbered, binary, and include at least one criterion.
- Every criterion has an expected observation, method, evidence stage, and reviewer artifact.
- Evidence due after review names its trigger, collector, and recording destination.
- At least one verification entry is a runnable command.
- Every current-behavior claim names an existing path, symbol, anchor commit, and verified or assumed state.
- Every cited path exists on the target base unless explicitly marked new.
- Every cited dependency is a native relation in the correct direction.
- The dependency graph has no cycle; project issues belong to a milestone; each milestone has exactly one exit issue blocked by its other issues.
- No `TBD`, `TODO`, `???`, or angle-bracket placeholder remains in the contract.
- Interface work maps every agreed design row to exactly one issue, cites one pinned design revision, and requires a recorded walkthrough.
- The delivery boundary covers the last required observation.

`junior-engineer` still reviews judgment: whether a plausible wrong implementation would pass, whether the first real caller is named, and whether any consequential choice remains open.
