---
name: delivery
description: Use this skill to batch a Linear project or issue list, take the next Ready issue, run fresh workers per issue, or deliver a candidate through review and merge.
---

# Delivery

Delivery is a sequence of evidence gates, not a confidence report. The implementer owns the branch and candidate; the coordinator owns tracker writes and integration.

## Trigger

Use when a Ready issue becomes eligible, when a candidate is ready for handoff, when review finds a correction, or when a pull request is open. Reassess gate applicability after a contract, base, dependency, or candidate change. Repeat checks when relevant inputs change, equivalence is uncertain, or the gate requires the new head.

For projects and issue queues, follow the [project loop](references/project-loop.md). Use the signed-in host for bounded work.

## Inputs

Take the Ready issue, pinned base commit, blockers and states, worker charter, repo rules, required checks, applicable design ledger and revision-bound evidence.

Give a bounded issue with a clear executable acceptance check directly to one native implementer. The coordinator reruns the complete oracle after the worker handoff. Permit one bounded repair from concrete oracle findings, then regrade every case; escalate to the strong coordinator when the repair fails or discovering the relevant caller, lifecycle or environment boundary is itself the work. A partial green witness never clears the delivery boundary.

## Push identity

Before creating a remote claim, pushing a branch or opening a pull request, run `node <installed-delivery-skill-directory>/scripts/check-push-identity.ts owner/repository` from the checkout in the same credential context used for the write. Setup supplies the approved repository and the owner's own GitHub login. Require exit zero and use that exact HTTPS `origin` and environment for the write. Pin GitHub CLI writes to `github.com` and the same owner/repository. Hold on a missing policy, unverifiable credential, SSH remote or different actor. Commit authorship alone cannot establish who pushes.

## Procedure

Use file tools for reads and writes. For shell listings, use `command ls`.

Select only Ready issues whose native blockers are Done and whose claim is free. Order by owner priority, longest chain of unfinished dependents, earlier milestone, one-way-door risk and time spent Ready. Skip file overlaps with active workers. Use the project's atomic claim mechanism before editing. When using Git claims, atomically create `refs/claims/<issue>` at the base commit through the create-reference API. On GitHub, confirm an existing ref after HTTP 422 and leave its claim with the holder. The coordinator records the holder, revision and lease in the tracker. A worker returns its checkpoint to the coordinator. Recheck premises at claim: unchanged cited symbols retain evidence; changed symbols require path/symbol and test checks, and changed behavior claims require a focused reading. On failure release the claim, identify the breaking commit, and return the issue to Backlog.

Fetch the remote base and start each delivery candidate from the pinned revision. Check that the candidate contains any shared prerequisite absent from that base, or land the prerequisite first. Stage explicit paths only. Inspect the staged diff and keep repository-owned paths relative and sources cited by title. Preserve the contract; record reversible implementation choices in the checkpoint. Run local checks before discretionary CI and before opening the pull request. Capture required walkthroughs locally. The checkpoint records candidate revision, commands, exit codes, fixtures, observations, and unresolved questions—never rewrite approved expectations with actual results.

At handoff, compare candidate IDs, required counts, receipt presence, command exits and the due stage directly. Give mixed packets and raw logs to the existing reviewer in one read. For an isolated narrative observation that would otherwise require its own extra read, the coordinator may use the [typed judgment script](../planning/scripts/typed-judgments.ts) to ask one fixed question about the stated observation. In a project loop use the [host-restricted invocation](references/project-loop.md#model-policy), including for nested skills. For a standalone handoff follow the [planning skill’s advisory rules](../planning/SKILL.md). A signal can direct the next check. Only the actual artifact or named approver can satisfy the criterion.

For a refactor or another claim that public behavior is preserved, run the [behavior review](#behavior-review) before handing the evidence to the reviewer.

Preflight the [required delivery reviewers](../setup/SKILL.md#reviewer-preflight) before handing off or trying to merge. Check `stickler` and the visual reviewer where interface evidence is required. Handoff consists of a complete criterion-by-criterion evidence packet. Dispatch `peanut-gallery:stickler` in Claude Code or the project role `stickler` in Codex. The reviewer reads the contract, diff, pull request description, and evidence; it gives a verdict per criterion, names departures, challenges unsupported claims, and asks about unexplained behavior. Interface work also receives row-by-row captures and the visual reviewer cascade. A finding must name an input, wrong result, and evidence; route owner choices to the coordinator.

Before assigning a correction or escalating a finding, open the cited code at the reviewed head and compare the claim with the agreed contract and its evidence. Cite the decision when the behavior is intentional. Correct a misplaced citation and combine reports of the same defect into one correction. Give the implementer only verified locations and observations.

Before sending a correction or delivering a candidate, compare the checkpoint with the live pull request state and head, tracker issue and claim when applicable, and worker checkout status and HEAD. If the pull request merged, the issue closed, the claim changed, or the candidate moved, reconcile the new state before acting. Keep the same implementation owner and primary reviewer through the correction cycle.

After a UI correction, complete the [repair verification](../interface-evidence/SKILL.md#verify-a-repair) on the new candidate before declaring the finding fixed or resubmitting.

Read each review thread before replying with the fix commit or the reason. Resolve it only after replying, and re-read all pages after bots finish. Follow the [guarded merge procedure](references/guarded-merge.md). Verify any required published artifact, deployment or integrated environment. The coordinator closes each issue independently with its observed receipt and releases its claim at completion.

After every push to an open pull request, explicitly re-request each review bot that runs automatically only on opening. Use its documented trigger, include the new head SHA and verify the bot’s published completion on that revision before running the merge guard. Read required check status and review threads at the candidate head before merging. For an ambiguous proposed handoff, use the [optional next-action screen](../planning/SKILL.md#next-action-screen).

## Behavior review

Run a direct comparison first in the current host. Pin the base and candidate, public entry point, preservation contract, and relevant paths and commands. If there is a separate bounded search for evidence, give a read-only native worker those inputs and ask for a contract-valid counterexample or an exhaustive finite-domain comparison.

Replay a reported counterexample against both revisions, including changed exceptions. A reproducible contract-breaking difference blocks the handoff. Clear a finite-domain preservation claim only when the comparison covers every distinct valid input and records the expected count and matching public outcomes. Escalate an unbounded or ambiguous boundary to the coordinator and required reviewer with the observed results and assumptions. A model verdict or green sample alone leaves the claim unverified.

For identity, preservation and bounded lookup work, use the [worker charter controls](references/worker-charter.md#controls-for-delegated-changes).

## Output

Return a checkpoint, evidence packet, pull request, review verdicts and thread state, merge receipt, and delivery receipt. The packet must let another reader map every criterion to an exact observation on the candidate revision.

## Verification

At claim, refresh the issue, project and native relations from the tracker. Check the resulting contract against the current base with the repository checker or the [structural checklist](../planning/references/structural-checklist.md). At handoff, run focused regression tests, the affected formatter, linter and type checks, and the repository's required suite. Verify exit codes rather than grepping output. Verify CI and review state together, against the exact reviewed head and current base. Re-run invalidated checks after code, dependencies, configuration, or findings change. Record command, environment, revision, exit code, and artifact path.

Before rerunning a check, look for a saved result for the same revision, command, environment, and inputs. Recover a matching completed receipt or wait on the existing run handle. Report whether the evidence came from a fresh execution or a replay. Investigate a matching failure. Start a new run only when no matching run is active and the receipt is missing, interrupted, invalidated, or the gate requires fresh evidence.

For an ambiguous failure, replay the failing cases on the candidate and its exact main-branch base with the same command, fixtures, and environment. Dispatch heavy comparisons together in CI on pushed revisions. Record both revisions and case outcomes. A match establishes that the observed failure reproduces on the base. An inconclusive comparison leaves attribution open. Follow the required CI and merge policy in either case.

## Stop

Stop for a broken premise, failing check, missing evidence, unresolved owner question, unavailable required review, non-terminal CI, five unchanged observations, missing required checks, conflict, changed base, or delivery receipt not observed. Do not skip, suppress, retry blindly, weaken a test, or call merged work Done without the named boundary.

## Worker charter

You may edit only the assigned scope, run the named commands, and push the branch. Do not write the tracker, change acceptance, add compatibility layers, or broaden scope. If two attempts fail on one defect, reassess the causal model and return the boundary with evidence. If you cannot ask the owner, return the question to the coordinator and pause the claim.

Use the reusable [`worker-charter.md`](references/worker-charter.md) when handing work to another session.

## Replay case

Control: a candidate revision has a passing criterion test, matching evidence metadata, terminal CI, resolved threads, and a current-base merge check; delivery advances. Variant: the test passes only because a fixture has three records instead of 101; handoff holds the criterion as unverifiable. A moved pull request head holds dispatch of a queued correction until the checkpoint is reconciled. A matching completed receipt is recovered when the terminal output was lost. A changed base invalidates the prior review and requires a fresh read.

## Triggered skills

`setup`, `migrations`, `interface-evidence`, and `codex` apply when their input conditions are met. Keep the required delivery gates in place.
