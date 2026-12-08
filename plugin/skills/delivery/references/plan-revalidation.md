# Check the plan against what changed

A plan was true of one commit: the `Anchor:` line in the issue's Current behavior section. The base branch has usually moved since. Before building, find out whether it moved under the plan.

Fetch the base branch, then list what changed between the anchor and the current base in the places the plan depends on: every path under Files, and every path its Current behavior and Decisions cite.

```sh
git diff --stat --find-renames <anchor>..origin/<base-branch> -- <paths>
```

```sh
git log --oneline <anchor>..origin/<base-branch> -- <paths>
```

If the anchor is missing from the issue, or is not an ancestor of the base (`git merge-base --is-ancestor <anchor> origin/<base-branch>` exits nonzero), treat every claim as unchecked and re-read the cited code.

If nothing the plan cites changed, the plan stands. Record in the checkpoint that it was revalidated at the current base commit, and build.

Otherwise read the diff, not only its summary, and sort each part of the plan:

- **unaffected**: the change does not touch what this part relies on;
- **still true**: the code changed but the claim, criterion or decision holds. A moved file or renamed symbol with the same behavior belongs here: correct the reference and say so;
- **needs revisiting**: a claim about current behavior is now false, a criterion is already met or can no longer be met as written, a decision assumed an interface that changed, a file the plan would create now exists, or a prerequisite landed in a different shape than the plan expected.

Also look once outside the cited paths for a new caller or consumer of anything the issue changes, since the plan could not have listed it.

Settle what the code settles yourself. Bring each part that needs revisiting to the owner with the host's question tool (`AskUserQuestion` in Claude Code): one question per part, naming the commit that changed things and what it changed; two to four options, such as keeping the criterion and adapting the approach, amending the criterion, dropping the part, or returning the issue for a new plan; the recommended option first and marked as recommended, with the reason in its description. Ask at most four questions in a round. Do not start building a part that has an open question; parts that are unaffected can proceed if they stand alone.

In a run with no one to ask, do not guess: release the claim, return the issue to the backlog, and record the questions and your recommendations on it.

After the answers, the coordinator updates the issue in the tracker: the amended text, the corrected references, and a new `Anchor:` set to the base commit just checked. Add a comment listing what changed and why. If an acceptance criterion changed, the issue passes the [readiness gates](../../planning/SKILL.md#gate-a-draft-before-it-is-marked-ready) again before work continues. If the plan no longer makes sense as a whole, release the claim, name the commit that broke it, and return the issue to the backlog.
