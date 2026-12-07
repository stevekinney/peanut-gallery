# Run a project or a list of issues

The current session is the coordinator. Accept a project identifier or an explicit list of issue identifiers, a repository, and the requested boundary: plan, next, or run. Ask which queue to use only when the repository's tracker project is ambiguous. Start with two worker slots unless the project sets another limit.

## Read and select

Read through whatever tracker connector or command-line tool the session has. Page through the whole project, read each issue's details and its native dependency links, and check active claims against the project's claim mechanism. Treat only an incoming "blocked by" link as a prerequisite, not every related issue. For an explicit list, keep its membership exact, but read prerequisites and active work in the same repository as context. For each issue, resolve its contract, the files it will touch, and any shared interface, schema, generated output or CI input.

Map the tracker's states onto `Ready`, `In Progress`, `Done`, `Canceled` and `Duplicate` for the selector; the ready state's real name comes from `.peanut-gallery.json`. Only a ready issue can enter the queue. A merged pull request whose delivery boundary is a release or deployment is still unfinished. An issue whose dependency links could not be read is unknown: hold it. Never turn a failed read into an empty list.

Pass a JSON snapshot to the read-only selector:

```sh
node scripts/plan-batch.ts < snapshot.json
```

```json
{"capacity":2,"issues":[{"id":"DEMO-1","state":"Done","priority":2,"blockers":[],"paths":["src/parser"],"claimed":false,"inScope":false},{"id":"DEMO-2","state":"Ready","priority":1,"blockers":["DEMO-1"],"paths":["src/parser"],"claimed":false},{"id":"DEMO-3","state":"Ready","priority":2,"blockers":[],"paths":["docs"],"claimed":false}]}
```

`priority` is an integer from 1 (most urgent) to 4, or 0 when unset. `paths` are literal files or directories relative to the repository root; use an empty list when the scope is unknown, which makes the issue run alone. Optional fields are `milestone`, `risk` and `readySince`. Mark context rows with `inScope: false`.

The selector returns the issue to take next, the wave that can start now in `eligible`, later hypothetical waves in `forecast`, and a reason for every held issue in `blocked`. A forecast assumes each earlier issue reaches its boundary. Never claim from the forecast.

## When issues can share a pull request

Independent issues can run in parallel and still need separate pull requests. Combine them into one candidate only when project policy allows it and they share a base, required checks, approval policy, release timing and a way to revert. Run the union of their checks on the exact combined revision, review each issue's criteria against it, and keep a receipt per issue. One failing member holds the combined candidate; split it if that frees an unrelated issue sooner.

## Dispatch and resume

Immediately before each dispatch, refresh states, blockers, paths, the base revision and active claims, then claim the first issue that is still eligible. After a lost race, refresh and plan again. One coordinator controls a batch in a repository.

Keep one execution record, in the ignored `planning/` folder or a tracker comment. For each issue it holds the claimant, the exact base, the branch or worktree, attempts on the same defect, the candidate revision, the evidence, the delivery boundary and the next action. Only the coordinator writes to the tracker, and reads back each write.

Start a new worker for each claimed issue in its own worktree or isolated checkout, with a fresh context: a new subagent, or a new session where subagents are unavailable. Give it the [worker charter](worker-charter.md), the contract, its permitted scope, the base and the checks. Never give it another worker's transcript. Corrections to the same issue go through its checkpoint.

When a worker finishes, inspect the diff, rerun every acceptance check yourself, get the required review, then integrate one candidate at a time and recheck against the current base. Close the issue only after its boundary is observed, and refill the freed slot when the live snapshot allows. Keep unrelated work moving while one issue waits.

On resume, reconcile each open claim with its holder, candidate, review, pull request and delivery receipt. Reattach to existing work through its checkpoint. Do not relaunch an active issue, take over a claim without the project's recovery procedure, or repeat a tracker write or merge that already succeeded. Count attempts from recorded executions, not from a summary; after two failures on one defect, stop that issue and reassess the cause.

At closeout, compare live claims, worktrees and open pull requests with the execution record. Report each orphan and who can recover it. Get the owner's approval before removing anything.

## Choosing a model for a worker

Do scheduling, claims, revision comparisons, acceptance checks and exit-code checks in the coordinator, without a model call. The coordinator keeps anything that needs interpretation: an ambiguous contract, a missing caller, an unclear environment boundary. Do not ask a small model to discover the boundary that defines completeness.

A bounded issue with a named scope and an independent executable check can go to the host's small model. The project's `.peanut-gallery.json` names it under `models.claude` or `models.codex`; the defaults are the `haiku` alias at low effort in Claude Code, and the session's own model at low effort in Codex. Prefer a subagent when the host lets you set its model and effort. Otherwise launch the host's command-line tool in the worker's worktree, with the charter on standard input.

In Claude Code:

```sh
claude -p --model <model> --effort <effort> --no-session-persistence < charter.md
```

In Codex, adding `--model <model>` when one is configured:

```sh
codex exec --cd <worktree> -c 'model_reasoning_effort="<effort>"' --sandbox workspace-write --ephemeral - < charter.md
```

Record the model you asked for and the one the host reports. If the route is unavailable or ran on a different model, the coordinator does the work or reports the missing capability. No model can turn a missing or partial receipt into done.
