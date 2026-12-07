---
name: delivery
description: Take ready issues through claim, implementation, review and a guarded merge. Schedules a project or issue list, runs a fresh worker per issue, hands each candidate to the stickler reviewer, and merges only when checks, review threads and the base are all current. Pushes branches, opens pull requests and merges, so it runs only when a person invokes it.
argument-hint: "[plan | next | run] [project or issue identifiers]"
disable-model-invocation: true
---

# Delivery

Delivery is a sequence of evidence gates, not a confidence report. The implementer owns the branch and the candidate. The coordinator (the session running this skill) owns tracker writes, review and integration.

Script paths below are relative to this skill's directory (`${CLAUDE_SKILL_DIR}` in Claude Code). The scripts need Node.js 24 or newer, and the GitHub ones need a signed-in GitHub CLI (`gh`).

## Trigger

A person invokes this skill for one of three things:

- **plan**: return the schedule for a project or issue list without claiming anything.
- **next**: claim and deliver the next eligible issue.
- **run**: repeat selection and delivery until every issue in scope reaches its delivery boundary or has a named blocker.

For a project or a list of issues, follow the [project loop](references/project-loop.md). To review a change without delivering it, use the `review` skill.

## Inputs

Take the ready issue, the pinned base commit, its blockers and their states, the repository's rules and required checks, and for interface work the design rows and their evidence. Read `.peanut-gallery.json` at the project root if it exists: it sets the base branch, the merge method, the required checks and any required review bots.

## Procedure

### Claim

Select only issues in the ready state whose blockers are done and whose claim is free. Order by owner priority, the longest chain of unfinished dependents, earlier milestone, one-way-door risk, then time spent ready. Skip an issue whose files overlap an active worker's.

Claim before editing, using the project's own mechanism: assignment in the tracker, or an atomic Git reference such as `refs/claims/<issue>` created at the base commit. If the reference already exists, the claim belongs to its holder. The coordinator records the holder and the base revision in the tracker.

Then check that the plan still holds, as described next, before any editing starts.

### Check the plan against what changed

A plan was true of one commit: the `Anchor:` line in the issue's Current behavior section. Before building, follow [checking the plan against what changed](references/plan-revalidation.md): diff the anchor against the current base for every path the plan cites, sort each part of the plan as unaffected, still true or needing a revisit, and bring each part that needs revisiting to the owner as a question with a recommended answer, through the host's question tool (`AskUserQuestion` in Claude Code). Do not build a part with an open question. Afterwards the coordinator updates the issue and moves its anchor to the commit just checked.

### Build

Fetch the remote base and start the candidate from the pinned revision. Stage explicit paths only, and inspect the staged diff. Preserve the contract; record reversible implementation choices in the checkpoint. Run the repository's local checks before pushing.

The checkpoint records the candidate revision, each command with its exit code, the fixtures, the observations and any unresolved question. Never rewrite an approved expectation to match an actual result.

Give a bounded issue with a clear executable acceptance check to one implementer, using the [worker charter](references/worker-charter.md). When the worker hands back, the coordinator reruns every acceptance check itself. Allow one repair from concrete findings, then rerun every check. If the repair fails, or the real work is discovering which caller or environment matters, the coordinator takes the issue.

### Check who is pushing

Before pushing a branch, creating a remote claim or opening a pull request, run this from the checkout, in the same shell environment the push will use:

```sh
node scripts/check-push-identity.ts
```

It reads the `origin` remote, asks GitHub which account the push credential belongs to, and confirms that account matches the signed-in GitHub CLI account and can push to the repository. Exit 0 prints the account and repository. Exit 3 means the accounts differ or lack push access; exit 4 means something could not be read. On either, do not push: report the message. Add `--login <name>` to require one specific account. Commit authorship does not establish who pushes.

### Review

For a refactor, or any claim that behavior is preserved, run the [behavior review](#behavior-review) first.

Confirm the reviewer is available with the [reviewer preflight](../setup/references/platform-and-hosts.md#reviewer-preflight). Then hand the `stickler` reviewer (`peanut-gallery:stickler` in Claude Code) the complete packet: the contract, the base and head revisions, the diff, the pull request description and one evidence row per criterion. It returns a verdict per criterion and names departures and unsupported claims.

For interface work, also follow the [interface-evidence skill](../interface-evidence/SKILL.md) so every design row has a capture and a verdict.

Before assigning a finding, check its cited code at the reviewed head against the contract. A finding names an input, a wrong result and evidence. Combine duplicates, correct misplaced citations, and route owner choices to the owner. Keep the same implementer and the same reviewer through corrections. After an interface correction, complete the [repair check](../interface-evidence/SKILL.md#verify-a-repair) on the new candidate.

### Merge

Read each review thread, reply with the fix commit or the reason, then resolve it. After every push, re-request any review bot that only runs when a pull request opens, and wait for its result on the new head.

Follow the [guarded merge procedure](references/guarded-merge.md). After the merge, verify any publication or deployment the delivery boundary names. The coordinator then closes the issue with the observed receipt and releases the claim. A merged pull request alone does not close an issue whose boundary is a release or a deployment.

## Behavior review

Pin the base and candidate, the public entry point, what must be preserved, and the relevant commands. Compare the two revisions directly. If a separate search for a counterexample is warranted, give a read-only worker those inputs and ask for an input the contract allows whose result differs, or an exhaustive comparison of a finite domain.

Replay any reported counterexample against both revisions, including changed exceptions. A reproducible difference that breaks the contract blocks the handoff. A finite-domain claim clears only when the comparison covers every distinct valid input and records the count. A model's verdict or a passing sample leaves the claim unverified.

For identity, persistence and bounded-work claims, use the [controls for delegated changes](references/worker-charter.md#controls-for-delegated-changes).

## Output

Return the checkpoint, the evidence packet, the pull request, the review verdicts and thread state, the merge receipt and the delivery receipt. Another reader must be able to map every criterion to an exact observation on the candidate revision.

## Verification

At claim, refresh the issue, its project and its dependency links from the tracker. At handoff, run the focused regression tests, the formatter, linter and type checks for what changed, and the repository's required suite. Judge by exit code, not by searching output. Read CI and review state together, at the exact reviewed head and the current base.

Before rerunning anything, match saved evidence to its revision, command, environment and inputs; reuse it when they match and say that it was reused. Rerun what a change to code, dependencies, configuration or findings invalidated.

When a failure may not belong to the change, run the same cases with the same command on the candidate and on its exact base commit, and record both revisions and outcomes. A failure the base shares is not this change's blocker; one it does not share is.

## Stop

Stop for a plan with an unanswered question from the anchor check, a broken premise, a failing check, missing evidence, an unresolved owner question, an unavailable required reviewer, CI that has not finished, five unchanged status observations, a conflict, a changed base, or a delivery receipt that was not observed. After two failed fixes for the same defect, stop and reassess the cause. Never skip or weaken a test, raise a limit to pass, retry blindly, or call merged work done before its named boundary.
