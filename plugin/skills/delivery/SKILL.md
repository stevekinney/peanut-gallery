---
name: delivery
description: Use this skill to batch a Linear project or issue list, take the next Ready issue, run fresh workers per issue, or deliver a candidate through review and merge.
---

# Delivery

Delivery is a sequence of evidence gates, not a confidence report. The implementer owns the branch and candidate; the coordinator owns tracker writes and integration.

## Trigger

Use when a Ready issue becomes eligible, when a candidate is ready for handoff, when review finds a correction, or when a pull request is open. Recheck all gates after a contract, base, dependency, or candidate change.

For a project, a list of issues, or a request to take the next Ready task, follow the [project loop](references/project-loop.md). It covers Linear reads, batch selection, fresh worker contexts, CI reuse and recovery. Use the current host’s native models unless the owner explicitly opts this run into OpenRouter.

## Inputs

Take the Ready issue, current base commit, native blockers and their states, worker charter, repository instructions, required commands, design revision and ledger where relevant, and any prior evidence with revision identity. Never treat a branch name as the base identity.

For implementation, start a cheap native worker only when the contract and an independent executable oracle are explicit. The coordinator reruns the complete oracle after the worker handoff. Permit one bounded repair from concrete oracle findings, then regrade every case; escalate to the strong coordinator when the repair fails or discovering the relevant caller, lifecycle or environment boundary is itself the work. A partial green witness never clears the delivery boundary.

## Push identity

Before creating a remote claim, pushing a branch or opening a pull request, run `node <installed-delivery-skill-directory>/scripts/check-push-identity.ts owner/repository` from the checkout in the same credential context used for the write. Setup supplies the approved repository and the owner's own GitHub login. Require exit zero and use that exact HTTPS `origin` and environment for the write. Pin GitHub CLI writes to `github.com` and the same owner/repository. Hold on a missing policy, unverifiable credential, SSH remote or different actor. Commit authorship alone cannot establish who pushes.

## Procedure

Use the file tool for writes and directory reads. When a shell listing is necessary, use `command ls` to bypass interactive aliases. Keep unrelated reads out of write commands.

Select only Ready issues whose native blockers are Done and whose claim is free. Order by owner priority, longest chain of unfinished dependents, earlier milestone, one-way-door risk and time spent Ready. Skip file overlaps with active workers. Use the project's atomic claim mechanism before editing. When using Git claims, atomically create `refs/claims/<issue>` at the base commit through the create-reference API. On GitHub, confirm an existing ref after HTTP 422 and leave its claim with the holder. The coordinator records the holder, revision and lease in the tracker. A worker returns its checkpoint to the coordinator. Recheck premises at claim: unchanged cited symbols retain evidence; changed symbols require path/symbol and test checks, and changed behavior claims require a focused reading. On failure release the claim, identify the breaking commit, and return the issue to Backlog.

Fetch the remote base before creating an isolated branch or worktree. Stage explicit paths only. Inspect the staged diff and keep repository-owned paths relative and sources cited by title. Preserve the contract; record reversible implementation choices in the checkpoint. Run local checks before discretionary CI and before opening the pull request. Capture required walkthroughs locally. The checkpoint records candidate revision, commands, exit codes, fixtures, observations, and unresolved questions—never rewrite approved expectations with actual results.

At handoff, compare candidate IDs, required counts, receipt presence, command exits and the due stage directly. Give mixed packets and raw logs to the existing reviewer in one read. For an isolated narrative observation that would otherwise require its own extra read, the coordinator may use the [typed judgment script](../planning/scripts/typed-judgments.ts) to ask one fixed question about the stated observation. In a project loop use the [host-restricted invocation](references/project-loop.md#model-policy), including for nested skills. For a standalone handoff follow the [planning skill’s provider and advisory rules](../planning/SKILL.md). A signal can direct the next check. Only the actual artifact or named approver can satisfy the criterion.

For a refactor or another claim that public behavior is preserved, run the [behavior review](#behavior-review) before handing the evidence to the reviewer.

Handoff consists of a complete criterion-by-criterion evidence packet. Dispatch `peanut-gallery:stickler` in Claude Code or the project role `stickler` in Codex. The reviewer reads the contract, diff, pull request description, and evidence; it gives a verdict per criterion, names departures, challenges unsupported claims, and asks about unexplained behavior. Interface work also receives row-by-row captures and the visual reviewer cascade. A finding must name an input, wrong result, and evidence; route owner choices to the coordinator.

After a UI correction, complete the [repair verification](../interface-evidence/SKILL.md#verify-a-repair) on the new candidate before declaring the finding fixed or resubmitting.

Read each review thread before replying with the fix commit or the reason. Resolve it only after replying, and re-read all pages after bots finish. Follow the [guarded merge procedure](references/guarded-merge.md). Verify any required published artifact, deployment or integrated environment. The coordinator closes each issue independently with its observed receipt and releases its claim at completion.

After every push to an open pull request, explicitly re-request each review bot that runs automatically only on opening. Use its documented trigger, include the new head SHA and verify the bot’s published completion on that revision before running the merge guard. Read required check status and review threads at the candidate head before merging. For an ambiguous proposed handoff, use the [optional next-action screen](../planning/SKILL.md#next-action-screen).

## Behavior review

In a native-only project loop, perform the check in the current host as described below. For an authorized external review, from the candidate checkout pipe the minimum authorized review packet to `node <delivery-skill-directory>/scripts/review-behavior.ts first --allow-openrouter`. Include the exact base and head commits, the public entry point, the preservation contract, relevant paths and available comparison commands. Use OpenRouter only for a checkout authorized for the external worker to read. Without the opt-in flag the helper returns control to the current host even when a key is present. This route uses the Codex CLI for read-only shell access from either host.

GLM proposes a distinguishing input or checks the entire finite domain. On `verify-evidence`, independently replay the evidence at the named revisions. Block on a contract-valid input with a reproducible, contract-breaking difference, including a changed exception. Clear the preservation claim when the contract defines a finite domain and the comparison covers every distinct valid input, with the expected count and matching public outcomes. Record both outcomes or the enumeration receipt. A passing sample, model verdict, or count without coverage leaves the claim open.

Only when replay rejects a `verify-evidence` receipt from GLM, save that receipt and run `node <delivery-skill-directory>/scripts/review-behavior.ts inconclusive <first-receipt.json> --allow-openrouter` with the original packet on stdin. The helper automatically tries Sonnet when GLM cannot run, returns incomplete evidence, or reports an unbounded domain without a counterexample. Use the explicit second stage when independent replay rejects a seemingly decisive GLM result. On `finish-in-current-host`, the provider sequence is complete. Replay Sonnet’s evidence using the same checks. Bring any argument for unbounded equivalence to the required reviewer with its assumptions. Never repeat the Sonnet stage for a Sonnet result.

On `review-in-current-host` (missing key, unavailable CLI, or failed providers), continue directly in the current signed-in Claude Code or Codex session. Trace the caller, run the differential check or finite enumeration locally, and retain the same receipts. If evidence remains insufficient, mark the criterion Unverifiable and hold handoff. The required stickler review still runs for a completed packet.

For identity, preservation and bounded lookup work, use the [worker charter controls](references/worker-charter.md#controls-for-delegated-changes).

## Output

Return a checkpoint, evidence packet, pull request, review verdicts and thread state, merge receipt, and delivery receipt. The packet must let another reader map every criterion to an exact observation on the candidate revision.

## Verification

At claim, refresh the issue, project and native relations from the tracker. Check the resulting contract against the current base with the repository checker or the [structural checklist](../planning/references/structural-checklist.md). At handoff, run focused regression tests, the affected formatter, linter and type checks, and the repository's required suite. Verify exit codes rather than grepping output. Verify CI and review state together, against the exact reviewed head and current base. Re-run invalidated checks after code, dependencies, configuration, or findings change. Record command, environment, revision, exit code, and artifact path.

## Stop

Stop for a broken premise, failing check, missing evidence, unresolved owner question, unavailable required review, non-terminal CI, five unchanged observations, missing required checks, conflict, changed base, or delivery receipt not observed. Do not skip, suppress, retry blindly, weaken a test, or call merged work Done without the named boundary.

## Worker charter

You may edit only the assigned scope, run the named commands, and push the branch. Do not write the tracker, change acceptance, add compatibility layers, or broaden scope. If two attempts fail on one defect, reassess the causal model and return the boundary with evidence. If you cannot ask the owner, return the question to the coordinator and pause the claim.

Use the reusable [`worker-charter.md`](references/worker-charter.md) when handing work to another session.

## Replay case

Control: a candidate revision has a passing criterion test, matching evidence metadata, terminal CI, resolved threads, and a current-base merge check; delivery advances. Variant: the test passes only because a fixture has three records instead of 101; handoff holds the criterion as unverifiable. A changed base invalidates the prior review and requires a fresh read.

## Triggered skills

`setup`, `migrations`, `interface-evidence`, and `codex` apply when their input conditions are met. Keep the required delivery gates in place.
