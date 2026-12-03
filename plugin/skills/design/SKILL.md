---
name: design
description: Use this skill when specifying an interface, choosing patterns, or carrying an agreed design into implementation and review.
---

# Design

Design is a contract for what users see and do. An agreed row is a requirement, and a departure is a defect. Project brand choices belong in the project preference ledger; house patterns are defaults.

## Trigger

Use for new interface work, redesign, component selection, responsive behavior, or an interface review before implementation.

## Inputs

Collect the user outcome, relevant screens and states, constraints, existing components and tokens, project ledger and its revision, accessibility and content requirements, and the target widths or devices. Read the bundled house defaults and the product's own examples before proposing a new design row. For general UI defect guidance, use the applicable Loupe rule cards if available.

## Procedure

Use the file tool for writes and directory reads. When a shell listing is necessary, use `command ls` to bypass interactive aliases. Keep unrelated reads out of write commands.

Before drafting interface issues, commit the owner-agreed boards and derived rows to the repository. For each row quote the board’s displayed copy verbatim, name its location, and describe its observable behavior. For a region without copy, identify its position and observable content. Have the required visual reviewer compare every board region with the rows and report omissions, rows combining separate obligations, and descriptions that move or change the copy. Correct discrepancies and rerun the audit before an issue cites a row. Merge the frozen boards and audited rows, read back the merge commit on main, and pin the issue references to that revision. After a squash, obtain the actual merged SHA.

Start with the job, not a visual treatment: identify the primary action, hierarchy, states (loading, empty, error, offline), scale, and the smallest fixture that could expose a plausible wrong implementation. Search existing components before making a bespoke one. Record each decision as a design row with an identifier, screen/state, behavior, visual rule, responsive rule, component or token, and check.

Use the preference cascade: explicit owner decision for this screen, project ledger, shared design language, then the UI pattern default. Record the winning source and revision. Never silently override a preference; ask the owner when two reachable choices change the user-visible contract.

Check edges and alignment, spacing scale, sizing and wrapping, hierarchy and action prominence, navigation affordances, list/detail behavior, loading/empty/error/offline states, identifiers and copy, and 320/375/768/1280 behavior. Keep content inline when it fits, use one primary per region, keep touch targets at least 44px under coarse pointers, and make long values reachable without horizontal phone scroll. The design must include a row for every promised state, not only the happy path.

Carry every row into exactly one implementation issue. Pin the design revision, add the row-to-issue mapping, and require a recorded walkthrough in the issue's acceptance criteria. Changes after pinning create a new revision and invalidate affected evidence.

## Output

Return a pinned design contract, preference-ledger entries or explicit references, component/token choices, state matrix, responsive notes, row-to-issue mapping, and verification plan. Use this compact row template:

```text
ID | screen/state | user job | behavior | visual/responsive rule | component/token | source revision | check
```

## Verification

Confirm every design row maps once, every issue cites the same pinned revision, and every state has an observable check. Use browser measurements and captures for geometry, interaction tests for behavior, and an ordered walkthrough for the user journey. Review screenshots blind against the rules and ledger; route inaccessible-from-image questions to a behavioral or accessibility check. A screenshot alone cannot prove accessible names, action semantics, other states, or sample-data correctness.

For label/value layouts, measure the rendered rows at the narrow viewport and inside a narrow container on a wide screen. Run `node scripts/verify-layout.ts URL --viewport 768x1024 --theme light --row '.setting' --label '.label' --prose '.description'` from this installed skill's directory with Node.js 24 and Chromium. Substitute selectors from the page, repeat in dark, and record the command, candidate revision, output and exit. The defaults select `[data-layout-field]`, `[data-layout-label]` and `[data-layout-prose]` in a fixture. Select ordinary language and exclude technical values. Use `PEANUT_GALLERY_CHROMIUM` to select a browser executable. Compare the rendered page with the supplied capture. On an authorized loopback fixture, add `--copy-button '#copy' --copy-value '#endpoint'` to click the control and verify the browser clipboard against the visible value. Exit 1 blocks on a measured break, including on main. Exit 2 leaves the row unverified. Exit 0 clears only the selected text-wrap checks.

[Preflight the visual reviewer](../setup/SKILL.md#reviewer-preflight) when the contract requires one. If the bundled browser verifier is unavailable, use the [capability fallback](../setup/references/platform-and-hosts.md#capability-fallbacks) and preserve the same required observations. After the geometry check, give unresolved visual questions to the required native visual reviewer at its configured effort. Supply the exact candidate, approved design rows, labeled captures and measurements. Ask the reviewer to localize any defect against that evidence. Keep measured failures blocking and move unresolved interaction or accessibility claims to their executable checks.

Use the [visual review pairs](fixtures/visual-review-pairs.html) when a finding turns on grouping, action emphasis, the visibility of a decline path, or badge overlap. Compare the relevant pair, then judge the application's full capture against its own design contract.

### Workshop counterexample replay

In a Claude Code or Codex session, open this installed skill and run `python3 -B scripts/workshop-replay.py good` from its directory with Chromium available. Repeat with `bad`. Set `PEANUT_GALLERY_CHROMIUM` to the browser executable if needed. Each run serves the bundled synthetic fixtures on loopback. The good control exits 0 with a pass, the seeded examples exit 1 with blocking findings, and a browser or fixture failure exits 2. Compare the JSON observations by rule and viewport.

Review the [craft fixture](fixtures/workshop-design-craft.html) and its `?bad` variant visually at 390 CSS pixels. Compare booking state and outcome, the order of decision and background copy, missing dates, time zones and count grammar, the roster's group boundaries, and placement of destructive actions. The replay measures the bundled examples. Review the real candidate separately against its approved design rows.

## Stop

Stop for an unresolved owner choice, missing state, conflicting ledger entries, a row with no check, an unpinned revision, or a visual difference that the supplied evidence cannot explain. Do not invent a component or mark taste as a defect.

Read the house defaults in [`references/design-rules.md`](references/design-rules.md) for rule IDs and status. If Loupe is available, use its applicable rule IDs and evidence when they help review the agreed rows. Use [interface evidence](../interface-evidence/SKILL.md#reuse-a-loupe-record) for that handoff. Use [`references/conformance-capture-template.md`](references/conformance-capture-template.md) when preparing evidence. The seed provides defaults that a project ledger may override with an explicit revision.

## Replay case

Control: a screen uses one primary action, shared content edges, a designed empty state, and the ledger's component; every row maps to one issue and a browser check. Variant: a phone list is wrapped in a second bordered frame and the empty state is centered; the rule seed flags both rows, while an approved ledger exception clears only the explicitly overridden row.

## Triggered skills

`interface-evidence` and `codex` are proposed and untested triggers from this skill. Invoke interface evidence when rows need browser captures or walkthroughs; invoke the second-opinion skill for a clearly scoped question that remains after required review. Their results remain advisory until the contract's deterministic checks and required reviewers pass.
