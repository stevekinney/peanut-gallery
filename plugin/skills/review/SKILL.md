---
name: review
description: Use to check that a finished change does what its issue or brief says, no more and no less, before handing it off, opening a pull request or merging. Gathers the contract, the diff and the evidence, sends them to the stickler reviewer, adds Loupe's interface review when the change touches a screen, and verifies each finding before reporting it. Not a general bug hunt.
argument-hint: "[issue, pull request or diff range]"
---

# Review

This review asks one question: does the change meet its contract? It compares what was promised with what was built and what was shown. It is not a search for bugs in general; CI and code-review tools cover that.

## Trigger

Use on a stable candidate: the work is committed and its checks have run. Use it before handoff, before opening a pull request, or before a merge. The `delivery` skill runs the same review as one of its steps.

In Claude Code, `/peanut-gallery:review-change` runs this procedure as a workflow, with the reviewers in parallel and a separate verification of every finding. Use the workflow for a large change or when the person asks for it; follow the procedure below otherwise, and always in Codex.

## Inputs

- **The contract**: the issue, brief or acceptance criteria the change was built against, with any decisions and exclusions. If there is none, ask what the change was meant to do and write the criteria down first; a review with no contract has nothing to compare against.
- **The change**: the base and head revisions and the diff between them. By default the base is where the branch left the base branch, and the head is the current commit.
- **The evidence**: for each criterion, the command that was run, its exit code and what was observed, on the head revision.

## Procedure

### Assemble the packet

Write down the base and head commits in full. List the criteria with identifiers. Beside each, put its evidence, or note that there is none. Do not fill a gap by reasoning that the code looks right. Run a missing check yourself when it is cheap and safe; otherwise leave the gap for the reviewer to report.

### Run the contract review

Confirm the reviewer is available, using the [reviewer preflight](../setup/references/platform-and-hosts.md#reviewer-preflight). Give the `stickler` reviewer (`peanut-gallery:stickler` in Claude Code) the whole packet: contract, revisions, diff, the pull request description if there is one, and the evidence. It returns one verdict per criterion (met, not met, unverifiable, or due later), plus departures from constraints, claims the evidence does not support, and changes the contract does not explain.

### Add interface review when a screen changed

When the diff touches interface code, styles or copy, and the `loupe` plugin is installed, follow Loupe's `ui-verify` skill to capture the changed pages and send the record to its `ui-reviewer` agent. Where the contract cites design rows, use the [interface-evidence skill](../interface-evidence/SKILL.md) so each row gets a verdict.

Without Loupe, use the project's own browser checks if it has them. Otherwise report the interface as not visually verified. Do not judge a screen from its source.

### Verify each finding

Before reporting a finding, open the code it cites at the head revision and confirm it against the contract. Drop one that the contract or a recorded decision explains. Merge duplicates. Fix a citation that points at the wrong place. A finding that survives names the criterion, the input or state, the wrong result and the evidence.

### Report

Lead with the answer: can this change advance? Then give the table of criteria, the verified findings in order of severity, what was not verified and why, and any question for the owner. Do not fix anything during a review unless asked. If the person then asks for fixes, review the new head again; an earlier verdict belongs to the earlier commit.

## Output

```text
Criterion | verdict | evidence | note
```

Followed by the verified findings, the unverified items with reasons, and the base and head commits the review covered.

## Verification

Confirm every criterion has a verdict, every finding was checked against the head revision, and the reported commits match the current candidate. A review of an earlier commit does not cover a later one.

## Stop

Stop when there is no contract and the person cannot supply one, the base or head is ambiguous, the candidate is still changing, or the required reviewer is unavailable. Do not let another model stand in for the reviewer, and do not report a criterion as met without an observation on the head revision.
