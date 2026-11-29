# Guarded GitHub merges

Use the repository’s guard if it enforces the same conditions. The bundled script needs Node.js 24 or newer, authenticated GitHub CLI, an open pull request targeting `main`, and permission to squash merge. Set up a required GitHub Actions job named `gate` that succeeds only after the repository’s required PR jobs succeed. An empty check list is a failure to establish CI. If the pull request conflicts with `main`, GitHub can skip its `pull_request` workflow entirely. Fix the conflict, push, and verify checks on the new head. Fetch after a merge before branching again because `gh pr merge` does not advance remote-tracking refs.

From the installed delivery skill directory, inspect the live gate and then confirm it again after a brief pause before merging:

```sh
node scripts/merge-guard.ts --check owner/repository 123
node scripts/merge-guard.ts --merge owner/repository 123
```

The script checks the latest GitHub Actions `gate` run on the head, all review thread pages, the base and head ancestry, and every entry in its required bot roster. The command-line entry point reads the approved roster from the base. Codex is required in every roster. Additional entries use the same immutable shape: an identifier, allowed GitHub logins, a marker prefix, and a JSON receipt path with a completed status and exact revision field. Each entry is checked independently against the newest matching PR comment. Configured bots are mandatory—there is no skip or warning-only state. A missing, malformed, non-completed or stale receipt, malformed roster, or inaccessible repository refuses the action; a receipt from another author does not satisfy it. The Codex login is `chatgpt-codex-connector` in GraphQL and has a `[bot]` suffix in REST. Its marker starts with `<!-- codex-review-state:v1` and its `code_review` object must report `status: "completed"` and the exact `commit_sha`. An unprotected branch can report `CLEAN` even when stale, so the guard also requires the compare API’s `behind_by` to be zero. It re-reads the head and base immediately before calling `gh pr merge --match-head-commit`. GitHub enforces the head match. For a server-side guarantee on the base and conversation state at merge time, use protection or a merge queue where supported.

During setup, inventory the required integrations with the owner. For each one, verify the publishing account, receipt fields and completion value against its actual output. The bundled guard reads structured PR comments. If a required bot uses an unsupported receipt format, hold merging until a guard can verify it.

When `.github/required-review-bots.json` exists on the target repository’s base commit, the guard reads that exact blob through the Git Trees and Blobs APIs. A missing path means Codex-only; an inaccessible, truncated or malformed response is a provider failure. The policy must have this shape (and must repeat the unchanged Codex entry):

```json
{
  "requiredBots": [
    {
      "id": "codex",
      "logins": ["chatgpt-codex-connector", "chatgpt-codex-connector[bot]"],
      "marker": "<!-- codex-review-state:v1",
      "receipt": { "path": ["code_review"], "status": "status", "revision": "commit_sha", "completed": "completed" }
    },
    {
      "id": "stickler",
      "logins": ["stickler[bot]"],
      "marker": "<!-- stickler-review:v1",
      "receipt": { "path": ["review"], "status": "status", "revision": "commit", "completed": "passed" }
    }
  ]
}
```

Check mode is read-only. Merge mode repeats the checks before writing. Exit 0 means the selected action succeeded, 2 means invalid arguments, 3 means a gate refused or GitHub has yet to report a merge, and 4 means provider or response failure. A merge receipt includes the merge commit read back from GitHub.

After five unchanged status observations, report the exact pending condition and wait for a completion signal. After each push, re-request every bot that only reviews automatically on opening. Use its documented trigger before invoking the guard. The guard diagnoses stale or absent review; it does not request review itself. For Codex, request review with an `@codex review` comment on the pull request and wait for the completed marker on the current head. A missing CI run requires diagnosis even if the bot has responded.
