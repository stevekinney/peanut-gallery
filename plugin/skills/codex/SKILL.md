---
name: codex
description: Use this skill when a second-model read or delegated implementation is explicitly warranted by a stuck problem, one-way door, second review, or owner request.
---

# Codex

The full consultation workflow is proposed and untested end to end. A second model supplies an independent opinion. The coordinator and primary reviewer still verify the code and own the tracker.

## Trigger

Use for a stuck problem after two failed fixes, a one-way-door planning choice, a second review before merge, or an explicit owner request. Do not dispatch merely for routine work.

## Choosing a review route

Check the candidate revision, receipt and contract directly when they settle the claim. If only a few plausible checks remain, run them. Go straight to Sol when their interpretation needs judgment or an error would be consequential.

Ask Jev a focused advisory question when either answer could eliminate a meaningful branch of work. Decide what a yes, no or uncertain answer would change before dispatch. Skip the screen if a required reviewer will read the same evidence anyway. When Jev is unavailable or uncertain, continue with the checks or the warranted reviewer.

Give a bounded implementation with a clear acceptance check directly to one low-effort Luna worker. Use a separate planning call only when resolving a named uncertainty could change that assignment or its checks. Luna also handles bounded classification. Give it a named contract and an independent executable oracle; the worker cannot approve its own artifact. For a deterministic defect, allow one bounded repair using the oracle's concrete findings, then rerun the complete oracle and regrade every case. If the repair still fails, or if the relevant caller, lifecycle transition or environment boundary must first be discovered, escalate to Sol as the strong coordinator and carry the exact failed evidence. A green partial witness is incomplete. Preserve required reviewers, owner authority and delivery gates.

For a bounded advisory screen, Jev may prune a meaningful branch only when explicitly authorized; an unsettled or unavailable result falls through to the selected signed-in host. Use Luna for a named boundary, not for deciding which callers or modes make a check complete. Verify every clearance against the exact contract and current receipt. Escalate consequential disagreement or unresolved interpretation to Sol. Obtain missing proof from its source and preserve independent review and owner decisions.

## Inputs

Assemble a self-contained brief: objective, exact candidate revision, repository folder, relevant files and symbols, contract and constraints, commands, known attempts and failures, question, output schema, model, effort, sandbox, and whether the run is read-only advice or local delegation. Do not assume shared conversation, credentials, or user configuration.

## Procedure

Use the file tool for writes and directory reads. When a shell listing is necessary, use `command ls` to bypass interactive aliases. Keep unrelated reads out of write commands.

For advice, run read-only and ephemeral with a structured output. Ask one concrete question at a time: compare named alternatives, identify a causal hypothesis, or review a criterion against the diff. The primary session checks the response against the code before acting.

For a CLI advice run, use the project root, the selected model and a real JSON Schema file. When the command reads the question on stdin, redirect it from a finite input file as below. When passing the prompt as an argument, use `< /dev/null`. Check the combined instruction size and keep decisive rules within the active `project_doc_max_bytes` limit. The [host checks](../setup/references/platform-and-hosts.md#host-checks) record the observed limit and how to confirm the loaded definition. Check the process exit and validate the resulting JSON against the schema.

```sh
codex exec --cd "$project_root" --model "$review_model" -c 'model_reasoning_effort="low"' --sandbox read-only --ignore-user-config --ephemeral --output-schema "$schema_file" - < "$brief_file"
```

Use a shell environment without project credentials. The CLI can still use its sign-in even with user configuration ignored. Filesystem sandboxing alone does not establish a network restriction.

For delegation, give Codex an isolated worktree and the self-contained charter. It may edit, test, and commit locally, but never push, write the tracker, change acceptance, or use full access. The coordinator independently reviews the diff, reruns relevant checks, and decides whether to integrate.

Record model, effort, sandbox, folder, revision, prompt identity, commands, exit codes, output, and any disagreement. A second model cannot turn an unverified claim into evidence. If the first model fails or returns an ambiguous answer, report that outcome; do not silently retry with broader authority.

Check the proposed worker action against its charter. Return an out-of-scope write to the coordinator. A bounded read-only request can proceed after failed repairs. For an ambiguous narrative, use the [optional next-action screen](../planning/SKILL.md#next-action-screen).

When a delegated change touches identity, persistence or bounded lookup work, choose the applicable [delivery controls](../delivery/references/worker-charter.md#controls-for-delegated-changes) for the worker charter and independent replay.

## Output

Return an advisory verdict or local commit plus evidence packet, clearly labelled second-model input, answer, uncertainty, and primary verification. Include the exact question and what decision remains with the coordinator or owner.

## Verification

Confirm the run was isolated, read-only when promised, given the exact revision, and unable to write the tracker or push. Re-read every changed file, run the named checks, and compare the answer with the contract. For a model or prompt change, replay relevant cases and controls before treating the new behavior as trusted.

## Stop

Stop for missing self-contained context, unavailable model or sandbox, secret exposure, conflicting revisions, an answer outside the schema, two failed attempts on the same defect, or a request to decide an owner choice. Return the blocker and evidence; never broaden access or make the decision by proxy.

## Replay case

Control: a read-only second review receives the exact revision, contract, diff, and output schema, returns a bounded opinion, and the primary session independently verifies it. Variant: a delegated run is asked to push or write the tracker; it stops at the authority boundary.
