---
name: setup
description: Check what Peanut Gallery can do in this project, write its configuration file, install the Codex reviewer definitions, bring a project forward from an earlier version, or apply repository and tracker guardrails. Writes files and can change repository settings, so it runs only when a person invokes it.
argument-hint: "[status | configure | reviewers | upgrade | guardrails]"
disable-model-invocation: true
---

# Setup

Setup makes a project ready for the other skills. Most projects need little: the reviewers ship with the plugin in Claude Code, and every configuration field has a default.

Script paths below are relative to this skill's directory (`${CLAUDE_SKILL_DIR}` in Claude Code). The scripts need Node.js 24 or newer.

## Trigger

A person invokes this skill for one of five things:

- **status**: report what is available and what a merge requires. Read-only.
- **configure**: create or update `.peanut-gallery.json`.
- **reviewers**: install the reviewer definitions for Codex.
- **upgrade**: bring a project that used an earlier version forward, after the plugin itself has been updated.
- **guardrails**: apply repository or tracker settings the owner approved.

With no argument, run status and offer the others where status shows a gap. Offer upgrade when status's `leftovers` show a retired or earlier-version reviewer file, a legacy bots file, or no configuration file in a project that already has reviewer files.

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

### Upgrade

Updating the plugin does not change a project. This mode does, one step at a time, and it never discards a project's own edits without asking. Start from `node scripts/status.ts <owner/repository>` and read its `leftovers`.

First, settle what a merge requires. Before 0.14.0 the merge guard always required a check named `gate` and a completed Codex review; now it requires only what `.peanut-gallery.json` lists, and by default every check on the head and no review bot. Skip this step when `leftovers.configurationFile` is true.

- Look at the last few merged pull requests: does a check named `gate` run on them, and does the Codex review bot post its state comment? The old guard could only ever have passed where both are true.
- If `leftovers.legacyBotsFile` is true, read `.github/required-review-bots.json`. Its `requiredBots` list moves unchanged into `merge.requiredBots`.
- Ask the owner one question, with keeping what the old guard required as the recommended answer when the project shows it was in use, and the new defaults as the other. Name exactly what each option would require. Where neither the check nor the bot appears on recent pull requests, do not ask: say that the defaults apply and why.
- Write the file as in [Configure](#configure), using the file in [the guard's upgrade note](../delivery/references/guarded-merge.md#upgrading-from-a-version-before-0140) when both are kept, or the part of it that applies. Delete the legacy bots file in the same change, and tell the owner both must reach the base branch before the guard uses them.

Then bring the Codex reviewer files forward. Skip this step when every entry in `leftovers.codexReviewers` is `missing` or `current`.

```sh
node scripts/install-reviewers.ts --json --upgrade <absolute-project-root>
```

It replaces a definition only when the project's file is byte-for-byte one an earlier version shipped, removes a retired reviewer's file on the same condition, and installs any that are missing. Every other file is kept and listed as a preserved override. For each preserved file, show the owner how it differs from the bundled definition in `reviewers/`, and ask whether to keep it or take the new one. To take the new one, delete the file and run the command again. For a retired reviewer's file the choice is to keep it as the project's own agent or delete it.

Last, look for names that changed. Search the project's instruction files, scripts and workflows for each name that changed: the `codex` skill, the `visual-reviewer` agent, `verify-layout.ts`, `apply-plan.ts`, `PEANUT_GALLERY_PUSH_REPOSITORY`, `PEANUT_GALLERY_OWNER_LOGIN` and `PEANUT_GALLERY_CHROMIUM`. Search too for the plugin's ID in a marketplace it no longer installs from, `peanut-gallery@lostgradient`: a project that enables the plugin for its collaborators names the ID in `.claude/settings.json` and `.codex/config.toml`, and an entry for the old ID enables nothing. The current ID is `peanut-gallery@stevekinney`. Report each hit with its replacement, and edit only what the owner approves.

Finish by running status again and confirming `leftovers` shows a configuration file where one was written, no legacy bots file, and no `earlier-version` reviewer file.

### Guardrails

Apply only settings the owner approved, and read each one back: pull requests required for the base branch, required checks, resolved review threads, automatic branch deletion, secret scanning. Where the provider refuses a setting, record its response. See the [repository](references/platform-and-hosts.md#repository) and [tracker](references/platform-and-hosts.md#tracker) notes. Do not install hooks.

If the owner asks for project instructions, read the repository's existing instruction files first, merge the [worker charter](../delivery/references/worker-charter.md) into the main one, and point the other host's file at it. Keep local content, and check that every path the instructions name exists.

## Output

Return a receipt: the project root, the configuration written, the reviewer files installed or preserved, each setting observed, and every item left unconfigured with its reason.

## Verification

In Claude Code, `claude plugin details peanut-gallery@<marketplace>` lists the plugin's skills and agents. In Codex, compare each installed definition with the bundled one and confirm a fresh session lists the reviewers. For a repository setting, read the effective rule back from the provider. Judge commands by exit code.

## Stop

Stop on a root that is not absolute, a destination file that differs, a provider that is not signed in, an ambiguous owner setting, or a change that cannot be read back. A missing remote or tracker is not a blocker when the request does not need one. Never overwrite a project's own definition, guess a setting, or report a setting from intent rather than from a read-back.
