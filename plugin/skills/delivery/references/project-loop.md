# Run a Linear project or issue list

Use the current host session as the coordinator. Accept a Linear project identifier or an explicit list of issue identifiers, a repository, and the requested boundary. For “take next” without an identifier, use the current repository’s documented Linear team and eligible backlog. Ask for the queue only if repository ownership is ambiguous. “Plan” returns the schedule without claiming work. “Take next” claims and delivers one issue. “Run the project” repeats selection and delivery until every in-scope issue reaches its boundary or all remaining work has an identified blocker. Use the current host’s built-in models. Record the requested model for each dispatched step. Start with two worker slots if the project has no other limit.

## Read and select

Use the available Linear connector to resolve identifiers, paginate the entire project, read issue details and native blocking relations, and check active claims against the repository’s claim mechanism. With the Linear connector, page `list_issues` by project and cursor, then use `get_issue` with `includeRelations: true` or explicitly request the `relations` field. Use the incoming blocking relation, not every related issue, as a prerequisite. For a list, keep its membership exact. Include out-of-scope prerequisites and active work in the same repository as context even when they belong to another project. Recursively follow prerequisites needed to explain a hold. Resolve the owning repository, approved contract, file footprint, shared interfaces, schema, generated outputs, configuration and CI inputs. Include common affected paths for semantic conflicts that touch different source files. Use an empty path list for unknown scope.

Normalize team-specific workflow states to `Ready`, `In Progress`, `Done`, `Canceled`, `Duplicate` or a noneligible state. A Duplicate releases its slot and paths. Its dependents stay blocked until the coordinator reconciles the native relation with the canonical issue and observes completion. Only a Ready contract can enter today’s queue. A merged pull request with outstanding required publication or deployment is still unfinished. An unreadable relation list is unknown: hold that issue until the read succeeds. An incomplete roster of active work prevents a safe claim. Never turn a failed fetch into an empty list.

From this skill’s directory, pass a JSON snapshot to the read-only selector:

```sh
node scripts/plan-batch.ts < snapshot.json
```

```json
{"capacity":2,"issues":[{"id":"DEMO-1","state":"Done","priority":2,"blockers":[],"paths":["src/parser"],"claimed":false,"inScope":false},{"id":"DEMO-2","state":"Ready","priority":1,"blockers":["DEMO-1"],"paths":["src/parser"],"claimed":false},{"id":"DEMO-3","state":"Ready","priority":2,"blockers":[],"paths":["docs"],"claimed":false}]}
```

Pass Linear priority as an integer (1 urgent through 4 low, 0 unset). Omit unavailable optional milestone and Ready dates. Use repository-relative literal file or directory paths. Resolve symlink aliases to the same repository path. Mark context rows with `inScope: false`. Record the ranked next issue, proposed concurrent batch, holds and their reasons. The selector returns the dispatchable wave in `eligible` and later hypothetical waves in `forecast`. Forecasts assume each selected issue meets its delivery boundary and current external holds persist. The `blocked` reasons describe the current snapshot. An issue can appear there and in a later forecast wave if completing an earlier wave would unblock it. Keep unready drafts, external blockers and unknowns visible. Never claim from the forecast.

## When issues can share CI

Independent issues can run in parallel and still require separate pull requests. Compare delivery boundary, base, ownership, required checks, approval policy, release timing and revertability. When project policy allows one pull request and the contracts share those constraints, integrate their separately scoped commits into one candidate after local verification. Run the union of required checks on the exact combined revision, review each issue’s criteria against that revision, and retain a receipt per issue. An invalid member holds the combined candidate. Split it and recheck the resulting revisions if that would release an unrelated issue sooner. Keep independent deployment gates, incompatible permissions, or a policy requiring one pull request per issue on separate candidates. Record the number of CI-triggering candidate revisions before claiming a saving.

## Independent delivery and owner holds

Land each verified issue or compatible batch when its required checks, approvals and authorization allow. Keep the project audit open for unresolved criteria. Split a blocked batch when its unrelated members can land sooner. During a delivery hold, track ready issues in the existing execution record with the branch, exact base and head, evidence, and release condition. Reconcile that queue with remote state when the hold lifts. Report merged revisions and verified delivery boundaries first. Name the blocker, who can resolve it and the next action for stalled work.

## Dispatch and resume

1. Refresh status, blockers, paths, base revision and active claims immediately before each dispatch. One coordinator controls the batch in the repository. Across coordinators, use the project’s shared reservation mechanism or serialize dispatch. Atomically claim the first still-eligible issue. After a lost race, refresh and replan.
2. Persist one execution record in the project’s existing ignored planning area or tracker checkpoint. Record run scope, host and provider policy, issue, claimant and lease, exact base, branch or worktree, attempts on the same defect, candidate revision, observed evidence, check run handles and receipt locations, delivery boundary and next action. Only the coordinator writes Linear. Read back each claim, checkpoint and completion.
3. Launch a new worker for each claimed issue in a separate worktree or isolated checkout. Use a fresh, non-forked Codex subagent or a new Claude Code task without resume. Where subagents are unavailable use a new signed-in host session with only the issue charter. Give it the [worker charter](worker-charter.md), current contract, permitted scope, base, dependency receipts and checks. Never include another worker’s transcript. Carry corrections to the same issue via its checkpoint.
4. Require local focused regressions and applicable project checks before the first CI-triggering push. Carry evidence only when its command, environment and relevant inputs match. For a new candidate, record both revisions and how equivalence was shown. Exact-head checks and review receipts remain bound to their required head. Collect compatible edits for one issue into a candidate before pushing. Preserve each required PR gate and each issue’s independent delivery boundary. A parallel wave alone does not save any CI executions.
5. On each worker completion, inspect the diff, rerun the independent executable oracle for every criterion, obtain required independent review, then serialize integration and revalidate the current base. If the oracle identifies a bounded repair, follow the [delivery preflight](../SKILL.md#procedure), then give the same worker one fresh repair attempt and rerun the complete oracle and regrade; after that attempt, or when the failure reveals an undiscovered boundary, escalate to the strong coordinator with the exact failed receipt. Close the issue only after its boundary is observed. Refill a freed slot immediately when the live snapshot permits. Keep unrelated work moving when one issue waits.
6. On resume, reconcile each open claim with its holder, candidate, review, pull request and actual delivery receipt. Reattach to existing work by its checkpoint. Do not relaunch an active issue, steal an expired lease without the project’s recovery procedure, or repeat a tracker write or merge that already succeeded. Derive the attempt count from distinct recorded executions, including a successful retry; never reconstruct it from a model’s summary. Preserve it across fresh sessions. After two failures on one defect stop that issue for causal reassessment. When nothing is eligible, report pending evidence or the specific dependency and wait for a relevant change.

At closeout, compare live claim refs, leases, worktrees and open pull requests with tracker checkpoints. Report each orphan or mismatch and its recovery owner. Obtain owner authorization before removal.

## Model policy

Perform structural scheduling, claims, revision comparisons, executable oracle checks and exit-code checks locally. Give each bounded issue with a clear acceptance check directly to one native implementer, using the [bounded native dispatch](#bounded-native-dispatch). The current session owns scheduling and integration. Spend a separate planning call on Opus or Sol, respectively, only when a named uncertainty could change the assignment or its checks. Hand the worker the newly identified case and the expected observation. For example, a migration planner might identify returned records that the original backfill check never reads. Keep interpretation of an ambiguous contract, missing caller or lifecycle/environment boundary with the stronger coordinator; do not ask a cheap worker to discover the boundary that defines completeness. After one oracle-guided repair, regrade the full artifact and escalate any remaining failure. Use native independent reviewers at their configured effort. Keep owner decisions and required gates in place. No model may turn a missing or partial receipt into Done.

For a separate advisory yes/no judgment, run `node ../planning/scripts/typed-judgments.ts --host codex` or `--host claude` with a JSON object containing `state` and `questions`. For an ambiguous next action, add `--next-action` and supply only `state`. Continue with the coordinator if the selected route is unavailable. Check claims, retries, oracle results and delivery receipts locally. Ask a separate model only when the answer could change the next check or decision.

### Bounded native dispatch

Use the current host's low-effort model for each bounded task with a named boundary and an independent executable check. Pin `gpt-6-luna` at `low` in Codex or `claude-haiku-5-5` at `low` in Claude Code. Use an explicit native subagent selection only when the host exposes both settings and the chosen role does not override them. Start the worker fresh in its assigned isolated worktree. If the host cannot pin both values in a subagent, use its signed-in CLI with the same scope and privileges. If that CLI is unavailable, follow the [capability fallbacks](../../setup/references/platform-and-hosts.md#capability-fallbacks).

On Codex, the bounded implementation launch is:

```sh
codex exec --cd "$worktree" --model gpt-6-luna -c 'model_reasoning_effort="low"' -c 'model_provider="openai"' --ignore-user-config --ephemeral --sandbox workspace-write --disable multi_agent - < "$charter"
```

On Claude Code, run from the assigned worktree using its approved permissions:

```sh
CLAUDE_CODE_EFFORT_LEVEL=low CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1 claude -p --model claude-haiku-5-5 --effort low --no-session-persistence < "$charter"
```

For advice, keep the worker read-only. Apply the project's existing credential and tool restrictions. Record the requested model and effort and inspect the host's resolved model where available. If the requested route is unavailable or ran on a different model, return that receipt to the coordinator. Escalate an unknown contract, proof boundary or unresolved repair to the stronger native coordinator. Use the configured independent reviewers at their required gates.
