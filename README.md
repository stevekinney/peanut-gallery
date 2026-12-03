# Peanut Gallery

<img src="./plugin/assets/icon.png" width="96" height="96" alt="Peanut Gallery icon">

Peanut Gallery gives Claude Code and Codex a shared way to plan a change, build it and check the result. Bring a brief to the planning skill. It helps turn “make this work” into a contract that names who uses it, what they should observe and when the evidence is due. Three reviewers inspect the draft, the implementation and the interface at different points in delivery.

Ask the delivery skill to “plan this Linear project,” “take the next Ready issue in this project,” or “work through these issue IDs with two workers.” The coordinator rereads Linear before every claim, uses a fresh context for each issue, and checks delivery before starting dependent work. Native host models are the default. See the [project loop](plugin/skills/delivery/references/project-loop.md).

## Install

Run the commands for your host from the repository where you work. Install Peanut Gallery from the [Steve Kinney marketplace](https://github.com/stevekinney/agent-plugins). If you already installed `peanut-gallery@lostgradient`, follow the [migration guide](https://github.com/stevekinney/agent-plugins#move-an-existing-installation). If you already registered the new source, refresh it with `claude plugin marketplace update stevekinney` or `codex plugin marketplace upgrade stevekinney`, then run the install command for your host.

### Claude Code

```sh
claude plugin marketplace add 'stevekinney/agent-plugins#main' --scope project
claude plugin install peanut-gallery@stevekinney --scope project
```

Open a fresh session and invoke `/peanut-gallery:planning` with your brief. Claude loads the plugin’s three namespaced reviewers when the plugin is enabled.

### Codex

```sh
codex plugin marketplace add stevekinney/agent-plugins --ref main
codex plugin add peanut-gallery@stevekinney
```

Start a fresh chat in the project to use the eight skills. If the project already has the three Codex reviewer definitions in `.codex/agents/`, Codex loads them in a trusted session. Otherwise, ask Peanut Gallery’s setup skill to “install the three Codex reviewers in this project.” This step requires Git and Node.js 24 or newer. The skill copies the definitions into the worktree’s `.codex/agents/` folder. Inspect the changes and start a fresh trusted project session. Commit the files if the rest of your team should receive them.

The skills preflight required reviewers before dispatching them. In Codex, if reviewer definitions are missing, Peanut Gallery offers to install the missing files, preserves project overrides and checks discovery in a fresh trusted session. Running explicit setup again accepts identical files. If a file differs, setup prints its path and stops so you can compare the local and bundled definitions. When upgrading the plugin, review that diff before replacing a project-owned reviewer.

Run Codex reviewers from a read-only session so they inherit its sandbox. If your coordinator needs write access, use a separate read-only review session and return its verdict to the coordinator.

## Upgrading from 0.1.0

The original release used `peanut-gallery-plugins`. After the shared install succeeds, remove the old plugin with `claude plugin uninstall peanut-gallery@peanut-gallery-plugins --scope project` or `codex plugin remove peanut-gallery@peanut-gallery-plugins`. Existing project reviewer files continue to work.

## Choose a workflow

| Skill | When to use it |
| --- | --- |
| `planning` | Shape an idea, check a project graph, or prepare an issue for an implementer. |
| `delivery` | Plan a Linear project or issue list in batches, take the highest-ranked eligible task, or run fresh workers through each delivery boundary. |
| `design` | Agree on interface states, components, design rows and what each row must demonstrate. |
| `retrospective` | Turn an escaped defect or a dismissed review finding into a replayable case. |
| `setup` | Configure project reviewers and verify the delivery settings your project needs. |
| `migrations` | Plan and verify a persistent-data change across the versions that must coexist. |
| `interface-evidence` | Capture a specific interface state, interaction and accessibility observation for review. |
| `codex` | Get a second-model opinion or delegate a bounded implementation task. |

The last four workflows are provisional. Evaluate them against your own cases before adopting them as gates. The plugin registers no lifecycle hooks. Each workflow uses the project’s own commands, fixtures and tracker access.

The coordinator owns tracker writes and routes product decisions to the owner. Give `junior-engineer` the full draft and blocker context; it identifies decisions that could change the result. Give `stickler` the agreed contract, exact candidate and evidence per criterion; it reports what passed, failed, lacks proof or falls due later. Give `visual-reviewer` a pinned design and labeled captures; it reports findings by row and requests missing views.

## Use Peanut Gallery with Loupe

Peanut Gallery turns an approved design into testable commitments and reviews the evidence for each one. [Loupe](https://github.com/stevekinney/loupe) owns the UI Defect Catalog, generic rule cards, and browser probes. A Loupe record for the exact candidate can supply captures and measurements for Peanut Gallery's evidence packet. Reuse those artifacts and have Peanut Gallery's visual reviewer lead the required independent pass. Fill gaps with the project checks the design calls for.

Peanut Gallery works on its own with project browser and accessibility checks. It keeps its house defaults, design conformance checks, and Workshop replays. Use Loupe's [paired specimens](https://github.com/stevekinney/loupe/tree/main/fixtures) for general UI defect examples.

## Model routing

Start bounded implementation with a native worker and an independent executable check. One fresh repair can use the failed observations before the full grader runs again. Use a stronger coordinator when finding the relevant boundary is the work. Required reviewers, current-candidate evidence, and owner decisions still govern delivery.

For interface work, measure the layout first. Give unexplained visual differences to the required native visual reviewer. [Matched routing trials](evaluations/native-routing-study.md).

## Screen draft criteria

Planning can batch yes/no questions about a draft. With Node.js 24 or newer, try this from the checkout:

```sh
node plugin/skills/planning/scripts/typed-judgments.ts --host codex <<'EOF'
{"state":"Criterion 1 says the caller receives HTTP 404 for an unknown book.","questions":["Does criterion 1 specify an observable pass/fail outcome?"]}
EOF
```

Use `--host claude` in Claude Code. The helper uses the selected host's existing sign-in and requests Haiku 5.5 low or Luna low. The receipt labels the judgment advisory and records the requested model and effort. Exit 1 means the native result was unavailable and the coordinator should continue with the evidence. Invalid input exits with code 2.

For a delegation, setup conflict or delivery handoff that needs a separate advisory read, pass `--next-action` to the same script and supply `{"state":"…"}` on stdin. Include the proposed action and its constraints. The [workflow screen study](evaluations/workflow-screen-study.md) records the holdout results and cost.

## Replay the research cases

Use the [evaluation guide](evaluations/README.md) to prepare a blinded case, save a prediction, and score it against the original answer key. The private research corpus lives in the Git-ignored `evaluations/corpus/` directory outside the installable plugin. The checkout contains the inventory and offline replay tools.

The coordinator can run the [draft checker](plugin/skills/planning/references/checker-format.md) and [read-only scheduler](plugin/skills/delivery/references/project-loop.md) locally. Before creating a remote claim or pushing, verify the owner’s login with the [push identity check](plugin/skills/delivery/SKILL.md#push-identity).

On GitHub, use the [delivery skill’s merge guard](plugin/skills/delivery/references/guarded-merge.md) to require CI and completed reviews from every configured bot on the current head, resolved conversations and current base ancestry. The [setup case evaluation](evaluations/readyset-lessons.md) maps the observed lessons to their checks and procedures.

## Verify a checkout

With Bun, Node.js 24 or newer, Git and both host CLIs installed, run:

```sh
bun install --frozen-lockfile
bun run check
bun run verify:hosts
```

The Claude agent files carry the shared reviewer instructions. After changing one, run `bun run generate` and commit the resulting Codex definitions alongside it. The package check verifies the generated copies. The host check installs from the marketplace into temporary profiles.
