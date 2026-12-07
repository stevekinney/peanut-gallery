# Script reference

Every script is a TypeScript file that Node.js 24 or newer runs directly. There is no build step and nothing to install. The skills run these for you; this page is for running them by hand or from your own automation.

Each script lives at `plugin/skills/<skill>/scripts/`. In an installed plugin, that folder is inside the plugin's install location; in Claude Code a skill refers to its own folder as `${CLAUDE_SKILL_DIR}`. The commands below are written relative to the skill's folder.

All of them follow one convention: exit 0 means the thing checked is fine, and judge by the exit code rather than by searching the output.

## Planning

### check-drafts.ts

Checks the structure of the issue drafts in a folder before they are marked ready.

```sh
node scripts/check-drafts.ts <folder> [--repository <path>] [--base-reference <ref>] [--status ready|backlog] [--helper <name>] [--json]
```

- `<folder>`: the drafts folder, usually `planning`.
- `--repository`: the project root. Default: the current folder.
- `--base-reference`: the Git reference to check file paths against. Default: `baseBranch` from the configuration, otherwise the remote's default branch.
- `--status backlog`: check only identity, links and duplicates, for a draft that is not yet headed for the ready state.
- `--helper`: a file in the folder to leave alone, such as a brief. Repeatable.
- `--json`: print the result as JSON.

It needs Git. The [draft format](../plugin/skills/planning/references/checker-format.md) describes what a draft must contain.

| Exit | Meaning |
| --- | --- |
| 0 | every rule passes |
| 1 | at least one finding; each names its file and rule |
| 2 | invalid arguments |
| 3 | the folder or base reference is missing, or `.peanut-gallery.json` is invalid |

### typed-judgments.ts

Asks the current host's small model a batch of yes-or-no questions about a piece of text. The answers are advisory: they can point at what to check next, and they never decide readiness.

```sh
node scripts/typed-judgments.ts --host claude|codex [--next-action] < input.json
```

Input on standard input is `{"state": "…", "questions": ["…?"]}`. With `--next-action`, send only `state`; the script asks one fixed question about whether a proposed next action should change before it proceeds.

It runs the host's command-line tool once, read-only, with tools disabled, using the sign-in or API key that tool already has. It passes that host's own authentication variables and nothing else from your environment. The model and effort come from `models.<host>` in the configuration.

Output is one JSON receipt with `status`, `host`, the `requested` model, `advisory: true`, the `answers`, and the model the host reported.

| Exit | Meaning |
| --- | --- |
| 0 | answered |
| 1 | no answer was available; the receipt's `reason` says why |
| 2 | invalid arguments, input or configuration |

### apply-linear-plan.ts

Optional. Writes an approved plan to Linear in dependency order, reading each write back, and can resume after an interruption. Any other way of following [the tracker procedure](../plugin/skills/planning/references/tracker-writes.md) is equally valid; this is a convenience for Linear users.

```sh
node scripts/apply-linear-plan.ts <packet.json> [state.json] [--dry-run]
```

It reads a personal API key from the `LINEAR_API_KEY` environment variable. `--dry-run` prints every planned write and needs no key. The [adapter reference](../plugin/skills/planning/references/linear-plan-apply.md) describes the packet. Exit 0 means every write was made and read back; exit 1 means it stopped, with the reason printed and its progress saved to the state file.

## Delivery

### plan-batch.ts

Works out which issues can start now and which must wait. It reads a snapshot and writes nothing.

```sh
node scripts/plan-batch.ts < snapshot.json
```

The snapshot is `{"capacity": 2, "issues": [...]}`. Each issue has `id`, `state` (`Ready`, `In Progress`, `Done`, `Canceled` or `Duplicate`), `priority` (1 most urgent to 4, 0 unset), `blockers` (identifiers), `paths` (files or folders relative to the project root; empty means unknown, and the issue runs alone), and `claimed`. Optional fields are `milestone`, `risk`, `readySince` and `inScope`.

Output is JSON: `next` (the issue to take), `eligible` (the wave that can start now), `forecast` (later waves, assuming earlier ones finish), `batches`, and `blocked` (a reason for every held issue). Issues whose paths overlap are never placed in the same wave.

Exit 0 on success; exit 2 when the input is missing or malformed.

### check-push-identity.ts

Confirms which GitHub account a push from this checkout will use, before you push.

```sh
node scripts/check-push-identity.ts [--login <expected-account>]
```

Run it from the checkout, in the same shell environment the push will use. It takes the repository from the `origin` remote, which may be an HTTPS or SSH address on github.com. For HTTPS it asks Git's credential helper which account it holds, and refuses when a netrc file has an entry that applies to github.com, because Git would use that instead; for SSH it asks GitHub which account the key belongs to, connecting with the same SSH command Git would use (`GIT_SSH_COMMAND`, then `core.sshCommand`, then `GIT_SSH`, then `ssh`). It then requires that account to match the one the GitHub CLI is signed in as, and to have push access to the repository. With `--login`, it also requires that specific account.

It needs Git and a signed-in GitHub CLI. It takes no environment variables and never prints a credential.

| Exit | Meaning |
| --- | --- |
| 0 | the accounts match and can push; the account and repository are printed |
| 2 | invalid arguments |
| 3 | the accounts differ, the expected account does not match, or the account cannot push |
| 4 | the remote, the credential or GitHub could not be read |

### merge-guard.ts

Checks every condition for a safe merge, and in merge mode, merges.

```sh
node scripts/merge-guard.ts --check <owner/repository> <pull-request-number>
```

```sh
node scripts/merge-guard.ts --merge <owner/repository> <pull-request-number>
```

It requires an open, non-draft, mergeable pull request targeting the base branch; a head that contains the base branch's current tip; the required checks passed on the exact head commit; every review thread resolved; and a completed receipt from each required bot for that commit. Merge mode repeats every check, re-reads the head and base, and tells GitHub to merge only if the head is still the commit that passed.

It needs a signed-in GitHub CLI with permission to merge. The method, required checks and required bots come from [the configuration](configuration.md#merge), read from the base branch. See [guarded merges](../plugin/skills/delivery/references/guarded-merge.md).

| Exit | Meaning |
| --- | --- |
| 0 | the check passed, or the merge happened and its commit was read back |
| 2 | invalid arguments |
| 3 | a requirement refused the action; each is named, for example `[check-not-successful:build]` |
| 4 | GitHub, the configuration or a response could not be read |

## Design

### verify-layout.ts

Measures rows of label and value text in a headless browser and reports labels that split across lines and prose squeezed to one word per line.

```sh
node scripts/verify-layout.ts <url> --viewport 768x1024 --theme light --row '.setting' --label '.label' --prose '.description'
```

Without selectors it looks for `[data-layout-field]`, `[data-layout-label]` and `[data-layout-prose]`. `--copy-button` and `--copy-value` click a copy control and compare the clipboard with the visible value.

It needs Chromium or Chrome. It looks in Playwright's browser cache, then for a browser on the system, on macOS, Linux and Windows. Set `PEANUT_GALLERY_CHROMIUM` to a browser executable to choose one. The browser always runs headless.

| Exit | Meaning |
| --- | --- |
| 0 | the measured rows pass |
| 1 | a measured break; the output names each row |
| 2 | it could not run or measure; the rows are unverified |

## Interface evidence

### check-repair.ts

Checks that the receipt for an interface repair covers every case its plan froze.

```sh
node scripts/check-repair.ts <repair-plan.json> <repair-receipt.json> <repaired-commit>
```

It confirms the receipt names the given commit, repeats each planned case, records geometry, interaction and accessibility checks that exited 0, names a full-screen capture, and carries a passing review of that same capture, and that every named file exists. It cannot tell whether an observation is true. The [interface-evidence skill](../plugin/skills/interface-evidence/SKILL.md#verify-a-repair) gives the file shapes.

| Exit | Meaning |
| --- | --- |
| 0 | the receipt is complete |
| 1 | something is missing; `blockers` lists it |
| 2 | a file could not be read or is malformed |

## Retrospective

### check-replay.ts

Checks that a set of measurements really distinguishes a fix from the versions that failed.

```sh
node scripts/check-replay.ts < measured.json
```

Input is `{"regressions": ["name"], "cases": [...]}`. Each case has an `id`, the `expected` output, a `fresh` flag, and `actual`: the output on the repaired version followed by the output on each failed version, in order.

| Exit | Meaning |
| --- | --- |
| 0 | a control passes on every version, and a fresh case exposes each failed version |
| 1 | a failed version has no fresh case exposing it, or the repaired version's output is wrong |
| 2 | the measurements are incomplete or malformed |

## Setup

### status.ts

Prints the effective configuration and, for a GitHub repository, what a merge requires. It changes nothing.

```sh
node scripts/status.ts [owner/repository]
```

Run it from the project. Output is JSON: `configuration` (the effective settings, or the error and offending key when the file is invalid), `boundedModels`, and under `merge` the base branch, the guard's method, required checks and required bots, and GitHub's own branch rules where they can be read. A value GitHub would not return is reported as unverified rather than guessed. Without an argument, the merge section says no repository was given.

It always exits 0 when the arguments are valid, and 2 otherwise.

### install-reviewers.ts

Copies the two reviewer definitions into a project for Codex.

```sh
node scripts/install-reviewers.ts [--json] [--missing-only] <absolute-project-root>
```

It writes `junior-engineer.toml` and `stickler.toml` to `.codex/agents/` under the given root, which must be the top of a Git worktree. It never overwrites a file that differs from the bundled one: by default it stops before writing anything and names the file; with `--missing-only` it adds the files that are absent and reports the differing ones as preserved. It refuses symbolic links. `--json` prints `{"exitCode": …, "output": "…"}`.

Exit 0 means the definitions are in place; exit 1 means it refused, with the reason.
