---
name: retrospective
description: Use this skill when reviewing delivery signals and escaped failures to improve the earliest feasible quality gate.
---

# Retrospective

A retrospective turns observed failure into a tested prevention. It does not reward confidence or create decision tickets.

## Trigger

Use on a scheduled review of delivery outcomes, after an escaped defect or owner correction, or when repeated dismissed holds, rework, or late discoveries cluster.

## Inputs

Collect tracker, Git, and CI signals; checkpoints and evidence packets; owner corrections; escaped defects; dismissed local holds; correction-triggered runs; the relevant replay cases and controls; and the current skill, agent, check, charter, and ledger revisions.

## Procedure

Use the file tool for writes and directory reads. When a shell listing is necessary, use `command ls` to bypass interactive aliases. Keep unrelated reads out of write commands.

Reconstruct each case as it stood at the start, preserving the candidate revision and hiding the truth from the subject. Classify the earliest feasible catcher: planning/readiness/design contract, lint/geometry/test, `stickler`, visual reviewer, or owner review. Name the missed input, the smallest fixture or action that would have exposed it, and the owning gate.

Separate controls from failures. A readiness case is caught, partial, or missed; a review case is real, defensible, or wrong; an interface case is flagged, captured-but-missed, or not captured, with taste kept separate. Treat small samples as small. Check whether the proposed rule merely recognizes the same cases used to write it.

Propose one concrete prevention per confirmed pattern: deterministic check, fixture or regression test, ledger rule, prompt change, reference correction, or retirement of an ineffective check. Replay the proposed change against relevant cases and controls before presenting it. Preserve the preference cascade and decision source; update the lowest-cost layer that can enforce the rule.

## Output

Return a dated retrospective with scope and revisions, signal table, case findings, earliest-catcher assignments, proposed changes, replay method and result, controls/noise, unresolved owner questions, and an acceptance record. Use this case template:

```text
Case | kind/control | anchor | observed truth | earliest feasible catcher | fixture/action | current result | proposed prevention | replay result
```

## Verification

When the repaired behavior and historical failures can run locally, give the worker the replay command. Run it after editing the cases. Keep one meaningful control on which every version agrees and a fresh input that exposes each failed approach. Preserve the measurements and correct missing witnesses before handing off.

Use the [replay checker](scripts/check-replay.ts) for this comparison: `node scripts/check-replay.ts < measured.json` from the installed retrospective skill directory. Supply the failed version names in `regressions` and one row per case in `cases`. Each row has a distinct `id`, its independently established `expected` output, a boolean `fresh`, and an `actual` array measured on the repaired version followed by each failed version in order. Mark a case fresh only when its witness uses new input. Include only cases that exercise the contract. Exit 0 means the supplied matrix contains the control and every required witness. Exit 1 identifies missing witnesses or wrong repaired output. Exit 2 means the measurements are incomplete or malformed. When the failed versions or their outputs are unavailable, record that limit and keep the prevention unproven.

If the replay checker or historical environment is unavailable, follow the [capability fallbacks](../setup/references/platform-and-hosts.md#capability-fallbacks). Keep the proposed guard unverified until the failure and control can be replayed. Confirm every claim cites a stored observation and exact revision. Run the relevant replay and at least one control, report exit codes and sample size, and inspect a truth-label sample. Adopt a change only when it catches at least as much with no additional control noise; otherwise return it as unproven. Record unavailable telemetry as unavailable, never as zero.

## Replay case

Control: a retrospective has one escaped defect, one clean control, exact revisions, and a proposed regression fixture that catches the defect without flagging the control; it returns an adoptable prevention. Variant: the proposed rule was written from the same case and has no held-out control; it stops as unproven.

## Stop

Stop for missing revision identity, hidden truth leakage, absent controls, insufficient evidence, a proposed change with no executable check, or a replay that cannot distinguish the candidate from the baseline. Do not claim efficacy from a plan, a single case, or a green command that could not fail.
