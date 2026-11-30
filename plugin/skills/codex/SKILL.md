---
name: codex
description: Use this skill when a second-model read or delegated implementation is explicitly warranted by a stuck problem, one-way door, second review, or owner request.
---

# Codex

Use the host running this skill. Claude Code can run the consultation and bounded implementation through its own native route. A second model supplies an independent opinion. Broader consultation workflows remain proposed and untested end to end. The coordinator and primary reviewer still verify the code and own the tracker.

## Trigger

Use for a stuck problem after two failed fixes, a one-way-door planning choice, a second review before merge, or an explicit owner request. Do not dispatch merely for routine work.

## Choosing a review route

Check the candidate revision, receipt and contract directly when they settle the claim. If only a few plausible checks remain, run them. Use the stronger native coordinator when interpretation remains uncertain or an error would be consequential.

For a separate advisory screen or bounded implementation with a named contract and an independent check, use the [native dispatch rules](../delivery/references/project-loop.md#bounded-native-dispatch). Verify every claim against the exact candidate and observation. Give a bounded repair the oracle's concrete findings and regrade every case. If the repair still fails or finding the relevant caller or lifecycle boundary is the work, take it to the stronger coordinator. Preserve required reviewers, owner authority and delivery gates.

## Inputs

Assemble a self-contained brief: objective, exact candidate revision, repository folder, relevant files and symbols, contract and constraints, commands, known attempts and failures, question, output schema, model, effort, sandbox, and whether the run is read-only advice or local delegation. Do not assume shared conversation, credentials, or user configuration.

## Procedure

Use the file tool for writes and directory reads. When a shell listing is necessary, use `command ls` to bypass interactive aliases. Keep unrelated reads out of write commands.

For advice, run read-only and ephemeral with a structured output. Ask one concrete question at a time: compare named alternatives, identify a causal hypothesis, or review a criterion against the diff. The primary session checks the response against the code before acting. If the current host supports a read-only subagent with the required model and effort, use it. Otherwise use the CLI for that host. If neither route is available, follow the [capability fallbacks](../setup/references/platform-and-hosts.md#capability-fallbacks) and return the decision to the coordinator.

For bounded CLI advice, supply a JSON Schema and a finite brief. In Claude Code, put the relevant revision, contract, and evidence excerpts into the brief first. Run the fresh Haiku consultation with tools, hooks, and MCP disabled:

```sh
CLAUDE_CODE_EFFORT_LEVEL=low CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1 claude -p --model claude-haiku-5-5 --effort low --output-format json --json-schema "$(cat "$schema_file")" --tools '' --strict-mcp-config --mcp-config '{"mcpServers":{}}' --setting-sources '' --settings '{"disableAllHooks":true}' --disable-slash-commands --no-session-persistence < "$brief_file"
```

Use Claude's `structured_output` from a successful result. If the question needs repository exploration, use a read-only native subagent with the same authority or gather the missing evidence for a new brief. The tool-free consultation can assess only the evidence in its packet.

In Codex, run the read-only native consultation from the project root. Keep decisive rules within `project_doc_max_bytes`; see the [host checks](../setup/references/platform-and-hosts.md#host-checks).

```sh
codex exec --cd "$project_root" --model gpt-6-luna -c 'model_reasoning_effort="low"' -c 'model_provider="openai"' --sandbox read-only --ignore-user-config --ephemeral --output-schema "$schema_file" - < "$brief_file"
```

Check the process exit and validate the output against the schema. Record the actual model when the host reports it. Treat an unexpected model or missing result as unavailable.

Use a shell environment without project credentials. The CLI can still use its sign-in even with user configuration ignored. Filesystem sandboxing alone does not establish a network restriction.

For implementation, use the current host's [bounded worker launch](../delivery/references/project-loop.md#bounded-native-dispatch). Give the worker an isolated worktree and the self-contained charter. It may edit, test, and commit locally, but never push, write the tracker, change acceptance, or use full access. The coordinator independently reviews the diff, reruns relevant checks, and decides whether to integrate.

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

Control: a read-only second review receives the exact revision, contract, diff, and output schema, returns a bounded opinion, and the primary session independently verifies it. Variant: Claude Code has no `codex` executable on PATH and runs the documented Haiku consultation. A delegated run asked to push or write the tracker stops at the authority boundary.
