---
name: interface-evidence
description: Use this skill when interface work needs browser behavior checks, responsive captures, state coverage, or a recorded walkthrough.
---

# Interface evidence

This is a proposed and untested triggered skill. It produces evidence for a design contract; a screenshot is not proof of behavior or accessibility.

## Trigger

Use when an interface issue has design rows, when a pull request changes a screen, or when a criterion requires a browser capture, snapshot, walkthrough, or responsive check.

## Inputs

Collect the pinned design revision and row mapping, project ledger, route or entry point, realistic fixtures including empty/error/offline states, supported widths (at least 320, 375, 768, 1280), browser/runtime versions, and the exact criterion each artifact must prove.

## Procedure

Build a state matrix: route, state, fixture, action, expected observable, viewport, and artifact. Exercise the first real caller and the smallest fixture that could fail. Check loading, empty, error, offline, populated, long values, disabled and destructive paths where the contract names them. Record behavior separately from visual observations.

Use an explicit browser measurement to settle a measurable row when its fixture and viewport match. For visual judgment, supply the full candidate and available approved reference. A typed answer about a crop can request closer inspection of that region. Always complete the full-screen review for grouping, hierarchy and collisions, even after a quiet crop or typed result.

Capture stable screenshots with neutral names, preserving viewport and revision metadata. Measure geometry in the browser for alignment, spacing, wrapping, touch targets, and overflow. Run interaction and accessibility checks for accessible names, focus, keyboard behavior, and action semantics; do not infer these from pixels. Walk through the user journey in order and map each design row to a timestamp or capture.

## Output

Return a state matrix, browser command and versions, captures/snapshots, measurements, interaction/accessibility results, walkthrough, and criterion-to-artifact map. Each artifact records candidate revision, viewport, fixture identity, command, exit code, and observed result.

For responsive label/value controls, run the [design skill’s browser measurement](../design/SKILL.md) at the target viewport and in a narrow embedded container. Retain the verifier exit and findings alongside both themes and a copy-action witness.

## Verification

Confirm every mapped row has evidence exactly once, every promised state is exercised, and phone captures have no horizontal scroll. Use the screenshot review cascade only for judgeable visual rules; route behavior or accessibility to deterministic checks. Review blind against the contract and ledger. A visual difference is a finding only when it names the rule, input/state, wrong result, and evidence.

## Replay case

Control: the same-state approved rendering has identical pixels and the manifest attests to matching route, state, viewport, and fixture; the rendering clears locally while interaction checks remain due. Variant: a changed phone header has no measurements; the cascade requests a focused crop or behavioral evidence instead of accepting it.

## Stop

Stop for an unpinned design, missing fixture, unstable route, unsupported browser, capture whose revision or viewport is unknown, inaccessible behavior without a proper check, or a row that cannot be observed by the chosen artifact. Do not rename an artifact to imply a result or mark a screenshot-only check as behavioral proof.
