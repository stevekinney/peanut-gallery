---
name: planning
description: Use this skill when turning an idea, brief, project, or existing backlog item into Ready, independently deliverable work.
---

# Planning

Planning makes a promise a worker can keep without asking the owner. The coordinator owns the plan and any tracker writes; workers and reviewers read and propose.

## Trigger

Use for a new body of work, a single issue, grooming, dependency work, or decomposition. Run it again when acceptance, dependencies, or the code premises change.

For an existing Linear project or issue list that needs scheduling or execution, start with the [delivery project loop](../delivery/references/project-loop.md). Use planning for individual contracts that still need grooming. Carry the loop’s host and provider policy into that work.

## Inputs

Collect the brief, repository and commit, relevant existing work, constraints, intended delivery boundary, and—when interface work is involved—the pinned design revision, component catalog, and preference ledger. Do not infer an owner decision from silence.

## Procedure

Use the file tool for writes and directory reads. When a shell listing is necessary, use `command ls` to bypass interactive aliases. Keep unrelated reads out of write commands.

Before writing any decision record or issue draft, read the owner's named sources and inspect available CLIs, sign-ins and credential presence without exposing values. Verify the actual operation's permissions before assigning it to the owner. Ask the owner about deployment and credentials, agent identity, preview data isolation, budgets and limits. Use the host's question tool, up to four questions per round. Ask genuine unresolved decisions directly. For every option, follow the consequences through the actual board, budget file and dependency graph; show the resulting cost or constraint with the choice.

Then produce a short brief: problem, outcome, success signal, current behavior with path and symbol citations, constraints, and out of scope. Play it back to the owner. Route questions before writing them down: settled questions are answered from code; reversible local choices stay with the worker; expensive interface or persisted-format choices are recorded as planner decisions the owner may overturn; product, scope, priority, and acceptance choices go to the owner in a recommendation-first round of at most four questions.

Define the project's Brief, Current state, Decisions, Milestones, Constraints and Out of scope. In Decisions include an Interfaces section naming each cross-issue operation's fields and errors, the store that owns each record, and which component renders each artifact and where. Have the gate read this project contract before assessing the issue drafts. Recheck dependent contracts when a fix changes an interface.

Draft independently reviewable issues across the whole body of work in one pass. Preview every milestone, its issues and relations together. File later issues in Backlog. Run the structural and junior-engineer gates only for issues entering Ready, before the write, including later grooming. Before any interface issue cites a design row, complete the [design freeze and row audit](../design/SKILL.md#procedure). Use native dependency relations, check for cycles, put every issue in a milestone, and read the [scope and readiness reference](references/structural-checklist.md#decomposition-and-bootstrap) before assigning exit issues or planning a first project.

Use this ticket shape, in order: Brief; Current behavior; Acceptance criteria; Decisions; Out of scope; Constraints; optional Approach for genuinely hard work; Files; Verification; Delivery boundary. Acceptance criteria are numbered, binary, and each names its check. Current-behavior claims name the path, symbol, anchor commit, and whether verified or assumed. Never use placeholders or step-by-step implementation instructions in the contract.

Resolve structural questions with the repository checker first. If a draft still raises a discrete question that would otherwise need a separate model read, run the bundled [typed judgment script](scripts/typed-judgments.ts) with Node.js 24 or newer. Pass JSON on stdin with the minimum authorized draft text in `state`. Batch fixed yes/no questions in `questions`, such as “Does the draft leave two implementation alternatives open outside Decisions?” or “Does criterion 2 name an observable pass/fail outcome?” If the coordinator or required reviewer is already reading the same draft, include the question in that read. Obtain permission before sending private historical packets for evaluation.

Jev uses `TYPESAFE_API_KEY` when available. Probabilities of 0.70 or higher mean yes, 0.30 or lower mean no, and values between them are unsettled. The default fallbacks are signed-in Claude Code Haiku and Codex Luna. For a batch explicitly authorized for OpenRouter, add `--allow-openrouter`. That inserts OpenRouter before the signed-in fallbacks. OpenRouter uses `google/gemini-2.5-flash-lite` by default or `PEANUT_GALLERY_OPENROUTER_MODEL`, requires strict structured output and excludes providers that collect request data. Treat all responses as advisory. Confirm test coverage from the actual command and fixture. When no provider answers, continue the manual review. The structural check and reviewer still decide readiness.

Before every Ready write, including bootstrap and retroactive drafts, complete the structural check and the reviewer gate below. The structural check must prove the owning team’s required type and risk labels, required sections, unique criteria, verification coverage, at least one runnable command, anchored claims, existing paths, native dependencies, no placeholders, and milestone membership. Use the [bundled draft check](references/checker-format.md) when the repository has no equivalent. Interface issues additionally map every design row to exactly one issue, cite the pinned design revision, and require a recorded walkthrough. Store the complete packet the reviewer will receive, including the draft, related and blocking issues with states, project text, milestones, recent comments and earlier decisions. Give that packet to `peanut-gallery:junior-engineer` in Claude Code or the project role `junior-engineer` in Codex. It must return either a count of open questions or a pass with none. Revise and repeat until no owner or expensive implementer decision remains. Carry reviewed decisions with their source revision; reopen only when inputs change or evidence contradicts them.

Keep one Markdown draft per issue in the root-ignored `/planning/` folder. Keep briefs and reviewer packets alongside them using the [checker format](references/checker-format.md). Declare future paths in Files with their named producer and native blocker relation. Use explicit provisional issue keys and drafted UUIDv4s. Record the last observed update for every existing item.

Only the coordinator applies an approved project plan. Use the [plan apply procedure](references/plan-apply.md) for a dry run, one owner preview, a persisted provisional-to-real map, and a resumable write in project, milestone, issue and relation order. Verify every final body after rewriting references. Keep one-off writes, ordering, claims and the leak report in the coordinator’s manual procedure.

## Next-action screen

For delegation, installation or delivery, first check the actual authority, files or gate status. If a narrative still warrants a separate advisory read, run `node scripts/typed-judgments.ts --host codex --next-action` from this skill directory (use `--host claude` in Claude Code). Send `{"state":"…"}` naming the proposed next action, applicable constraint and observed evidence. For an authorized Jev screen, add `--allow-jev`; a confident yes flags correction, a confident no ends the optional read, and an unavailable or unsettled answer falls through to the selected signed-in host. Add `--allow-openrouter` only with separate authorization. Verify the answer against the charter, installer or delivery gate. A quiet answer grants no permission. Continue manual review on unavailable or unsettled results.

## Output

Return the Ready issue or project draft, the decision record, the dependency graph, the verification matrix, and the exact evidence due at local handoff, review, merge, publish, or deployment. A worker charter must include scope, candidate revision, files and commands, decisions, constraints, delivery boundary, and a rule to stop and return questions.

## Verification

Run the shared draft checker for a Ready packet and record its result against the [structural checklist](references/structural-checklist.md). Confirm each criterion names caller or user, starting state, expected observation, method, due stage, and reviewer artifact. Confirm the delivery boundary covers the last required observation and that every cited anchor exists. Read each draft entering Ready through `junior-engineer`; no open question means Ready, not merely a complete-looking description.

## Stop

Stop for an owner decision, a failed structural check, a missing premise or fixture, a dependency cycle, an unavailable required tool, or a verification claim that cannot produce evidence at its named stage. Return the exact question or failing rule; do not create a decision ticket, placeholder, or unverified Ready item.

## Replay case

Control: a complete issue with one criterion, an existing verification command, no blockers, and a stable anchor passes the structural checklist and `junior-engineer` returns no questions. Variant: the command exercises a three-record fixture while the contract says “reject more than 100”; the draft may pass the structural checklist, but the reviewer must hold it because the fixture cannot distinguish clamping from rejection. A repository without its own checker runs the bundled draft check.

## Triggered skills

The following are proposed and untested. Invoke them only when their trigger applies, and label their output provisional until replay evidence exists: `setup` for a new repository or delivery platform; `migrations` for schema or persisted-format changes; `interface-evidence` for browser states, captures, or walkthroughs; `codex` for a second-model read or delegated implementation.
