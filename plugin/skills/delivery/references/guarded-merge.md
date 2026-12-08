# Guarded GitHub merges

If the repository has its own merge guard that enforces at least these conditions, use it. Otherwise use the bundled script. It needs Node.js 24 or newer, a signed-in GitHub CLI, and permission to merge.

From the delivery skill's directory, check the pull request, pause briefly, then merge:

```sh
node scripts/merge-guard.ts --check owner/repository 123
node scripts/merge-guard.ts --merge owner/repository 123
```

## What the guard requires

The guard refuses unless all of these hold at the moment it runs:

- the pull request is open, not a draft, mergeable, and targets the base branch;
- its head contains the current tip of the base branch;
- the required checks have finished and passed on the exact head commit;
- every review thread is resolved, across all pages;
- every required review bot has published a completed receipt for the exact head commit.

Merge mode repeats every check, re-reads the head and base immediately before merging, and passes the head commit to GitHub so a push in between cancels the merge. Check mode writes nothing.

## Configuration

The guard reads `.peanut-gallery.json` from the base branch's commit, never from the pull request, so a pull request cannot relax its own gate. Every field is optional:

```json
{
  "baseBranch": "main",
  "merge": {
    "method": "squash",
    "requiredChecks": ["build", "test"],
    "requiredBots": []
  }
}
```

- `baseBranch`: the branch pull requests must target. Default: the repository's default branch.
- `merge.method`: `squash`, `merge` or `rebase`. Default: `squash`.
- `merge.requiredChecks`: names of the checks that must pass on the head. When omitted, every check reported on the head must pass and at least one must exist, so a repository with no CI is refused rather than waved through. An empty list turns the check requirement off.
- `merge.requiredBots`: review bots whose receipt is required. Default: none.

A check passes when its conclusion is success, neutral or skipped.

### Required review bots

Add an entry for each bot that must review the head before a merge. The guard finds the bot's newest pull request comment that starts with `marker`, parses the JSON in it, and requires the status and revision fields to match:

```json
{
  "id": "example-bot",
  "logins": ["example-bot", "example-bot[bot]"],
  "marker": "<!-- example-review:v1",
  "receipt": { "path": ["review"], "status": "status", "revision": "commit", "completed": "passed" }
}
```

`logins` lists every account name the bot publishes under; GitHub reports some bots with a `[bot]` suffix in one API and without it in another. `receipt.path` is the path to the object holding the fields. A comment by any other account does not count. Verify each field against the bot's real output before relying on it. A bot that does not publish a structured comment cannot be checked this way: make its result a required check instead.

## Exit codes

| Exit | Meaning |
| --- | --- |
| 0 | the check passed, or the merge happened and its commit was read back |
| 2 | invalid arguments |
| 3 | a requirement refused the action; the output names each one |
| 4 | GitHub, the configuration or a response could not be read |

## Things to know

- If a pull request conflicts with its base, GitHub can skip its workflows entirely. Fix the conflict, push, and read the checks on the new head.
- The guard diagnoses a missing or stale bot review; it does not request one. After each push, trigger the bot the way its documentation says and wait for its receipt on the new head.
- The guard runs on your machine. For a guarantee enforced by GitHub itself, also turn on branch protection or a merge queue where the plan allows.
- After five unchanged observations of a pending check, report the exact pending condition and wait for it to change.
- Fetch after a merge before branching again; merging through the GitHub CLI does not move your local remote-tracking branches.

## Upgrading from a version before 0.14.0

Earlier versions read `.github/required-review-bots.json` and always required a Codex review. If that file exists on the base branch and `.peanut-gallery.json` does not, the guard refuses with a message asking you to move its `requiredBots` list into `merge.requiredBots`. Nothing is required by default any more, so copy every bot you still want, including Codex.

To require what the guard required before 0.14.0, a check named `gate` and a completed Codex review, commit this to the base branch as `.peanut-gallery.json`:

```json
{
  "merge": {
    "requiredChecks": ["gate"],
    "requiredBots": [
      {
        "id": "codex",
        "logins": ["chatgpt-codex-connector", "chatgpt-codex-connector[bot]"],
        "marker": "<!-- codex-review-state:v1",
        "receipt": { "path": ["code_review"], "status": "status", "revision": "commit_sha", "completed": "completed" }
      }
    ]
  }
}
```

The setup skill's upgrade mode writes this for you after checking that the project used both.
