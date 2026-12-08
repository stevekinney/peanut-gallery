# Using Peanut Gallery with Loupe

[Loupe](https://github.com/stevekinney/loupe) and Peanut Gallery are separate plugins that answer different questions about the same work. Loupe is about the interface itself: is this screen built well, and does it look right when rendered? Peanut Gallery is about the agreement: what did we say this change would do, and is there evidence that it does?

A useful way to hold the difference: Loupe is the inspector who looks at the finished room. Peanut Gallery is the person holding the signed drawings, checking the room against them.

## Who owns what

| Concern | Owner |
| --- | --- |
| Rules for building interfaces: spacing, hierarchy, forms, states, responsive behavior | Loupe's `ui-rules` skill |
| A project's own interface preferences | The project's `ui.rules.md`, which Loupe reads |
| Capturing pages and states in a headless browser | Loupe's `ui-verify` skill |
| Measuring a rendered page against the rules | Loupe's `ui-verify` skill |
| Judging captures in a fresh context | Loupe's `ui-reviewer` agent |
| Turning an agreed design into numbered rows | Peanut Gallery's `design` skill |
| Assigning every row to exactly one issue | Peanut Gallery's `design` skill |
| A verdict for each row on a specific commit | Peanut Gallery's `interface-evidence` skill |
| Proving an interface repair covered every affected case | Peanut Gallery's `interface-evidence` skill |
| Whether the whole change meets its contract | Peanut Gallery's `review` skill and `stickler` reviewer |

Peanut Gallery holds no interface rules and has no visual reviewer of its own. Earlier versions had both; they duplicated Loupe and in two places contradicted it, so they were removed.

## How a piece of interface work flows

Before any code, the `design` skill freezes the agreed design in the repository and writes its rows. A fresh reader audits the rows against the design, reporting any region no row covers. The rows are pinned to a commit, and `planning` carries each row into one issue as an acceptance criterion.

While building, the implementer follows Loupe's `ui-rules`.

When the work is ready, `interface-evidence` lists the states the rows require. Loupe's `ui-verify` captures each one and runs its measurements, producing a record bound to the candidate commit. Loupe's `ui-reviewer` reads the record and the rows and gives each row a status. `interface-evidence` turns those into one verdict per row, adding interaction or accessibility tests for the rows a screenshot cannot settle.

Finally, `review` hands the whole packet, interface evidence included, to `stickler`, which gives the verdict on the contract.

## Without Loupe

Loupe is recommended, not required, and Peanut Gallery declares no dependency on it. Without it:

- `design` works unchanged. It writes, audits and maps rows without Loupe either way.
- `interface-evidence` and `review` use your project's own browser tests, provided they capture the same page, state and width a row needs.
- Any row with no such observation is reported as unverified. It is never marked met from reading the source.

`setup` status reports whether Loupe is available in the current session.

## Label and prose wrapping

Earlier versions bundled a script, `verify-layout.ts`, that measured labels split across lines and prose squeezed to one word per line. Loupe 0.8.0 measures both on the rendered page, as rules UI-274 and UI-275 in its `type` area, so the script was removed in Peanut Gallery 0.15.0. No browser measurement remains in Peanut Gallery. A design row about wrapping names the `type` area in its check. Whoever collects the row's evidence then adds `--category type` to the Loupe `ui-verify` capture for that row; Peanut Gallery does not run Loupe or pass the flag itself.

## Project preferences

Preferences about how your product should look belong in the project, in a `ui.rules.md` that Loupe reads, not in either plugin. If you relied on the house rules that earlier versions of Peanut Gallery bundled, move the ones you still want into that file. Most of the rest were restatements of rules Loupe already has.
