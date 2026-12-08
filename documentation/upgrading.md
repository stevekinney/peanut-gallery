# Upgrading

After updating the plugin, run the setup skill's upgrade mode in each project that used an earlier version: `/peanut-gallery:setup upgrade` in Claude Code, or ask for the setup skill's upgrade in Codex. It offers to keep the merge requirements the old guard had, replaces Codex reviewer files that are unedited copies of an earlier version, and reports the renamed skills, scripts and variables your project still mentions. It asks before changing anything a project has edited. The sections below describe each change, for doing the same by hand.

## To 0.16.1

Nothing breaks. The setup skill's upgrade mode now also looks for the plugin's old marketplace ID, `peanut-gallery@lostgradient`, in a project's `.claude/settings.json` and `.codex/config.toml`, where it enables nothing since the marketplace was renamed.

## To 0.16.0

Nothing breaks. `setup` gains the upgrade mode above; `install-reviewers.ts` gains `--upgrade`; and `status.ts` adds a `leftovers` field to its output, which automation that compares the whole output must allow for.

## To 0.15.0

`verify-layout.ts` is removed from the `design` skill. Loupe 0.8.0 measures the same two layouts on the rendered page: a label that breaks in the middle of a word (UI-274) and a column so narrow it holds one word a line (UI-275). Both are in Loupe's `type` area.

- Update Loupe to 0.8.0 or later, then capture the page with Loupe's `ui-verify` and `--category type`. Loupe finds the labels itself, so the `--row`, `--label` and `--prose` selectors and the `data-layout-*` attributes are no longer needed.
- Remove any call to `verify-layout.ts` from your own automation. The plugin no longer reads the `PEANUT_GALLERY_CHROMIUM` environment variable.
- The script's copy-control check (`--copy-button` and `--copy-value`) has no replacement. Cover a copy control with your project's own browser test.
- Without Loupe, a design row about wrapping is reported as unverified unless your project's own browser tests measure it.

## To 0.14.0

This release removes everything that was specific to one person's setup, hands interface review to Loupe, and adds a `review` skill. Several names and defaults changed. Work through the sections that apply to you.

### If you use the merge guard

The guard used to require three things that were never configurable: a check named `gate`, a completed Codex review, and a base branch named `main`. All three are now settings, with neutral defaults.

| Before | Now |
| --- | --- |
| A check named `gate` had to pass | Every check on the head must pass, and at least one must exist. Name specific checks in `merge.requiredChecks` |
| A Codex review was always required | No bot is required unless listed in `merge.requiredBots` |
| Pull requests had to target `main` | They must target the repository's default branch, or `baseBranch` |
| Always squash | `merge.method`: `squash`, `merge` or `rebase` |
| Bots listed in `.github/required-review-bots.json` | Bots listed in `.peanut-gallery.json` |

To stay as close as possible to the old behavior, commit this to the base branch as `.peanut-gallery.json`:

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

Two differences remain. The old guard accepted `gate` only from GitHub Actions and only with a conclusion of success; the new one matches a required check by name from any app and also accepts neutral and skipped, as GitHub's own required checks do.

If `.github/required-review-bots.json` exists on the base branch and `.peanut-gallery.json` does not, the guard refuses to run and tells you to move the list. This is deliberate: silently dropping a review requirement would be worse than stopping. Move the `requiredBots` list into `merge.requiredBots`, add the Codex entry above if you still want it, and delete the old file. Once `.peanut-gallery.json` exists the old file is ignored, so leaving it behind does nothing but mislead.

The guard's refusal tags changed to match: `[check-missing]`, `[check-not-finished:<name>]`, `[check-not-successful:<name>]`, `[bot-missing:<id>]`, `[bot-malformed:<id>]`, `[bot-not-completed:<id>]` and `[bot-of-other-commit:<id>]`.

### If you use the push identity check

`check-push-identity.ts` no longer takes a repository argument or reads `PEANUT_GALLERY_PUSH_REPOSITORY` and `PEANUT_GALLERY_OWNER_LOGIN`. It reads the repository from the `origin` remote and the account from the signed-in GitHub CLI. Remove those variables from your environment. SSH remotes, which it used to refuse, now work. To require one specific account, pass `--login <name>`.

### If you use planning with a tracker

Planning no longer assumes Linear. It follows a written procedure through whatever tracker connection the session has.

- The Linear script was renamed from `apply-plan.ts` to `apply-linear-plan.ts`, and its reference from `plan-apply.md` to `linear-plan-apply.md`. It is now clearly optional.
- It reads the API key from `LINEAR_API_KEY`. It no longer expects a wrapper command to supply credentials.
- A packet may set `states.backlogName` and `states.readyName` when your team's states are not called Backlog and Ready.

The draft checker changed too:

- `--main-reference` is now `--base-reference`, and its default is the configured or default branch rather than `origin/main`.
- It no longer has label rules for particular teams built in. To require labels, describe them in `tracker.labelGroups`. With nothing configured, no label is required.

### If you used the visual reviewer or the bundled design rules

These were removed because the Loupe plugin does the same job, and does it with a real browser.

| Removed | Use instead |
| --- | --- |
| The `visual-reviewer` agent | Loupe's `ui-reviewer` agent |
| `design-rules.md`, the house interface rules | Loupe's `ui-rules`, and your project's own `ui.rules.md` for house preferences. The old file is in this repository's history at the `v0.13.1` tag if you want to copy rules from it |
| The workshop replay script and the review fixtures | Loupe's `ui-verify` |

Install Loupe alongside Peanut Gallery. In a Codex project, delete `.codex/agents/visual-reviewer.toml`; nothing uses it any more. Without Loupe, interface rows are reported as unverified unless your project has its own browser tests. See [Using Peanut Gallery with Loupe](loupe.md).

### If you invoke skills by name

- The `codex` skill is now `second-opinion`. It no longer assumes either host or names a model; it uses a fresh subagent, or the other host's command-line tool when one is installed.
- `delivery` and `setup` no longer load on their own. Invoke them: `/peanut-gallery:delivery` and `/peanut-gallery:setup` in Claude Code, or ask for them by name in Codex. They push, merge and change settings, so a person should start them.
- `review` is new, as is the Claude Code workflow `/peanut-gallery:review-change`.

### If you installed the Codex reviewers

There are now two reviewer definitions, not three, and on both hosts they no longer name a model: they use the session's model at a set reasoning effort. In Claude Code they previously asked for Opus. Running the installer again reports your existing files as differing and leaves them alone. To take the new definitions, run the installer with `--upgrade`, which replaces the files an earlier version installed if you never edited them and removes `visual-reviewer.toml` on the same condition. For a file you did edit, delete it and run the installer again.

### If you call the scripts from your own automation

- `typed-judgments.ts` takes its model from `models.<host>` in the configuration instead of a built-in model name. Its receipt has a `host` field where it had `provider`, and a specific `reason` when no answer was available.
- `status.ts` reports `guard.method`, `guard.requiredChecks` and `guard.requiredBots` under `merge`, and uses the repository's default branch.
- `install-reviewers.ts` accepts `--json` and `--missing-only` in either order, and its receipt text changed: it now reads "Installed …; 2 reviewer definitions are present in …".
- `verify-layout.ts` now finds a browser on Linux and Windows as well as macOS. `PEANUT_GALLERY_CHROMIUM` still overrides the search.

## From 0.1.0

The original release was published as `peanut-gallery-plugins`. After installing from the current marketplace, remove the old plugin:

```sh
claude plugin uninstall peanut-gallery@peanut-gallery-plugins --scope project
```

```sh
codex plugin remove peanut-gallery@peanut-gallery-plugins
```

If you installed `peanut-gallery@lostgradient`, follow the marketplace's [migration guide](https://github.com/stevekinney/agent-plugins#move-an-existing-installation).
