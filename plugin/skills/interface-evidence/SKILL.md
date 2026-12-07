---
name: interface-evidence
description: Use when an issue's acceptance criteria are design rows and each row needs proof on the candidate revision, or when an interface defect was repaired and the fix must be shown on every affected case. Maps captures and browser checks to design rows and checks repair receipts. To capture and judge a screen in general, use Loupe's ui-verify.
---

# Interface evidence

This skill connects browser evidence to a contract. It answers one question per design row: which observation, on which revision, shows this row is met?

It does not capture or judge screens itself. The `loupe` plugin does that: its `ui-verify` skill captures pages and states headless and runs browser measurements, and its `ui-reviewer` agent judges the captures in a fresh context. Use them when Loupe is installed. Without Loupe, use the project's own browser tests if they can capture the same page, state and width; otherwise report the row as unverified. Never mark a row met from reading the code.

## Trigger

Use when an interface issue cites design rows, when a pull request changes a screen that design rows cover, or after a repair to an interface defect.

## Inputs

Collect the pinned design revision and its row-to-issue mapping from the [design skill](../design/SKILL.md), the route or entry point, fixtures for every state the rows name, the supported widths, and the candidate's full commit hash.

## Procedure

### Build the state matrix

List every case the rows require: route, state, fixture, action, viewport, theme, and the rows it proves. Every row appears in at least one case. Use content a real account would have, including the longest value and the empty list.

### Collect the evidence

With Loupe, follow its `ui-verify` skill to capture each case and run the measurements for the areas the change touched, in a record bound to the candidate revision. Keep the record folder intact: its record file, its report and the original captures stay together.

Then hand Loupe's `ui-reviewer` agent the record folder and the design rows. It gives each row a status. Treat its statuses as input to the verdict below, not as the verdict.

Screenshots cannot show accessible names, keyboard behavior, focus order or what an action does. Give those rows an interaction or accessibility test instead, and record its command and exit code. Walk the user journey in order and note which capture shows each step.

For a state that must survive a restart or an upgrade, use the [controls for delegated changes](../delivery/references/worker-charter.md#controls-for-delegated-changes) to tell a rendering defect from lost data.

### Record a verdict for each row

Fill one [conformance record](../design/references/conformance-capture-template.md) per row and state, with the verdicts the `stickler` reviewer uses:

- **met**: the observation on the candidate revision shows the row;
- **not met**: the observation contradicts the row;
- **unverifiable**: no observation exists, or it belongs to another revision, state or width;
- **due later**: the row can only be observed after merge or deployment; name who will collect it and when.

A failed measurement or a gap in coverage stays visible in the handoff. A difference is a finding only when it names the row, the state, the wrong result and the evidence.

When a row's delivery boundary is a deployment, keep the reviewed candidate's commit and the deployed commit beside the evidence, and confirm the deployed one contains the reviewed change. If integration changed the interface, collect fresh evidence for the affected rows.

## Verify a repair

Before changing anything, write a repair plan that freezes the affected cases: the defect, the neighbouring states that share the changed layout or control, and the original failing viewport or container.

```json
{"before":"<original commit>","cases":[{"id":"settings-narrow","route":"/settings","state":"populated","fixture":"long names","viewport":"768x1024","theme":"light"}]}
```

Reproduce the failure on the smallest failing case first, on the real screen that shows it.

On the repaired commit, confirm the original failure is gone, then rerun the geometry, interaction and accessibility checks for every case in the plan, capture each full screen again, and have the reviewer look at the new captures fresh. Write a receipt with top-level `revision` and `cases`. Each case repeats the plan's identity fields and adds:

- `geometry`, `interaction` and `accessibility`, each with `command`, a numeric `exit`, `observation` and `artifact`;
- `capture`, the full-screen image;
- `review`, with `reviewer`, `observation`, `artifact`, the same `capture` path, and a `verdict` of `pass` or `block`.

Paths resolve from the receipt's folder. Then, from this skill's directory (`${CLAUDE_SKILL_DIR}` in Claude Code):

```sh
node scripts/check-repair.ts <repair-plan.json> <repair-receipt.json> <repaired-commit>
```

A nonzero exit holds the handoff. The script checks that the receipt is complete, matches the plan and the commit, and that every named file exists. It cannot tell whether an observation is true, so read the commands, artifacts and review yourself. A later change that affects the same cases needs fresh evidence on its own commit.

## Output

Return the state matrix, the evidence record's location, one conformance record per row, the interaction and accessibility results, the walkthrough, and for a repair the plan and receipt. Each piece names the candidate revision, viewport, fixture, command and exit code.

## Verification

Confirm every row in the mapping has a verdict, every promised state was exercised, and every artifact names the candidate's exact revision. A row with no capture is unverifiable, not met.

## Stop

Stop for an unpinned design, a missing fixture, a route that will not hold still, a capture whose revision or viewport is unknown, or a row no available artifact can observe. Do not rename an artifact to imply a result, and do not present a screenshot as proof of behavior.
