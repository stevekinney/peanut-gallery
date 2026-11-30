---
name: setup
description: Use this skill to check Peanut Gallery setup status, install project reviewers, or configure delivery and tracking guardrails.
---

# Setup

Platform and tracker configuration remain proposed and untested. The reviewer installer preserves project-owned definitions and reports the observed result.

## Trigger

For a read-only status request, use [Status](#status) and stop there. Use setup for a new repository, a new delivery platform, or an explicit request to reconcile repository, tracker, and review configuration.

## Inputs

Collect the absolute project root, installed skill directory, and any available repository host, tracker, required checks, protected-branch policy, merge strategy, agent installation targets, and owner-approved settings. Repository and tracker inputs are conditional: reviewer-only setup must work with neither a remote nor a tracker, and Claude-only setup does not need the Codex file installer unless project-scoped Codex roles were explicitly requested. For Codex role installation, resolve the script against this installed skill's directory.

## Status

Use the current project and host. Follow the [read-only status procedure](references/platform-and-hosts.md#read-only-status) and report reviewers, the native model route and merge requirements. Leave files, plugin installation, GitHub, tracker and provider settings untouched. Apply the [capability fallbacks](references/platform-and-hosts.md#capability-fallbacks) when an observation cannot be collected.

## Reviewer preflight

When a workflow needs a required reviewer, follow the [reviewer preflight](references/platform-and-hosts.md#reviewer-preflight). In Codex, offer the bundled installer for missing project definitions. Proceed with the actual gate after the required role is verified in a fresh trusted session. Use the [capability fallbacks](references/platform-and-hosts.md#capability-fallbacks) to keep optional work moving when a tool is missing.

## Procedure

Ignore `/.codex/environments/` before the first commit. Record the owner’s GitHub login, required bots, branch protection and tracker status automation using the [platform reference](references/platform-and-hosts.md).

Use the file tool for writes and directory reads. When a shell listing is necessary, use `command ls` to bypass interactive aliases. Keep unrelated reads out of write commands.

At repository setup, ask the owner in one round to confirm the runtime, package manager, test runner, source folder name (`src` by default), and full top-level layout, even when a brief specifies them. Keep conventional folder names and obtain approval before creating a top-level folder. Reviewer-only installation in an existing repository uses the existing layout.

For Codex project roles, from the installed setup skill directory run exactly `node scripts/install-reviewers.ts <absolute-project-root>`. When the caller needs a machine-readable receipt, run `node scripts/install-reviewers.ts --json <absolute-project-root>` and retain its stdout and process exit status directly. The JSON contains the numeric `exitCode` and diagnostic `output` on success and refusal. Use those observations for the file installation and verify fresh-session discovery separately. The script copies three project-scoped `.codex/agents` roles and must refuse to overwrite a differing existing file. On Claude, do not run this installer unless Codex project roles were explicitly requested: Claude auto-discovers the native roles. Host names are `peanut-gallery:junior-engineer`, `peanut-gallery:stickler`, and `peanut-gallery:visual-reviewer` on Claude, and unqualified `junior-engineer`, `stickler`, and `visual-reviewer` on Codex.

If project instructions are explicitly requested, inspect the repository's existing shared instruction files first. Merge the [worker charter](../delivery/references/worker-charter.md) into the existing canonical file and reference it from the other host's file, preserving local content; read both files back and verify each named path exists and its stated role matches the current layout. A reviewer-only install makes no implicit project edits beyond the requested role files.

Apply only approved repository settings: pull-request-only main, required checks, resolved review threads, merge queue if supported, branch deletion, secret scanning, and the risk check. Skip repository settings when no remote or host is in scope. Configure tracker fields and platform resources only when the owner supplied the target and the operation is idempotent; skip them when no tracker is available. Read every mutation back. Do not install default hooks.

For platform or tracker work, load the [setup reference](references/platform-and-hosts.md#repository-and-tracker). For shared definitions or ambiguous reviewer discovery, use its [host checks](references/platform-and-hosts.md#host-checks).

Use the installer receipt or inspect the destination contents and file mode to settle preservation questions. For an ambiguous proposed change, use the [optional next-action screen](../planning/SKILL.md#next-action-screen).

## Output

Return an installation receipt with project root, installed role paths, source skill revision, non-overwrite results, platform settings observed, tracker settings observed, and any unconfigured item with its exact reason.

## Verification

For Claude, inspect the project's enabled plugin and run `claude plugin details peanut-gallery@lostgradient` to check its three native agents. For Codex, compare each installed TOML with the bundled source and start a fresh trusted session to verify the reviewer names are available. For requested platform changes, inspect the effective branch rules and required checks. Verify exit codes and retain the receipt.

## Stop

Stop on a missing script, unsupported flag, non-absolute root, differing destination file, unauthenticated platform, unconfirmed repository intake, unapproved top-level layout, ambiguous owner setting, or any requested mutation that cannot be read back. A missing remote or tracker is not a blocker when the requested scope is reviewer-only. Do not overwrite, guess, add hooks, or report a setting from intent rather than a read-back response.

## Replay case

Control: a Claude-only reviewer install with a local repository and no remote or tracker installs the native roles, makes no Codex project files, and reports the skipped integrations. Pass requires the exact role inventory and zero platform mutations. The Codex preflight variant has a missing role and an existing project override. Offer installation and keep the gate pending. After approval, add the missing files, preserve the override and verify the required roles in a fresh trusted session before dispatching review.
