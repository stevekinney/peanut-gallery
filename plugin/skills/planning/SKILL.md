---
name: planning
description: Use to turn a brief, a project or a backlog item into issues an implementer can build without asking a question, to question a plan or design until nothing in it is assumed, to groom an issue before it is marked ready, or to file a defect or follow-up found in the current session. Checks each draft's acceptance criteria, verification and dependencies before it reaches the tracker.
---

# Planning

Planning produces a contract: who uses the change, what they should observe, and when the evidence is due. The coordinator (the session running this skill) owns the plan and every tracker write. Workers and reviewers propose.

Script paths below are relative to this skill's directory (`${CLAUDE_SKILL_DIR}` in Claude Code). The scripts need Node.js 24 or newer.

## Trigger

Use for a new body of work, a single issue, grooming, dependency work, or decomposition, or when a person asks to be questioned or challenged on a plan before committing to it. Run it again when acceptance, dependencies, or the code the draft cites change.

To schedule or execute issues that are already ready, use the `delivery` skill instead.

## Inputs

Collect the brief, the repository and commit, relevant existing work, constraints and the intended delivery boundary. For interface work, also collect the pinned design revision and the project's component catalog. Read `.peanut-gallery.json` at the project root if it exists: it names the tracker's state names and any label groups a ready issue must carry. Do not infer an owner decision from silence.

## Procedure

### File a finding from the current session

Use this path for a defect or follow-up found while working, when the reproduction and its output are in hand. Record the symptom, the file and function, the exact command and output, and the revision. Ask for missing evidence.

Search the tracker's open issues once for the literal evidence. A closed or broad match is not a duplicate. Reuse a verified duplicate and hold a plausible unresolved match for the owner. Preview the issue, create it once in the tracker's backlog state, read it back by its identifier, and stop. Backlog intake skips the readiness gates below; grooming runs them before the issue is marked ready.

### Prepare a ready contract

Before drafting, read the owner's named sources and check which tools and sign-ins are available, without exposing credentials. Ask about deployment, credentials, identity, budgets and limits in at most four genuine questions, each with the consequence of every option.

Write a short brief: problem, outcome, success signal, current behavior with path and symbol citations, constraints, and what is out of scope. Play it back to the owner. Then question it until nothing in it is assumed.

### Question the brief

Do not draft issues from a brief that still rests on assumptions. Follow [questioning the brief](references/questioning.md): look facts up in the code instead of asking; ask the owner's decisions in rounds, each round holding every question that can be answered now; give every question a recommended answer through the host's question tool (`AskUserQuestion` in Claude Code); and stop only when no remaining question could change what gets built and the owner has confirmed the list of decisions. A person can ask for this on its own, for a plan or design they already have.

For a project, define its Brief, Current state, Decisions, Milestones, Constraints and Out of scope. Under Decisions, name each operation shared between issues with its fields and errors, the store that owns each record, and which component renders each artifact. Recheck dependent issues when a fix changes one of these.

Draft the fewest independently deliverable issues, across the whole body of work in one pass. Preview every milestone, its issues and their dependencies together. Use the tracker's native dependency links, check for cycles, and put every project issue in a milestone. Before an interface issue cites a design row, finish the [design freeze and row audit](../design/SKILL.md#procedure).

Each issue has these sections, in order: Brief; Current behavior; Acceptance criteria; Decisions; Out of scope; Constraints; an optional Approach for hard work; Files; Verification; Delivery boundary. Acceptance criteria are numbered and binary, and each names its check. A current-behavior claim names the path, the symbol, and whether it was verified or assumed. A contract contains no placeholder and no step-by-step implementation instructions.

### Record the anchor commit

A plan describes the code as it stood on one commit. Record that commit, so whoever takes the work later can see exactly what changed since. Before researching, fetch the base branch and note its full commit hash:

```sh
git rev-parse origin/<base-branch>
```

Read the code at that commit, and write the hash as the first line of every issue's Current behavior section, as `Anchor: <full hash>`. A project records the same hash in its Current state. The anchor travels with the issue body into the tracker, so it is there when the work is claimed, in any session. If research continues after the base branch moves, either finish against the original commit or re-read what changed and move the anchor; never record a commit you did not read.

The `delivery` skill uses the anchor when the issue is claimed: it diffs the anchor against the current base and asks you about any part of the plan the diff invalidates.

Keep one Markdown draft per issue in a `planning/` folder at the project root, ignored by Git, in the [draft format](references/checker-format.md). Keep briefs and reviewer packets beside them.

### Gate a draft before it is marked ready

Run both gates for every issue entering the ready state, before the tracker write. Later issues can wait in the backlog ungated.

First, run the structural check and fix every finding:

```sh
node scripts/check-drafts.ts planning --repository <project-root> --json
```

It verifies required sections, numbered criteria, a verification entry per criterion, a runnable command, anchored paths, dependency links, placeholders and any label groups the project configured. Review the remaining observations in the [structural checklist](references/structural-checklist.md).

Second, give the complete packet to the `junior-engineer` reviewer (`peanut-gallery:junior-engineer` in Claude Code): the draft, related issues and their states, project decisions, milestones, earlier questions and relevant comments. Confirm the reviewer is available first, using the [reviewer preflight](../setup/references/platform-and-hosts.md#reviewer-preflight). Revise until it reports no open questions, or record the owner's explicit override. Reopen the gate when a premise changes.

When the same session wrote several routine drafts from first-hand evidence, send them to one `junior-engineer` review as a batch and ask for a separate verdict and open-question count per draft. Any draft with a decision, a design row, a migration, a one-way door or a changed premise gets its own full review. One draft's clearance never covers another.

### Write the plan to the tracker

Follow [writing a plan to the tracker](references/tracker-writes.md). It works with any tracker the session can reach through a connector or command-line tool. If the tracker is Linear and a personal API key is available, the optional [Linear adapter](references/linear-plan-apply.md) performs the same procedure as one resumable command.

## Typed judgments

Settle structural questions with the checker. If a draft still raises a discrete yes-or-no question that would otherwise need a separate model read, batch such questions through the bundled script:

```sh
node scripts/typed-judgments.ts --host claude <<'EOF'
{"state":"Criterion 1 says the caller receives HTTP 404 for an unknown book.","questions":["Does criterion 1 specify an observable pass/fail outcome?"]}
EOF
```

Use `--host codex` in Codex. Send only the draft text the question needs. The script asks the current host's small model once, using the host's existing sign-in or API key, and prints a receipt labelled advisory. Exit 1 means no answer was available, and the receipt says why; continue with your own read. Verify every answer against the contract. The structural check and the reviewer decide readiness, not this script.

### Next-action screen

Before a delegation, an installation or a delivery step whose authority is unclear, first check the actual charter, files or gate. If a separate advisory read is still warranted, add `--next-action` and send `{"state":"…"}` naming the proposed action, the constraint that applies and the evidence observed. A quiet answer grants no permission.

## Output

Return the ready issue or project draft, the decision record, the dependency graph, the verification matrix, and the evidence due at each stage: local handoff, review, merge, publication, or deployment.

## Verification

Confirm the structural check exits 0 and that each criterion names its caller or user, starting state, expected observation, method, due stage and reviewer artifact. Confirm the delivery boundary covers the last required observation and that every cited anchor exists. An issue is ready when `junior-engineer` has no open question, not when its description looks complete.

## Stop

Stop for an owner decision, a failed structural check, a missing premise or fixture, a dependency cycle, an unavailable required tool or reviewer, or a verification claim that cannot produce evidence at its named stage. Return the exact question or failing rule. Never file a ticket whose job is to make a decision, a placeholder, or an ungated ready issue.
