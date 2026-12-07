# Setup reference

Provider behavior changes and differs by plan. Read the actual configuration and read every setting back from the target rather than trusting this page.

## Project configuration

`.peanut-gallery.json` at the project root holds everything about a project that the scripts cannot work out for themselves. Every field is optional, and a project that needs none of them needs no file. An unknown key is an error, so a misspelling is caught rather than ignored.

```json
{
  "baseBranch": "main",
  "merge": {
    "method": "squash",
    "requiredChecks": ["build", "test"],
    "requiredBots": []
  },
  "tracker": {
    "states": { "backlog": "Backlog", "ready": "Ready" },
    "labelGroups": {
      "Type": { "required": true, "values": ["Feature", "Defect", "Chore"] }
    }
  },
  "models": {
    "claude": { "model": "haiku", "effort": "low" },
    "codex": { "effort": "low" }
  }
}
```

| Field | Default | Used by |
| --- | --- | --- |
| `baseBranch` | the remote's default branch | the draft checker, the merge guard, status |
| `merge.method` | `squash` | the merge guard |
| `merge.requiredChecks` | every check on the head, and at least one | the merge guard |
| `merge.requiredBots` | none | the merge guard; see [guarded merges](../../delivery/references/guarded-merge.md#required-review-bots) |
| `tracker.states` | `Backlog`, `Ready` | planning and delivery, as the names to use in the tracker |
| `tracker.labelGroups` | none | the draft checker: a required group needs exactly one `Group/value` label; `values` restricts the choices |
| `models.claude`, `models.codex` | `haiku` at low effort; the session's model at low effort | typed judgments and bounded workers |

The merge guard reads the file from the base branch's commit. Everything else reads it from the working tree. Commit it so both agree.

## Repository

- Agents should push as an account that can write to the repository and nothing more. A fine-grained token limited to one repository's contents and pull requests is enough; keep administration, secrets and deployment for a person. The [push identity check](../../delivery/SKILL.md#check-who-is-pushing) confirms which account a push will use.
- Record the effective protection of the base branch. Where the provider or plan cannot enforce a rule (some plans refuse branch protection, rulesets or merge queues on private repositories), record the provider's response and rely on the [merge guard](../../delivery/references/guarded-merge.md) by convention.
- GitHub cannot record an approving review from a pull request's own author. For a self-authored pull request, record the owner's explicit approval in the pull request and say that the host does not enforce it.
- Ignore local planning drafts with `/planning/` in the root `.gitignore`. The leading slash matters: an unanchored `planning/` also matches nested folders of that name. Check with `git check-ignore --no-index -- <path>`; exit 1 means Git can see the path.
- Ignore `/.codex/environments/` before the first commit if Codex is used. It can hold credentials in plain text.

## Tracker

- Only the coordinator moves issues. Many trackers can move an issue automatically when a branch or pull request mentions it, which marks work done at merge, before its delivery boundary is observed. During setup, with the owner's approval, turn those status automations off and keep the links. Read the setting back, and confirm the behavior with a real pull request before relying on it.
- Confirm that the tracker's duplicate and canceled states are terminal, and that a duplicate links to the issue it duplicates.
- Read the label scopes before creating labels. Some trackers do not allow a team label to share a name with a workspace label.

## Read-only status

Status reports and changes nothing.

- **Reviewers**: look at the current session's agent list for `peanut-gallery:junior-engineer` and `peanut-gallery:stickler` in Claude Code, or `junior-engineer` and `stickler` in Codex. Report each as available when the session advertises it, missing when a verified list lacks it, and unverified when the session cannot show its list. A definition on disk does not prove the session loaded it. In Codex, report a project definition that differs from the bundled one as an override. Do not launch a reviewer to test it.
- **Loupe**: report whether the `loupe` plugin's skills and its `ui-reviewer` agent are available. Without them, interface rows are reported unverified unless the project supplies its own browser checks.
- **Merge requirements**: identify the GitHub repository from the `origin` remote or the owner. Run `node scripts/status.ts owner/repository` from the setup skill's directory; omit the argument when there is no GitHub repository. It prints the effective configuration, the base branch, the guard's requirements, and GitHub's own rules where they can be read. A field GitHub would not return is reported as unverified, never guessed.
- **Small model**: report `boundedModels` from the same output. Status does not make a model call, so sign-in and model access remain unverified until a real run.

## Reviewer preflight

Check availability before work reaches a review it requires. Availability lets the review run; it is not the review.

- Use the current session's agent list. A file on disk or a generic agent with a similar name is not enough. In Claude Code, use the plugin's namespaced agent. If it is missing, check that Peanut Gallery is enabled and start a fresh session. The Codex installer does nothing for Claude Code.
- In Codex, plugins cannot ship agents, so the reviewers are project files in `.codex/agents/`. If a required one is missing, offer to install it from the setup skill's directory with `node scripts/install-reviewers.ts --json --missing-only <absolute-project-root>`. Say which folder it writes to and that it only adds missing files. Wait for approval unless setup was already authorized. A project file that differs from the bundled one is kept and reported.
- After installing, start a fresh trusted Codex session in the same project and confirm it lists the reviewers. If that cannot be confirmed, say so and hold the review. A declined or failed install never lets another model stand in for a required reviewer.
- Run Codex reviewers from a read-only session, because Codex subagents inherit the parent's sandbox. From the command line, use `codex --ask-for-approval never exec --sandbox read-only`. If no read-only session is possible, hold the review.

## Capability fallbacks

- **A small-model or command-line route is missing**: the coordinator does the read itself, or reports the missing capability. Required reviewers stay in place.
- **Node.js 24 is missing**: use an equivalent check the repository already has. Otherwise keep the input and hold the dependent step.
- **No tracker connection**: produce local drafts or a provisional schedule from what was supplied. Do not claim, change a state, or treat an unknown dependency as clear.
- **No verified Git root or revision**: keep work at the draft or local-evidence stage.
- **GitHub CLI is missing or signed out**: read state through another authorized GitHub connection and label unknown policy unverified. Do not push when the pushing account cannot be verified. Hold a merge until the guard, or an approved equivalent, has checked the exact head and base.
- **Loupe or a browser is missing**: use the project's own browser checks if they capture the same page, state and width. Otherwise report each affected design row as unverified. A file that merely exists is not an observation.

## Host checks

- Keep one source for each reviewer. The Codex definitions in `reviewers/` are generated from the plugin's agent files; do not edit them by hand.
- A project's own agent definition takes precedence over a same-named user-level one in both hosts. To confirm which body a session loaded, ask for a fact only one of them contains, with tools disabled, in a fresh session.
- Codex truncates project instructions beyond `project_doc_max_bytes` (32,768 bytes by default). Watch for its warning, and keep decisive rules inside the limit.
- For an isolated Codex run, pass `--ignore-user-config`, and feed the prompt from a file or close standard input with `< /dev/null`.
