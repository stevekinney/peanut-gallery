---
name: setup
description: Check what Peanut Gallery can do in this project, write its configuration file, install the Codex reviewer definitions, or apply repository and tracker guardrails. Writes files and can change repository settings, so it runs only when a person invokes it.
argument-hint: "[status | configure | reviewers | guardrails]"
disable-model-invocation: true
---

# Setup

Setup makes a project ready for the other skills. Most projects need little: the reviewers ship with the plugin in Claude Code, and every configuration field has a default.

Script paths below are relative to this skill's directory (`${CLAUDE_SKILL_DIR}` in Claude Code). The scripts need Node.js 24 or newer.

## Trigger

A person invokes this skill for one of four things:

- **status**: report what is available and what a merge requires. Read-only.
- **configure**: create or update `.peanut-gallery.json`.
- **reviewers**: install the reviewer definitions for Codex.
- **guardrails**: apply repository or tracker settings the owner approved.

With no argument, run status and offer the others where status shows a gap.

## Inputs

Collect the absolute project root and, where they exist, the repository host, the tracker, the required checks, the branch rules and the merge method. Setup must work with no remote and no tracker; skip what does not apply and say so.

## Procedure

### Status

Follow the [read-only status procedure](references/platform-and-hosts.md#read-only-status). Report the reviewers, whether Loupe is available, the merge requirements and the small model. Change nothing.

### Configure

Read the existing `.peanut-gallery.json` if there is one. Work out what you can before asking: the default branch from the remote, the checks from recent pull requests, the tracker's state names from its connector. Then ask the owner, in one round, only about what differs from the [defaults](references/platform-and-hosts.md#project-configuration):

- the checks a merge requires, if not every check;
- any review bot whose result a merge requires;
- the merge method, if not squash;
- the tracker's names for its backlog and ready states;
- any label group a ready issue must carry.

Write only the fields that differ from a default. Confirm the file loads by running `node scripts/status.ts` and reading its `configuration` output; an invalid file is reported with the offending key. Tell the owner the file must be committed to the base branch before the merge guard uses it.

Add `/planning/` to the root `.gitignore` if planning drafts will be kept in the project.

### Reviewers

Claude Code loads the plugin's two reviewers itself: `peanut-gallery:junior-engineer` and `peanut-gallery:stickler`. Nothing needs installing.

Codex plugins cannot ship agents, so for Codex, copy the definitions into the project:

```sh
node scripts/install-reviewers.ts --json <absolute-project-root>
```

It writes `junior-engineer.toml` and `stickler.toml` to `.codex/agents/`. It never overwrites a file that differs: it keeps the project's version and reports it. Add `--missing-only` to add absent files without treating a differing one as a failure. Keep the JSON receipt, which carries the exit code and the message. Then start a fresh trusted Codex session and confirm it lists both reviewers.

### Guardrails

Apply only settings the owner approved, and read each one back: pull requests required for the base branch, required checks, resolved review threads, automatic branch deletion, secret scanning. Where the provider refuses a setting, record its response. See the [repository](references/platform-and-hosts.md#repository) and [tracker](references/platform-and-hosts.md#tracker) notes. Do not install hooks.

If the owner asks for project instructions, read the repository's existing instruction files first, merge the [worker charter](../delivery/references/worker-charter.md) into the main one, and point the other host's file at it. Keep local content, and check that every path the instructions name exists.

## Output

Return a receipt: the project root, the configuration written, the reviewer files installed or preserved, each setting observed, and every item left unconfigured with its reason.

## Verification

In Claude Code, `claude plugin details peanut-gallery@<marketplace>` lists the plugin's skills and agents. In Codex, compare each installed definition with the bundled one and confirm a fresh session lists the reviewers. For a repository setting, read the effective rule back from the provider. Judge commands by exit code.

## Stop

Stop on a root that is not absolute, a destination file that differs, a provider that is not signed in, an ambiguous owner setting, or a change that cannot be read back. A missing remote or tracker is not a blocker when the request does not need one. Never overwrite a project's own definition, guess a setting, or report a setting from intent rather than from a read-back.
