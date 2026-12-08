# Writing a plan to the tracker

This procedure works with any tracker the session can reach: a connector, a command-line tool such as `gh issue`, or an API. Only the coordinator writes. The tracker's own terms differ, so map them once before you start and record the mapping beside the drafts:

| This procedure says | Examples in a tracker |
| --- | --- |
| backlog state, ready state | workflow states, board columns, or labels. `.peanut-gallery.json` names them under `tracker.states`; the defaults are `Backlog` and `Ready`. |
| project and milestone | a project or epic and its milestones, or one milestone per phase |
| dependency link | a native "blocked by" relation; use the tracker's own link, not a sentence in the description |
| identifier | the key the tracker assigns, such as `DEMO-12` or `#12` |

If the tracker has no equivalent for a row, say so in the preview and agree a substitute with the owner before writing.

## Before writing

- Give every new issue a provisional key in its draft, in the form `PREFIX-P1`, and use that key wherever one draft refers to another. The prefix is the tracker's team or project key; for a tracker without one, choose a short uppercase prefix and keep it for the whole plan.
- Record the last update time of every existing item the plan will change.
- Show the owner one preview of the whole plan: project, milestones, issues, dependency links, and which issues will be marked ready. Wait for approval.

## Write in dependency order

Write the project, then its milestones, then the issues, then the dependency links. For each item:

- search the tracker for an existing item with the same title in the same scope. A match you did not expect is an ambiguity: stop and ask, never adopt or overwrite it;
- re-read an existing item immediately before editing it, and stop if it changed since you recorded it;
- create every new issue in the backlog state;
- read the item back after the write and compare it with the draft, including its `Anchor:` line, which delivery depends on;
- save the provisional-key-to-identifier map to a file in the `planning/` folder after each issue, so an interrupted run can resume without creating duplicates.

## After the identifiers exist

Replace every provisional key in every description and dependency link with the identifier the tracker assigned, and read each rewritten body back. Then move an issue to the ready state only when the owner approved it and both readiness gates passed for the exact text you wrote. A dependent issue stays in the backlog while its prerequisite is open.

On resume, reconcile the saved map with what the tracker holds before retrying any write.
