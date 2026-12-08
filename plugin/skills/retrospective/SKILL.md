---
name: retrospective
description: Use after an escaped defect, an owner correction or repeated rework, or on a periodic look back at delivery, to find the earliest check that could have caught each failure and to prove a proposed prevention against the real cases before adopting it.
---

# Retrospective

A retrospective turns an observed failure into a tested prevention. Its output is a check that would have caught the failure, shown to catch it, and shown not to flag work that was fine.

## Trigger

Use after a defect reached a user or the owner, after the owner corrected delivered work, when the same kind of rework keeps recurring, or on a scheduled review.

## Inputs

Collect the tracker, Git and CI history for the period; checkpoints and evidence packets; owner corrections; escaped defects; holds that were raised and dismissed; and the current revisions of the checks, prompts and instructions involved.

## Procedure

Reconstruct each case as it stood at the start, at its original revision, without the knowledge of how it turned out. Name the earliest step that could feasibly have caught it: the contract, a lint rule or test, the `stickler` review, interface review, or the owner. Name the input that was missed and the smallest fixture or action that would have exposed it.

Keep controls alongside failures: cases where the process worked. Classify plainly: a readiness case was caught, partly caught or missed; a review finding was real, defensible or wrong; an interface defect was flagged, captured but missed, or never captured. Keep taste separate from defects. A small sample is a small sample; say how many cases there were.

Propose one prevention per confirmed pattern, at the cheapest layer that can enforce it: a type or lint rule, a test or fixture, a project rule, a prompt change, a corrected reference, or the removal of a check that catches nothing. Check that the proposal does more than recognize the cases it was written from.

Record a decision the retrospective reaches in the work it settles. Ask the owner about a choice that is theirs; do not file a ticket whose job is to decide.

## Output

Return a dated retrospective: its scope and revisions, the cases, the earliest catcher for each, the proposed changes, how each was replayed and the result, the controls, and open questions for the owner.

```text
Case | failure or control | revision | what actually happened | earliest feasible catcher | fixture or action | current result | proposed prevention | replay result
```

## Verification

Replay each proposed prevention against the real failures and at least one control before presenting it. When the repaired and failed versions can run locally, measure them and check the measurements with the bundled script, from this skill's directory (`${CLAUDE_SKILL_DIR}` in Claude Code):

```sh
node scripts/check-replay.ts < measured.json
```

```json
{"regressions":["first-attempt"],"cases":[{"id":"control","expected":"ok","fresh":false,"actual":["ok","ok"]},{"id":"new-input","expected":"ok","fresh":true,"actual":["ok","wrong"]}]}
```

`regressions` names each failed version. Each case has a distinct `id`, its independently established `expected` output, a `fresh` flag, and `actual`: the output measured on the repaired version, then on each failed version in order. Mark a case fresh only when its input is new, not one the fix was written against.

| Exit | Meaning |
| --- | --- |
| 0 | there is a control every version passes, and a fresh case that exposes each failed version |
| 1 | a failed version has no fresh case exposing it, or the repaired version's output is wrong |
| 2 | the measurements are incomplete or malformed |

Adopt a change only when it catches at least as much as before and flags no additional control. When the failed versions cannot be run, say so and return the prevention as unproven. Report telemetry that is unavailable as unavailable, never as zero.

## Stop

Stop for a case with no known revision, an outcome that leaked into the reconstruction, no controls, a proposed change with no executable check, or a replay that cannot tell the fix from the failure. Do not claim a prevention works from a plan, from a single case, or from a command that could not have failed.
