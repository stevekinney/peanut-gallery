# Guarded GitHub merges

Use the repository’s guard if it enforces the same conditions. The bundled script needs Node.js 24 or newer, authenticated GitHub CLI, an open pull request targeting `main`, and permission to squash merge. Set up a required GitHub Actions job named `gate` that succeeds only after the repository’s required PR jobs succeed. An empty check list is a failure to establish CI. If the pull request conflicts with `main`, GitHub can skip its `pull_request` workflow entirely. Fix the conflict, push, and verify checks on the new head. Fetch after a merge before branching again because `gh pr merge` does not advance remote-tracking refs.

From the installed delivery skill directory, inspect the live gate and then confirm it again after a brief pause before merging:

```sh
node scripts/merge-guard.ts --check owner/repository 123
node scripts/merge-guard.ts --merge owner/repository 123
```

The script checks the latest GitHub Actions `gate` run on the head, all review thread pages, the base and head ancestry, and the newest Codex review state marker from the connector. The bot login is `chatgpt-codex-connector` in GraphQL and has a `[bot]` suffix in REST. The marker starts with `<!-- codex-review-state:v1` and its `code_review` object must report `status: "completed"` and the exact `commit_sha`. Other authors cannot supply the receipt. An unprotected branch can report `CLEAN` even when stale, so the guard also requires the compare API’s `behind_by` to be zero. It re-reads the head and base immediately before calling `gh pr merge --match-head-commit`. GitHub enforces the head match. For a server-side guarantee on the base and conversation state at merge time, use protection or a merge queue where supported.

Check mode is read-only. Merge mode repeats the checks before writing. Exit 0 means the selected action succeeded, 2 means invalid arguments, 3 means a gate refused or GitHub has yet to report a merge, and 4 means provider or response failure. A merge receipt includes the merge commit read back from GitHub.

After five unchanged status observations, report the exact pending condition and wait for a completion signal. If Codex skipped a push, request review with an `@codex review` comment on the pull request and wait for the completed marker on the current head. A missing CI run requires diagnosis even if the bot has responded.
