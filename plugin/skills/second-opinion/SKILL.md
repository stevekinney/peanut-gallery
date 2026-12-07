---
name: second-opinion
description: Use when a problem is still stuck after two failed fixes, when a choice is expensive to reverse, or when the owner asks for a second read before merging. Gets an independent answer to one concrete question from a fresh model context that has not seen the work, then checks that answer against the code.
---

# Second opinion

A second opinion is useful because the second reader has not seen the reasoning that led here. It is input, not evidence: the session that asked still verifies the answer and still owns the decision.

## Trigger

Use for a problem that survived two fix attempts, a one-way-door choice in a plan, a second read before a merge, or an explicit request. Do not use it for routine work, and do not use it in place of a required reviewer.

First check whether the question can simply be settled: read the candidate revision, the receipt or the contract, or run the few checks that would decide it.

## Inputs

Write a brief that stands on its own, because the reader shares nothing with this conversation:

- the objective and the one question to answer;
- the repository folder and the exact revision;
- the relevant files and symbols, the contract and its constraints;
- the commands, and what has been tried with what result;
- the shape of answer wanted.

Leave out your own conclusion. A reader handed a hypothesis tends to return it confirmed. Leave out credentials and anything the question does not need.

## Procedure

Ask one concrete question: compare named alternatives, propose a cause for an observed failure, or judge one criterion against the diff.

Choose the route by what the host offers, in this order:

- **A fresh read-only subagent**, when the question needs to explore the repository. Start it without this conversation's history and give it only the brief.
- **The other host's command-line tool**, when it is installed and signed in and a different model family is the point. Run it read-only from the project root with the brief on standard input, for example `codex exec --sandbox read-only --ephemeral - < brief.md` from Claude Code, or `claude -p --permission-mode plan < brief.md` from Codex.
- **The same host's command-line tool** in a fresh session, when neither of the above is available.

If no route is available, say so and return the question to the owner. Do not answer it yourself and call it a second opinion.

Run the reader read-only. It never pushes, writes to the tracker, or changes acceptance criteria. Record the route, the model the host reports, the revision, the question and the answer.

Then verify. Check every claim in the answer against the code at the exact revision before acting on it. Where the answer disagrees with you, find the observation that settles it rather than choosing a side. If the answer is empty, off the question or ambiguous, report that; do not retry with wider access.

To hand a bounded piece of implementation to another worker instead, use the [worker charter](../delivery/references/worker-charter.md) and give the worker its own worktree. The coordinator reviews the diff and reruns the checks before integrating anything.

## Output

Return the question, the answer labelled as a second opinion, what you verified and how, any remaining disagreement, and the decision that stays with the coordinator or the owner.

## Verification

Confirm the reader ran read-only, on the exact revision, without this conversation's history. Confirm each claim you rely on was checked against the code or an executed command.

## Stop

Stop when the brief cannot stand on its own, no independent route is available, the question is really the owner's decision, or two attempts at the same defect have failed and the cause needs rethinking. Never widen the reader's access to get an answer, and never let its answer stand in for a required review.
