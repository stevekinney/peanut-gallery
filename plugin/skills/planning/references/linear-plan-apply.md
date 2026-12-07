# Optional Linear adapter

This script is one way to carry out [writing a plan to the tracker](tracker-writes.md) when the tracker is Linear. It is optional: the same procedure works through any Linear connector. It talks to Linear's API directly with a personal API key, and needs Node.js 24 or newer.

The coordinator applies one normalized JSON packet in this order: project, milestones, issues, then native relations. The packet is the persisted owner-approved input. Every new object carries a caller-supplied UUIDv4 and a provisional key; retries reuse both. Write provisional keys, such as `DEMO-P1`, as standalone references in descriptions. The script replaces them with identifiers returned by Linear. Use UUIDs for API identities and real issue identifiers for human-readable references.

The packet must include `revision`, `workspaceId`, `teamId`, and the verified team state IDs:

```json
{
  "version": 1,
  "revision": "source-revision",
  "workspaceId": "organization-id",
  "teamId": "team-id",
  "labelIdsByName": {
    "Type/feature": "00000000-0000-4000-8000-000000000011",
    "Risk/routine": "00000000-0000-4000-8000-000000000012"
  },
  "states": {
    "backlogId": "00000000-0000-4000-8000-000000000001",
    "readyId": "00000000-0000-4000-8000-000000000002",
    "backlogName": "Backlog",
    "readyName": "Ready"
  },
  "project": {
    "key": "project",
    "id": "00000000-0000-4000-8000-000000000003",
    "name": "Example project",
    "description": "One-line summary, at most 255 characters.",
    "content": "## Scope\n- Longer project text, which may reference DEMO-P1."
  },
  "milestones": [{
    "key": "foundation",
    "id": "00000000-0000-4000-8000-000000000004",
    "name": "Foundation",
    "project": "project"
  }],
  "issues": [{
    "draft": "first-issue.md",
    "project": "project",
    "milestone": "foundation",
    "stateId": "00000000-0000-4000-8000-000000000001"
  }],
  "relations": []
}
```

Save the Markdown example in the [draft checker format](checker-format.md) as `first-issue.md` beside the packet. The apply command obtains the issue UUID, provisional key, title and exact body from that file. The packet supplies tracker IDs for the team, labels, project, milestone and state. `backlogName` and `readyName` are optional and default to `Backlog` and `Ready`; set them to the team's own state names, and the script checks that the two IDs carry those names.

A Linear project `description` holds at most 255 characters; Linear refuses a longer one with `Argument Validation Error`. Put the short summary in `description` and any longer project text, in Markdown, in the optional project `content` field. Validation rejects a project description over 255 characters before any tracker call, including in a dry run, and the apply re-checks the rewritten description before it writes. Provisional keys in `content` are rewritten like those in descriptions.

For each native relation, supply a drafted UUIDv4, a type (`blocks`, `related`, or `duplicate`), and the endpoint issue keys in `issue` and `relatedIssue`. A blocks relation points from the prerequisite to its dependent. Keep a dependent in Backlog while the prerequisite remains open. To update an existing item, supply its UUID and the `expectedUpdatedAt` value read when drafting. A conflicting title with a different UUID requires coordinator reconciliation.

A Ready issue carries `ownerApprovedReady: true` and a `readyGateReceipt` with the plan revision, exit code zero and a path relative to the packet. Save the reviewed evidence in that file with the same `revision`, the issue’s `issueId`, the SHA-256 of the exact UTF-8 draft description in `descriptionSha256`, `structuralExit: 0`, `reviewer: "junior-engineer"`, and `openQuestions: 0`. The coordinator records the completed reviews before applying the plan. This receipt binds the coordinator’s evidence to the draft. The script cannot authenticate the reviewer who produced it.

From the planning skill's directory, preview every planned write without credentials or mutations. The preview shows symbolic replacements for the identifiers Linear will assign.

```sh
node scripts/apply-linear-plan.ts /path/to/planning/packet.json --dry-run
```

Apply it only after the owner has approved the packet and the Ready gate receipt is present for each issue whose `stateId` is the verified Ready ID:

```sh
node scripts/apply-linear-plan.ts /path/to/planning/packet.json
```

The command reads the API key from the `LINEAR_API_KEY` environment variable. Supply it from your secret manager for this one command; do not write it to a file or pass it as an argument. The script verifies the authenticated organization, team state IDs and exact scoped titles. A same-title object with another ID is an ambiguity and stops; it is never adopted or overwritten. Each mutation is preceded by a read, followed by a readback, and recorded through an atomic state replacement. The state is bound to the packet digest, source revision and organization. A local lock prevents concurrent applies. An interrupted create can resume safely using its persisted caller ID. No command changes an issue to Ready without the packet’s explicit owner approval and gate receipt; new issues start in Backlog. The script writes relations, rewrites descriptions, and then applies approved Ready transitions. Resume with the same packet and state file. If a process crashed while holding the lock, verify its recorded process has ended before removing that lock. Keep packets, receipts and state in the ignored planning directory. Linear offers no conditional update, so an edit racing the last read and the mutation can still win.

Linear rewrites Markdown when it saves an issue description or project content, so a readback is accepted when the stored body is the draft plus only Linear's own rewrites. Code is compared exactly: fenced blocks, indented code blocks and inline code spans must be identical and in the same order. In the remaining prose, blank lines, trailing whitespace and line endings are ignored. Linear turns a bare domain into a Markdown link whose text is the domain and whose target is the same text behind `http://`, and it wraps every link target in angle brackets. Such an auto-link, or one using `https://` or `mailto:`, reads as its bare text, and angle brackets around a link target are dropped. Two rewrites are accepted in one direction only. The stored body may add a backslash before ASCII punctuation, and may show a `*` bullet where the draft has `-` or `+`. A stored body that drops a drafted backslash, or shows `-` where the draft has `*`, does not match. So code the comparison does not recognize, such as a fence inside a blockquote, can only pass with a change identical to one Linear makes. Any other difference, such as changed words or a link to a different target, stops the apply with `Tracker readback differs`. An existing item that matches this way is adopted without a rewrite. Titles, names and IDs are compared exactly. Write drafts in the checker's `- ` bullet form: the apply sends the drafted bytes, and the Ready receipt's `descriptionSha256` covers those bytes, not Linear's stored form.
