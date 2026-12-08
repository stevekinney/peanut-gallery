# Peanut Gallery

<img src="./plugin/assets/icon.png" width="96" height="96" alt="Peanut Gallery icon">

Peanut Gallery is a plugin for Claude Code and Codex that adds a review process to software work. It turns a request into a written contract before anyone builds, checks the finished change against that contract, and refuses to merge until the evidence is in.

The idea underneath it is simple: most rework comes from two gaps. The first is between what was asked for and what the implementer understood. The second is between "the tests pass" and "the change does what was promised." Peanut Gallery puts a reviewer at each gap and keeps a record of what was actually observed, so "done" means something another person can verify.

It needs no tracker, no particular Git host and no configuration to start. Each piece that talks to an outside service says what it needs and what happens without it.

## Why use it

An agent that writes code will tell you it is finished. Peanut Gallery makes it show you instead. Four things change when it is installed:

- **Fewer wrong builds.** A reviewer reads every plan as the person who has to build it and lists each choice that would change the result. Those questions get answered before any code is written, when an answer costs a sentence, not a rewrite.
- **"Done" is checkable.** Every acceptance criterion is true or false and names the command or observation that settles it. A finished change comes with one evidence row per criterion, tied to an exact commit.
- **Review that compares, not guesses.** The second reviewer has one question: does the change do what the contract says, no more and no less? It reports unmet criteria, claims the evidence does not support, and changes nobody asked for. Each finding is checked against the code before you see it.
- **Merges that cannot skip a step.** A script, not a model, confirms the checks passed on the exact commit, every review thread is resolved and the branch is current, then merges only if nothing moved in between.

It is also clear about what it does not do. It is not a bug finder or a linter; your CI and code-review tools keep those jobs. It is not a tracker; it writes to the one you have. Its merge guard and push check work with GitHub only. And it does not make an agent smarter: it makes what the agent did visible, so a person can decide.

You do not have to adopt all of it. The `review` skill alone, run on a change you have already made, is useful in the first five minutes.

## What you get

| Piece | What it is |
| --- | --- |
| Nine skills | Procedures the agent follows for planning, design, review, delivery and the work around them |
| Two reviewers | Read-only agents with one job each: `junior-engineer` reads a plan before work starts, `stickler` reads a change before it ships |
| One workflow | `/peanut-gallery:review-change`, a multi-agent contract review for Claude Code |
| Scripts | Small programs that check the things a model should not be trusted to eyeball: draft structure, merge conditions, who is pushing |
| One optional configuration file | `.peanut-gallery.json`, for projects whose branch, checks or tracker differ from the defaults |

The plugin registers no hooks and no MCP servers. Nothing runs unless a skill is in use.

## Install

Peanut Gallery is published in the [Steve Kinney plugin marketplace](https://github.com/stevekinney/agent-plugins). Run the commands for your host from the project where you work.

### Claude Code

```sh
claude plugin marketplace add 'stevekinney/agent-plugins#main' --scope project
```

```sh
claude plugin install peanut-gallery@stevekinney --scope project
```

Start a new session. The skills and both reviewers are available at once; try `/peanut-gallery:review` on a finished change, or give `/peanut-gallery:planning` a brief.

### Codex

```sh
codex plugin marketplace add stevekinney/agent-plugins --ref main
```

```sh
codex plugin add peanut-gallery@stevekinney
```

Start a new chat in the project to use the skills. Codex plugins cannot ship agents, so the two reviewers are installed into the project as files: ask for the `setup` skill and say "install the reviewers." It copies `junior-engineer.toml` and `stickler.toml` into `.codex/agents/` and never overwrites a file that differs. Start a fresh trusted session afterwards, and commit the files if your team should have them.

Run Codex reviewers from a read-only session, because Codex subagents inherit the parent session's sandbox.

### A first run

With the plugin installed, make a change the way you normally would and commit it. Then ask for a review and say what the change was for:

```text
/peanut-gallery:review The change should make the export button download a CSV of the filtered rows, and nothing else.
```

In Codex, ask for the review skill in words. The reply states whether the change can advance, gives a verdict for each thing you said it should do, lists verified findings, and says what it could not verify and why.

When that is familiar, start one step earlier: give `/peanut-gallery:planning` a brief before you build, and it will produce the contract the review checks against. To see what the plugin can reach in your project, run `/peanut-gallery:setup status`.

### Requirements

| Need | For |
| --- | --- |
| Claude Code or Codex | everything |
| Node.js 24 or newer | every bundled script |
| Git | the draft checker, the push identity check |
| A signed-in GitHub CLI (`gh`) | the merge guard, the push identity check, merge status. Only GitHub is supported for these three |
| A tracker connection | reading and writing issues. Any tracker the session can reach works; without one, planning produces local drafts |
| The [Loupe](https://github.com/stevekinney/loupe) plugin | recommended for interface work; see [Use with Loupe](#use-with-loupe) |

## How the process fits together

A piece of work moves through four stages. Each has a skill, and the two gaps each have a reviewer.

| Stage | Skill | What comes out | Who checks it |
| --- | --- | --- | --- |
| Agree what to build | `planning`, plus `design` for interfaces | Issues with numbered, binary acceptance criteria, each naming its check | A structural script, then `junior-engineer` |
| Build it | `delivery` | A candidate commit with one evidence row per criterion | The repository's own checks |
| Check it | `review` | A verdict per criterion and verified findings | `stickler`, plus Loupe's reviewer for interfaces |
| Ship it | `delivery` | A merge, and a receipt for whatever the delivery boundary names | The merge guard script |

You can use any stage alone. `review` on its own is the quickest way in: it needs only a description of what the change was meant to do.

Three terms recur:

- **contract**: the issue or brief a change is built against, with acceptance criteria that are each true or false and each name the command or observation that settles them.
- **coordinator**: the agent session running a skill. It owns the plan, every write to the tracker, and integration. Workers and reviewers propose; they do not write to the tracker.
- **delivery boundary**: the last observation that makes the work done. For some issues that is a merge; for others it is a published package or a deployment. A merged pull request does not close an issue whose boundary is later.

## Skills

Seven skills load on their own when the conversation calls for them, and all nine can be invoked by name: `/peanut-gallery:<skill>` in Claude Code, or by asking for the skill in Codex. `delivery` and `setup` only run when a person invokes them, because they push branches, merge pull requests and change settings.

| Skill | Use it to | Loads on its own |
| --- | --- | --- |
| [`planning`](plugin/skills/planning/SKILL.md) | Turn a brief into issues an implementer can build without asking a question; groom an issue; file a defect found mid-session | yes |
| [`design`](plugin/skills/design/SKILL.md) | Turn an agreed design into numbered rows, audit them, and assign each row to one issue | yes |
| [`review`](plugin/skills/review/SKILL.md) | Check a finished change against its contract | yes |
| [`interface-evidence`](plugin/skills/interface-evidence/SKILL.md) | Show, row by row, that an interface meets its design; prove an interface repair | yes |
| [`migrations`](plugin/skills/migrations/SKILL.md) | Plan a schema or stored-format change that old and new code can both run against | yes |
| [`retrospective`](plugin/skills/retrospective/SKILL.md) | Find the earliest check that could have caught a failure, and prove a prevention | yes |
| [`second-opinion`](plugin/skills/second-opinion/SKILL.md) | Get an independent answer to one question from a context that has not seen the work | yes |
| [`delivery`](plugin/skills/delivery/SKILL.md) | Take ready issues through claim, build, review and a guarded merge | no |
| [`setup`](plugin/skills/setup/SKILL.md) | Report status, write the configuration file, install the Codex reviewers, upgrade a project from an earlier version, apply guardrails | no |

### planning

Planning produces the contract. It reads the brief and the code, questions the brief until nothing in it is assumed, and drafts the fewest issues that can each be delivered alone.

The questioning treats a plan as a tree of decisions and works through it in rounds. Facts are looked up in the code, never asked. Each round asks every question that can be answered now, each with a recommended answer you can accept in one click, and holds back any question that depends on one still open. Along the way it challenges terms used loosely, tests each rule against an awkward concrete case, and checks claims about current behavior against the code. It stops when no remaining question could change what gets built, and plays the decisions back for confirmation. You can ask for this on its own: "question this plan" runs just that part. The round-by-round approach is adapted from Matt Pocock's "grill-me" skill.

Each issue is a Markdown file in a `planning/` folder at the project root, which should be ignored by Git. The sections are fixed: Brief, Current behavior, Acceptance criteria, Decisions, Out of scope, Constraints, Files, Verification and Delivery boundary. The [draft format](plugin/skills/planning/references/checker-format.md) has the details.

Before an issue is marked ready it passes two gates. The first is a script, `check-drafts.ts`, which verifies the structure: numbered criteria, a verification entry for each, a runnable command, file paths that exist on the base branch, dependency links without cycles, no placeholders. The second is the `junior-engineer` reviewer, which must report no open questions.

Planning then writes the plan to your tracker following [one written procedure](plugin/skills/planning/references/tracker-writes.md) that works through any connector or command-line tool: preview first, create in dependency order, read every write back, and mark an issue ready only after both gates pass. If your tracker is Linear and you have an API key, an [optional adapter script](plugin/skills/planning/references/linear-plan-apply.md) does the same thing as one resumable command.

Every issue records its **anchor commit**: the commit of the base branch the plan was researched against. When `delivery` later claims the issue, it diffs that commit against the current base, works out which parts of the plan the changes touch, and asks you about any part that needs revisiting, as questions with a recommended answer, before anything is built.

Planning also has a short path for filing a defect or follow-up found in the current session straight to the backlog with its evidence. That path skips the gates; grooming runs them later.

### design

Use this when work will implement an agreed design: a board, a mock or a prototype. It turns the design into **design rows**, one per obligation, quoting the design's copy exactly and covering every promised state, not only the populated screen. A second reader audits the rows against the design until no region is uncovered. The design is then pinned to an exact commit, and every row becomes an acceptance criterion in exactly one issue.

This skill deliberately holds no interface rules. What makes an interface correct belongs to Loupe and to your project's own rules. Label-and-value rows that wrap badly at narrow widths are measured by Loupe too.

### review

Review asks one question: does this change meet its contract? It gathers the contract, the base and head commits, the diff and the evidence, and sends them to `stickler`. When the change touches a screen and Loupe is installed, it adds Loupe's interface review. Every finding is checked against the code before it is reported, so you do not get a list of plausible guesses.

It reports whether the change can advance, a verdict per criterion (met, not met, unverifiable, or due later), the verified findings, and what could not be verified and why. It is not a general bug hunt; CI and code-review tools cover that.

In Claude Code, the same review is available as a workflow, described [below](#the-review-change-workflow).

### interface-evidence

For an issue whose criteria are design rows, this skill connects each row to an observation on the candidate commit. It builds a matrix of the states to capture, has Loupe capture and review them, and records a verdict per row. Rows that a screenshot cannot settle, such as keyboard behavior or accessible names, get an interaction or accessibility test instead.

It also verifies repairs. Before fixing an interface defect you write a short plan freezing the affected cases; after the fix you write a receipt showing each case was rechecked. `check-repair.ts` confirms the receipt is complete and matches the plan.

### migrations

For any change to stored data. It lists every reader and writer, stages the change so old and new code both work throughout (expand, migrate, contract), and names the check for each stage, including two that ordinary tests miss: a row written by old code between two backfill runs, and an interruption at the destructive step.

### retrospective

After a defect escapes or the owner corrects delivered work, this skill reconstructs each case as it stood, names the earliest step that could have caught it, and proposes one prevention at the cheapest layer that can enforce it. A prevention is adopted only after it is replayed against the real failures and at least one case that was fine. `check-replay.ts` checks that the replay actually distinguishes the fix from the failure.

### second-opinion

When a problem has survived two fixes, or a choice is expensive to reverse, this skill writes a brief that stands on its own and gives it to a reader that has not seen the conversation: a fresh subagent, or the other host's command-line tool if it is installed. The answer is input, not evidence. The asking session checks every claim against the code.

### delivery

Delivery runs when you invoke it, in one of three modes: `plan` returns a schedule without claiming anything, `next` delivers the next eligible issue, and `run` keeps going until every issue in scope is delivered or has a named blocker.

For each issue it claims the work, checks the plan against everything that changed since its anchor commit, starts a fresh worker in its own worktree with a [written charter](plugin/skills/delivery/references/worker-charter.md), reruns every acceptance check itself when the worker hands back, sends the candidate to `stickler`, and merges through the [merge guard](plugin/skills/delivery/references/guarded-merge.md). `plan-batch.ts` works out which issues can run in parallel from their dependencies and the files they touch. Before any push, `check-push-identity.ts` confirms which GitHub account the push will use.

The [project loop](plugin/skills/delivery/references/project-loop.md) covers scheduling, resuming an interrupted run, and choosing a model for a worker.

### setup

Setup runs when you invoke it. `status` reports, without changing anything, which reviewers are available, whether Loupe is present, and what a merge requires. `configure` writes `.peanut-gallery.json`. `reviewers` installs the Codex definitions. `upgrade` brings a project that used an earlier version forward: it offers to keep the old merge requirements, replaces unedited Codex reviewer definitions, and lists renamed names the project still mentions. `guardrails` applies repository or tracker settings you approved and reads each one back.

## Reviewers

Both reviewers are read-only. They report; the coordinator decides.

| Reviewer | Reads | Returns |
| --- | --- | --- |
| `junior-engineer` | A brief, plan or issue draft, as the person who must build it without asking a question | Each choice that would change what gets built, with the passage and an example; ends with a count of open questions |
| `stickler` | A finished change with its contract and evidence | One verdict per criterion, departures from constraints, unsupported claims, and changes the contract does not explain |

In Claude Code they are `peanut-gallery:junior-engineer` and `peanut-gallery:stickler`. In Codex they are the project files `setup` installs. On both hosts they use the session's model, with a reasoning effort set in the definition.

The definitions live in [`plugin/agents`](plugin/agents). A skill that needs a reviewer checks it is available first, and if it is not, the review is held. Another model is never substituted for a required reviewer.

## The review-change workflow

```text
/peanut-gallery:review-change [issue, pull request or diff range]
```

This is the `review` skill as a Claude Code workflow, for a large change or when you want the reviewers run in parallel. One agent assembles the packet. The `stickler` reviewer and, when a screen changed and Loupe is installed, an interface reviewer then run side by side. Each finding is handed to a separate agent whose job is to check it against the code and the contract; a finding that cannot be confirmed is dropped and listed as dropped. The result says whether the change can advance.

Workflows start several agents and use correspondingly more tokens than the skill. Codex does not support plugin workflows; use the `review` skill there.

## Configuration

A project that uses the defaults needs no configuration. Otherwise, put `.peanut-gallery.json` at the project root and commit it:

```json
{
  "baseBranch": "main",
  "merge": {
    "method": "squash",
    "requiredChecks": ["build", "test"],
    "requiredBots": []
  },
  "tracker": {
    "states": { "backlog": "Backlog", "ready": "Ready" },
    "labelGroups": { "Type": { "required": true, "values": ["Feature", "Defect", "Chore"] } }
  },
  "models": {
    "claude": { "model": "haiku", "effort": "low" },
    "codex": { "effort": "low" }
  }
}
```

Every field is optional, and an unknown key is an error. The [configuration reference](documentation/configuration.md) describes each field, its default and what reads it.

## Scripts

The scripts are TypeScript files that Node.js 24 runs directly, with no build step and no dependencies to install. Each lives in its skill's `scripts/` folder. The skills run them for you; they also work by hand.

| Script | Skill | What it does |
| --- | --- | --- |
| `check-drafts.ts` | planning | Checks the structure of issue drafts before they are marked ready |
| `typed-judgments.ts` | planning | Asks the host's small model a batch of yes-or-no questions; the answers are advisory |
| `apply-linear-plan.ts` | planning | Optional: writes an approved plan to Linear, resumably |
| `plan-batch.ts` | delivery | Schedules issues from their dependencies and file overlap |
| `check-push-identity.ts` | delivery | Confirms which GitHub account a push will use |
| `merge-guard.ts` | delivery | Checks every merge condition, then merges |
| `check-repair.ts` | interface-evidence | Checks an interface repair receipt against its plan |
| `check-replay.ts` | retrospective | Checks that a replay distinguishes a fix from the failures |
| `status.ts` | setup | Reports the effective configuration and merge requirements |
| `install-reviewers.ts` | setup | Installs the Codex reviewer definitions |

The [script reference](documentation/scripts.md) gives the arguments, input, output and exit codes of each.

## Use with Loupe

[Loupe](https://github.com/stevekinney/loupe) is a separate plugin about interface quality: it holds the rules for building interfaces, captures pages in a headless browser, measures them, and has a reviewer judge the captures. The two plugins are designed to be used together and do not overlap.

| Question | Answered by |
| --- | --- |
| How should this interface be built? | Loupe's `ui-rules` |
| Does this screen look and behave right? | Loupe's `ui-verify` and its `ui-reviewer` agent |
| What did we agree this screen must do? | Peanut Gallery's `design` |
| Is each agreed row met on this commit? | Peanut Gallery's `interface-evidence`, using Loupe's captures |
| Does the whole change meet its contract? | Peanut Gallery's `review` |

Loupe is recommended, not required. Without it, Peanut Gallery uses your project's own browser tests where they can capture the same page, state and width, and otherwise reports interface rows as unverified. It never judges a screen from its source code. [Using Peanut Gallery with Loupe](documentation/loupe.md) covers the handoff in detail.

## Upgrading

To move an existing install to the latest version in Claude Code, refresh the catalog and then update the plugin. The update finds the scope you installed with; add `--scope` only when the plugin is installed at more than one.

```sh
claude plugin marketplace update stevekinney
claude plugin update peanut-gallery@stevekinney
```

In Codex, one command refreshes the catalog and updates the installed plugin.

```sh
codex plugin marketplace upgrade stevekinney
```

Open a fresh session afterward on either host. Updating the plugin does not change your projects. In each project that used an earlier version, run `/peanut-gallery:setup upgrade` in Claude Code, or ask for the setup skill's upgrade in Codex. It offers to keep the merge requirements the old guard had, replaces Codex reviewer definitions that are unedited copies of an earlier version, and lists renamed names the project still mentions. It asks before changing anything the project has edited.

Version 0.14.0 changes names and defaults. In short: the `codex` skill is now `second-opinion`; the `visual-reviewer` agent and the bundled design rules are gone in favor of Loupe; the merge guard no longer requires a Codex review or a check named `gate` unless you configure them; and `.github/required-review-bots.json` is replaced by `.peanut-gallery.json`. The [upgrade guide](documentation/upgrading.md) lists every change and what to do about it.

## Develop the plugin

The installable plugin is the [`plugin`](plugin) folder. Everything else in this repository is tooling for developing and studying it.

| Folder | Contents |
| --- | --- |
| `plugin/skills` | The skills, each with its `scripts/` and `references/` |
| `plugin/agents` | The two reviewer definitions |
| `plugin/workflows` | The `review-change` workflow |
| `plugin/evals` | Routing cases: whether each skill loads, or stays out, for a given request |
| `tests` | Tests for the scripts and the package |
| `scripts`, `evaluations` | Research tooling and recorded studies; see the [evaluation guide](evaluations/README.md) |

With Bun, Node.js 24 or newer, Git and both host command-line tools installed:

```sh
bun install --frozen-lockfile
```

```sh
bun run check
```

```sh
bun run verify:hosts
```

`check` type-checks, confirms the generated Codex reviewer definitions match their source, and runs the tests. `verify:hosts` installs the plugin into temporary Claude Code and Codex profiles and exercises it there. `bun run eval:routing` runs the routing cases against a live model with a spending cap; it costs money and is not part of `check`.

The Codex reviewer definitions in `plugin/skills/setup/reviewers` are generated from `plugin/agents`. After changing an agent, run `bun run generate` and commit both.
