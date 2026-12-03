---
name: interface-evidence
description: Use this skill when interface work needs browser behavior checks, responsive captures, state coverage, or a recorded walkthrough.
---

# Interface evidence

Produce browser evidence for the design contract. Use captures for visual judgment and browser assertions for behavior and accessibility.

## Trigger

Use when an interface issue has design rows, when a pull request changes a screen, or when a criterion requires a browser capture, snapshot, walkthrough, or responsive check.

## Inputs

Collect the pinned design revision and row mapping, project ledger, route or entry point, realistic fixtures including empty/error/offline states, supported widths (at least 320, 375, 768, 1280), browser/runtime versions, and the exact criterion each artifact must prove.

## Procedure

Use the file tool for writes and directory reads. When a shell listing is necessary, use `command ls` to bypass interactive aliases. Keep unrelated reads out of write commands.

Build a state matrix: route, state, fixture, action, expected observable, viewport, and artifact. Exercise the first real caller and the smallest fixture that could fail. Check loading, empty, error, offline, populated, long values, disabled and destructive paths where the contract names them. Record behavior separately from visual observations.

For visible state that must survive restart or upgrade, assign the exact post-transition browser assertion to the worker who owns the view. Use the [delivery controls](../delivery/references/worker-charter.md#controls-for-delegated-changes) to distinguish a rendering defect from lost data.

Use an explicit browser measurement to settle a measurable row when its fixture and viewport match. For visual judgment, supply the full candidate and available approved reference. For a required visual review, [preflight the native reviewer](../setup/SKILL.md#reviewer-preflight) and complete the full-screen review for grouping, hierarchy and collisions. A typed answer about a crop can request closer inspection of that region. If the expected browser or checker is unavailable, follow the [capability fallbacks](../setup/references/platform-and-hosts.md#capability-fallbacks) and keep missing observations open.

Capture stable screenshots with neutral names, preserving viewport and revision metadata. Measure geometry in the browser for alignment, spacing, wrapping, touch targets, and overflow. Run interaction and accessibility checks for accessible names, focus, keyboard behavior, and action semantics; do not infer these from pixels. Walk through the user journey in order and map each design row to a timestamp or capture.

## Reuse a Loupe record

When Loupe is installed and the project can run its browser checks, use it to capture the agreed states and run applicable probes. Carry forward a matching record whenever one already exists. Run the installed Loupe `ui-verify check --record <folder> --revision <full-candidate-sha>` and keep `record.json`, `report.md`, and the original captures together. Map each observation to the exact route, state, fixture, viewport, theme, and design row it proves. A failed check or a coverage gap stays visible in the handoff. Browser captures and probe results may need separate interaction, accessibility, or walkthrough evidence.

If Peanut Gallery owns the handoff, give its required visual reviewer the same full-screen captures and measurements. Use that one independent review for overlapping observations. Keep Loupe's cold verdicts with its report and fill only the observations the contract still needs. Record the same artifact paths in a repair receipt when the checks and review refer to those files.

When Loupe is absent or cannot collect a required observation, use the available browser or project checks for that observation. Keep the independent review and required evidence in place.

## Verify a repair

Before changing the candidate, freeze the affected cases in a repair plan. Include the defect, adjacent states that share the changed layout or control, and the original failing viewport or container. Use `{"before":"<original SHA>","cases":[{"id":"unique case","route":"/route","state":"state","fixture":"fixture and container","viewport":"768x1024","theme":"light"}]}`. Record the original failure and the expected outcomes separately. Start with the smallest failing case on the real consuming screen. Check the route, fixture, assertion and observed behavior before replaying a failure across more widths, themes or shards.

On the repaired SHA, confirm the original failure is fixed first, then rerun geometry, interaction and accessibility checks for every case in the affected repair plan, including shared consumers. Carry evidence outside that plan only after comparing its real caller, shared code, styles, tokens, fixture and environment. Preserve any exact-head evidence requirement. Capture the full screen again and send those captures to the visual reviewer for a fresh pass. Prepare a receipt with top-level `revision` and `cases`. Repeat each planned case's identity fields. Add `geometry`, `interaction` and `accessibility` objects with `command`, numeric `exit`, `observation` and `artifact`. Add `capture` for the full-screen image and `review` with `reviewer`, `observation`, `artifact`, the same `capture` path and `verdict` of `pass` or `block`. Paths resolve from the receipt's directory.

Run `node <interface-evidence-skill-directory>/scripts/check-repair.ts <repair-plan.json> <repair-receipt.json> <repaired-sha>`. Hold handoff on a nonzero exit. The checker verifies the record and file presence. Inspect the commands, artifacts and review for actual observations. Keep the plan and failing evidence when iterating. A later change that affects the same cases needs fresh evidence on its revision.

## Output

Return a state matrix, browser command and versions, captures/snapshots, measurements, interaction/accessibility results, walkthrough, and criterion-to-artifact map. Each artifact records candidate revision, viewport, fixture identity, command, exit code, and observed result.

When a design row requires proof of delivery, retain the reviewed candidate SHA and the verified merged or deployed revision alongside its evidence. Read back the actual delivery revision and confirm that it contains the reviewed changes. If integration changes the reviewed interface, collect fresh evidence on the affected rows before marking them delivered.

For responsive label/value controls, run the [design skill’s browser measurement](../design/SKILL.md) at the target viewport and in a narrow embedded container. Retain the verifier exit and findings alongside both themes and a copy-action witness.

## Verification

Confirm every mapped row has evidence exactly once, every promised state is exercised, and phone captures have no horizontal scroll. Use the screenshot review cascade only for judgeable visual rules; route behavior or accessibility to deterministic checks. Review blind against the contract and ledger. A visual difference is a finding only when it names the rule, input/state, wrong result, and evidence.

## Replay case

Control: the same-state approved rendering has identical pixels and the manifest attests to matching route, state, viewport, and fixture; the rendering clears locally while interaction checks remain due. Variant: a changed phone header has no measurements; the cascade requests a focused crop or behavioral evidence instead of accepting it.

## Stop

Stop for an unpinned design, missing fixture, unstable route, unsupported browser, capture whose revision or viewport is unknown, inaccessible behavior without a proper check, or a row that cannot be observed by the chosen artifact. Do not rename an artifact to imply a result or mark a screenshot-only check as behavioral proof.
