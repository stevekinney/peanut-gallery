# Configuration reference

Peanut Gallery reads one optional file, `.peanut-gallery.json`, at the project root. It holds the facts about a project that the scripts cannot work out for themselves. A project that matches every default needs no file.

Three rules apply to the whole file:

- every field is optional;
- an unknown key is an error, so a misspelling is reported rather than ignored;
- commit the file. The merge guard reads it from the base branch's commit, never from the pull request under review, so a pull request cannot loosen its own gate. Everything else reads the copy in the working tree.

The `setup` skill writes this file for you: invoke it and ask to configure the project.

## A complete example

```json
{
  "baseBranch": "main",
  "merge": {
    "method": "squash",
    "requiredChecks": ["build", "test"],
    "requiredBots": [
      {
        "id": "example-bot",
        "logins": ["example-bot", "example-bot[bot]"],
        "marker": "<!-- example-review:v1",
        "receipt": { "path": ["review"], "status": "status", "revision": "commit", "completed": "passed" }
      }
    ]
  },
  "tracker": {
    "states": { "backlog": "Backlog", "ready": "Ready" },
    "labelGroups": {
      "Type": { "required": true, "values": ["Feature", "Defect", "Chore"] },
      "Area": { "required": false }
    }
  },
  "models": {
    "claude": { "model": "haiku", "effort": "low" },
    "codex": { "effort": "low" }
  }
}
```

## baseBranch

The branch that pull requests target and that issue drafts are checked against.

- **Default**: the repository's default branch. The merge guard asks GitHub; the draft checker uses the remote's default, then `main`, then `master`.
- **Read by**: the draft checker, the merge guard, `status.ts`.

## merge

Settings for the [merge guard](../plugin/skills/delivery/references/guarded-merge.md).

### merge.method

How the guard merges: `squash`, `merge` or `rebase`. The default is `squash`.

### merge.requiredChecks

The names of the checks that must have finished and passed on the pull request's head commit.

| Value | Behavior |
| --- | --- |
| omitted | Every check reported on the head must pass, and at least one must exist. A repository with no CI is refused rather than waved through. |
| a list of names | Each named check must pass. Other checks are ignored. |
| `[]` | No check is required. |

A check passes when its conclusion is success, neutral or skipped.

### merge.requiredBots

Review bots whose result is required before a merge. The default is none.

Each entry describes how to recognize one bot's verdict in the pull request's comments:

| Field | Meaning |
| --- | --- |
| `id` | A short lowercase name, unique in the list. It appears in the guard's messages. |
| `logins` | Every account name the bot publishes under. GitHub reports some bots with a `[bot]` suffix in one API and without it in another, so list both. No two bots may share an account. |
| `marker` | The text the bot's comment starts with. |
| `receipt.path` | The path, inside the JSON in that comment, to the object holding the result. |
| `receipt.status` | The name of the field holding the status. |
| `receipt.revision` | The name of the field holding the commit the bot reviewed. |
| `receipt.completed` | The status value that means the review finished. |

The guard takes the newest comment by one of the bot's accounts that starts with the marker, and requires the status to equal `completed` and the revision to equal the head commit. A comment by any other account is ignored. Check each field against the bot's real output before relying on it.

A bot that does not publish a structured comment cannot be checked this way. Make its result a required check instead.

## tracker

Settings for planning. Peanut Gallery does not connect to a tracker itself; the agent uses whatever connector or command-line tool the session has. These fields tell it what your tracker calls things.

### tracker.states

The names of two workflow states:

- `backlog`: where a new issue is created. Default `Backlog`.
- `ready`: where an issue goes once both readiness gates pass. Default `Ready`.

In a tracker without workflow states, these can name board columns or labels.

### tracker.labelGroups

Rules the draft checker applies to an issue's labels before it is marked ready. A label written `Group/value` belongs to that group.

```json
{ "Type": { "required": true, "values": ["Feature", "Defect", "Chore"] } }
```

- `required`: when true, a ready issue must carry exactly one label from the group. When false or omitted, it may carry at most one.
- `values`: when present, only these values are allowed.

With no label groups configured, no label is required and any label is accepted.

## models

The small model each host uses for two things: the advisory yes-or-no questions in `typed-judgments.ts`, and bounded implementation work handed to a worker.

| Field | Default | Meaning |
| --- | --- | --- |
| `models.claude.model` | `haiku` | A Claude Code model alias or full model name |
| `models.claude.effort` | `low` | Reasoning effort |
| `models.codex.model` | none | A Codex model name. When omitted, Codex loads your own configuration and uses the model and provider set there; when set, the judgment runs without your configuration |
| `models.codex.effort` | `low` | Reasoning effort |

These do not affect the reviewers, which use the session's model on both hosts.

## What is not configured here

- **Credentials**: the scripts use the sign-ins you already have. GitHub access goes through the GitHub CLI. Model calls go through the host's own command-line tool. The optional Linear adapter reads `LINEAR_API_KEY` from the environment for that one command.
- **The browser**: `verify-layout.ts` finds Chromium or Chrome itself. Set the `PEANUT_GALLERY_CHROMIUM` environment variable to a browser executable to choose one.
- **Interface rules**: these belong to Loupe and to your project's own `ui.rules.md`.
