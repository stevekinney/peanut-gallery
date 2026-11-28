# Setup reference

These observations come from one setup and its host probes. Read the actual configuration and verify the settings on the target.

## Repository and tracker

- On a private personal repository on GitHub Free, one setup observed HTTP 403 for branch protection and rulesets, HTTP 422 for secret scanning, and no merge queue. Dependabot alerts, automatic branch deletion and squash-only merging worked. Required code-owner approval needs a reviewer identity distinct from the pull request author.
- Use the package manager’s native setting for an approved supply-chain waiting period. Set npm’s [`min-release-age`](https://docs.npmjs.com/cli/using-npm/config/#min-release-age) in `.npmrc` in days, or Bun’s [`minimumReleaseAge`](https://bun.com/docs/runtime/bunfig#install-minimumreleaseage) under `[install]` in `bunfig.toml` in seconds. Verify the setting with the installed version.
- Ignore local planning drafts with `/planning/` in the root `.gitignore`. An unanchored `planning/` also matches a nested planning skill. Ignore the repository-local Codex environment directory with `/.codex/environments/` if the host uses it. It can hold plaintext credentials. Check prospective generated paths with `git check-ignore --no-index -- <path>`. Exit 1 means the path is visible to Git. Committed files use repository-relative paths and source titles.
- Linear create mutations accept caller-supplied version 4 UUIDs. Generate once and retain the ID in the draft for an idempotent retry. Typed GraphQL variables for an `ID!` argument must be `ID!`; a `String!` variable can yield a bare HTTP 400. Keep Linear introspection queries alias-free and inspect response bodies on failures.
- A Linear team label cannot share a workspace label’s name, even when the workspace label is retired. Renaming releases the name. Read both label scopes before a change and preserve existing assignments.
- A branch containing a Linear issue key can link its pull request automatically. Per-team `gitAutomationStates` can move an issue to In Review on opening and Done on merge before delivery evidence exists. Inspect these rules during setup. Where the owner approves evidence-based transitions, remove conflicting defaults and read back the result. In the observed setup, deletion disabled them and preserved links. Default rules require a status and cannot be set to “No action.” Sub-team fallback to parent rules remains unconfirmed. Verify actual behavior with a pull request before relying on it.

## Host checks

- Share one skill source. Generate only host-specific material, such as Codex’s TOML reviewer definitions. After restructuring, check every path named in the instructions for existence and confirm that its stated role matches the current source or output.
- In one trusted repository, Claude Code 2.1.332 and codex-cli 0.171.0 loaded the repository’s reviewer body over the same-named user definition. Claude’s Agent listing still showed the user-level description. Test with a fact unique to one body, such as the pass line or an output limit. A request for the first instruction can return a host preamble.
- Ask for the fact with all tools disabled where possible. Credit the result only with `tool_uses: 0` in Claude Code or a Codex `exec --json` event stream with no reviewer tool calls, command or file events. Inspect a fresh trusted session after changing a definition.
- A Codex run with 43,067 bytes of combined instructions warned that it was over the `project_doc_max_bytes` limit of 32,768 bytes. Count the loaded layers in bytes and check the run’s warning stream because the project file can be truncated. Use `--ignore-user-config` explicitly for isolated runs. Feed stdin from a finite prompt file, or close it with `< /dev/null` when the prompt is an argument.

Evidence comes from “Agent precedence,” “Setup log,” and “Agentic Engineering Research and Evidence.”
