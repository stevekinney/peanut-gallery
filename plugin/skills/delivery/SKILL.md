---
name: delivery
description: Use this skill when claiming Ready work, building a candidate, handing it off, or driving a pull request through evidence-backed review and merge.
---

# Delivery

Delivery is a sequence of evidence gates, not a confidence report. The implementer owns the branch and candidate; the coordinator owns tracker writes and integration.

## Trigger

Use when a Ready issue becomes eligible, when a candidate is ready for handoff, when review finds a correction, or when a pull request is open. Recheck all gates after a contract, base, dependency, or candidate change.

## Inputs

Take the Ready issue, current base commit, native blockers and their states, worker charter, repository instructions, required commands, design revision and ledger where relevant, and any prior evidence with revision identity. Never treat a branch name as the base identity.

## Procedure

Select only Ready issues whose native blockers are Done and whose claim is free. Order by owner priority, longest chain of unfinished dependents, earlier milestone, one-way-door risk and time spent Ready. Skip file overlaps with active workers. Use the project's atomic claim mechanism before editing. When using Git claims, atomically create `refs/claims/<issue>` at the base commit through the create-reference API. On GitHub, confirm an existing ref after HTTP 422 and leave its claim with the holder. The coordinator records the holder, revision and lease in the tracker. A worker returns its checkpoint to the coordinator. Recheck premises at claim: unchanged cited symbols retain evidence; changed symbols require path/symbol and test checks, and changed behavior claims require a focused reading. On failure release the claim, identify the breaking commit, and return the issue to Backlog.

Fetch the remote base before creating an isolated branch or worktree. Stage explicit paths only. Inspect the staged diff and keep repository-owned paths relative and sources cited by title. Preserve the contract; record reversible implementation choices in the checkpoint. Run local checks before discretionary CI and before opening the pull request. Capture required walkthroughs locally. The checkpoint records candidate revision, commands, exit codes, fixtures, observations, and unresolved questions—never rewrite approved expectations with actual results.

At handoff, compare candidate IDs, required counts, receipt presence, command exits and the due stage directly. Give mixed packets and raw logs to the existing reviewer in one read. For an isolated narrative observation that would otherwise require its own extra read, the coordinator may use the [typed judgment script](../planning/scripts/typed-judgments.ts) to ask one fixed question about the stated observation. Follow the [planning skill’s provider and advisory rules](../planning/SKILL.md). A signal can direct the next check. Only the actual artifact or named approver can satisfy the criterion.

Handoff consists of a complete criterion-by-criterion evidence packet. Dispatch `peanut-gallery:stickler` in Claude Code or the project role `stickler` in Codex. The reviewer reads the contract, diff, pull request description, and evidence; it gives a verdict per criterion, names departures, challenges unsupported claims, and asks about unexplained behavior. Interface work also receives row-by-row captures and the visual reviewer cascade. A finding must name an input, wrong result, and evidence; route owner choices to the coordinator.

Read each review thread before replying with the fix commit or the reason. Resolve it only after replying, and re-read all pages after bots finish. Follow the [guarded merge procedure](references/guarded-merge.md). Verify any required published artifact, deployment or integrated environment. The coordinator closes each issue independently with its observed receipt and releases its claim at completion.

## Output

Return a checkpoint, evidence packet, pull request, review verdicts and thread state, merge receipt, and delivery receipt. The packet must let another reader map every criterion to an exact observation on the candidate revision.

## Verification

At claim, run the repository checker or apply the [structural checklist](../planning/references/structural-checklist.md). At handoff, run focused regression tests, the affected formatter, linter and type checks, and the repository's required suite. Verify exit codes rather than grepping output. Verify CI and review state together, against the exact reviewed head and current base. Re-run invalidated checks after code, dependencies, configuration, or findings change. Record command, environment, revision, exit code, and artifact path.

## Stop

Stop for a broken premise, failing check, missing evidence, unresolved owner question, unavailable required review, non-terminal CI, five unchanged observations, missing required checks, conflict, changed base, or delivery receipt not observed. Do not skip, suppress, retry blindly, weaken a test, or call merged work Done without the named boundary.

## Worker charter

You may edit only the assigned scope, run the named commands, and push the branch. Do not write the tracker, change acceptance, add compatibility layers, or broaden scope. If two attempts fail on one defect, reassess the causal model and return the boundary with evidence. If you cannot ask the owner, return the question to the coordinator and pause the claim.

Use the reusable [`worker-charter.md`](references/worker-charter.md) when handing work to another session.

## Replay case

Control: a candidate revision has a passing criterion test, matching evidence metadata, terminal CI, resolved threads, and a current-base merge check; delivery advances. Variant: the test passes only because a fixture has three records instead of 101; handoff holds the criterion as unverifiable. A changed base invalidates the prior review and requires a fresh read.

## Triggered skills

`setup`, `migrations`, `interface-evidence`, and `codex` are proposed and untested triggers. Use them only when their input conditions are met; their output supplements, never replaces, the delivery gates.
