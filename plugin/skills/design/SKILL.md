---
name: design
description: Use to turn an agreed interface design (a board, mock or prototype) into numbered design rows, audit the rows against the design, and assign every row to exactly one issue, so the design becomes acceptance criteria that can be checked. Not for writing interface code or judging how a screen looks; Loupe's ui-rules and ui-verify cover those.
---

# Design

An agreed design is a requirement, and a departure from it is a defect. This skill turns a design into a contract: one **design row** per obligation, each carried by exactly one issue and each with a check.

This skill does not hold interface rules. For what makes an interface correct (spacing, hierarchy, states, forms, responsive behavior), use Loupe's `ui-rules` skill when the `loupe` plugin is installed, and the project's own `ui.rules.md` for its house preferences. Without Loupe, use the project's design system and conventions.

## Trigger

Use when work will implement an agreed design, when a design changes after issues cite it, or when a design must be split across issues. Use it before the `planning` skill drafts interface issues.

## Inputs

Collect the agreed boards or prototype, the user outcome, the screens and states, the project's components and tokens, its accessibility and content requirements, and the widths or devices it supports.

## Procedure

### Freeze the design

Commit the owner-agreed boards, or a stable export of them, to the repository. A design that lives only in a design tool can change underneath the issues that cite it.

### Write the rows

Write one row per obligation. Quote the board's displayed copy exactly and name where it sits. For a region with no copy, name its position and what it shows. Describe behavior a person can observe. Include a row for every promised state: loading, empty, error, offline, long content, disabled and destructive paths, not only the populated screen.

```text
ID | screen and state | user job | behavior | visual or responsive rule | component or token | source revision | check
```

Start each row from the job, not the visual treatment. Search the project's existing components before specifying a new one. When two sources disagree, the order is: the owner's explicit decision for this screen, the project's recorded preferences, the shared design system, then a general default. Record which source won. When two reachable choices would change what a user sees, ask the owner.

### Audit the rows

Have a reader who did not write the rows compare every region of every board with them: a fresh read-only subagent given only the boards and the rows. The audit reports:

- board regions no row covers;
- rows that combine separate obligations;
- rows that move, reword or reinterpret the board's copy.

Correct the rows and run the audit again until it reports none. A spot-check is not an audit.

### Pin the revision

Merge the frozen boards and audited rows, read the merge commit back from the base branch, and cite that exact revision in every issue. After a squash merge, use the commit that actually landed, not the branch's last commit. A change after pinning creates a new revision and invalidates the evidence for the rows it touches.

### Map rows to issues

Carry every row into exactly one issue as its own acceptance criterion, or defer it explicitly with a reason. Record the row-to-issue mapping. A "design source" link in an issue is not a substitute for criteria. Each interface issue also requires a recorded walkthrough of the user journey in its acceptance criteria.

## Output

Return the pinned design revision, the rows, the audit result, the state matrix, the row-to-issue mapping and each row's check.

## Verification

Confirm every row maps to exactly one issue or one recorded deferral, every issue cites the same pinned revision, and every state has a check that can be observed. Evidence for the rows is collected later by the [interface-evidence skill](../interface-evidence/SKILL.md), using the [conformance record](references/conformance-capture-template.md).

### Label and value wrapping

One measurement is bundled because wrapped label-and-value rows are easy to miss in a screenshot: a label split across lines, or prose squeezed to one word per line in a narrow column. From this skill's directory (`${CLAUDE_SKILL_DIR}` in Claude Code), with Node.js 24 and a Chromium or Chrome installed:

```sh
node scripts/verify-layout.ts <url> --viewport 768x1024 --theme light --row '.setting' --label '.label' --prose '.description'
```

Substitute the page's own selectors, and repeat with `--theme dark`. Without selectors it looks for `[data-layout-field]`, `[data-layout-label]` and `[data-layout-prose]`. It finds a browser in Playwright's cache or on the system; set `PEANUT_GALLERY_CHROMIUM` to a browser executable to choose one. On a local fixture, `--copy-button '#copy' --copy-value '#endpoint'` clicks a copy control and compares the clipboard with the visible value. Exit 0 clears only the wrapping it measured, exit 1 is a measured break, and exit 2 means it could not run and the row stays unverified.

## Stop

Stop for an unresolved owner choice, a missing state, conflicting recorded preferences, a row with no check, an unpinned revision, or an audit that still reports a gap. Do not invent a component, and do not report a matter of taste as a defect.
