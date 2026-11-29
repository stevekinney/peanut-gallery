# Peanut Gallery

Peanut Gallery gives Claude Code and Codex a shared way to plan a change, build it and check the result. Bring a brief to the planning skill. It helps turn “make this work” into a contract that names who uses it, what they should observe and when the evidence is due. Three reviewers inspect the draft, the implementation and the interface at different points in delivery.

Ask the delivery skill to “plan this Linear project,” “take the next Ready issue in this project,” or “work through these issue IDs with two workers.” The coordinator rereads Linear before every claim, uses a fresh context for each issue, and checks delivery before starting dependent work. Native host models are the default. Explicitly allow OpenRouter for a bounded advisory packet when desired. See the [project loop](plugin/skills/delivery/references/project-loop.md).

## Install

Run the commands for your host from the repository where you work. Peanut Gallery and Historian share the [Lost Gradient marketplace](https://github.com/stevekinney/historian/tree/marketplace). If you already registered that GitHub source, refresh it with `claude plugin marketplace update lostgradient` or `codex plugin marketplace upgrade lostgradient`, then run the install command for your host.

### Claude Code

```sh
claude plugin marketplace add 'stevekinney/historian#marketplace' --scope project
claude plugin install peanut-gallery@lostgradient --scope project
```

Open a fresh session and invoke `/peanut-gallery:planning` with your brief. Claude loads the plugin’s three namespaced reviewers when the plugin is enabled.

### Codex

```sh
codex plugin marketplace add stevekinney/historian --ref marketplace
codex plugin add peanut-gallery@lostgradient
```

Start a fresh chat in the project. Ask Peanut Gallery’s setup skill to “install the three Codex reviewers in this project.” This step requires Git and Node.js 24 or newer. The skill copies the definitions into the worktree’s `.codex/agents/` folder. Inspect the changes and start a fresh trusted project session. Commit the files if the rest of your team should receive them. Marketplace installation supplies the eight skills even before project setup.

Running setup again accepts identical files. If a file differs, setup prints its path and stops so you can compare the local and bundled definitions. When upgrading the plugin, review that diff before replacing a project-owned reviewer.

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

## Model routing

Start bounded implementation with a native worker and an independent executable check. One fresh repair can use the failed observations before the full grader runs again. Use a stronger coordinator when finding the relevant boundary is the work. Required reviewers, current-candidate evidence, and owner decisions still govern delivery.

For interface work, measure the layout first. With task-specific permission to share the named PNGs, the [design skill](plugin/skills/design/SKILL.md) can ask DeepSeek Flash for a second read. Either host continues with its native visual reviewer when the optional provider is unavailable. [Matched routing trials](evaluations/native-routing-study.md).

## Screen draft criteria

Planning can batch yes/no questions about a draft. With Node.js 24 or newer, try this from the checkout:

```sh
node plugin/skills/planning/scripts/typed-judgments.ts <<'EOF'
{"state":"Criterion 1 says the caller receives HTTP 404 for an unknown book.","questions":["Does criterion 1 specify an observable pass/fail outcome?"]}
EOF
```

The script tries Jev with `TYPESAFE_API_KEY`, then Haiku through your Claude Code sign-in, then Luna through your Codex sign-in. It stops at the first complete, valid batch. Pass `--allow-openrouter` for a batch authorized to use OpenRouter. That inserts OpenRouter before the signed-in fallbacks when `OPENROUTER_API_KEY` is available. OpenRouter uses `google/gemini-2.5-flash-lite` unless `PEANUT_GALLERY_OPENROUTER_MODEL` overrides it. Its advisory receipt includes strict boolean answers, the resolved model, and any reported usage cost. Exit code 1 and `status: "unavailable"` mean you should continue with the planning skill’s manual review. Invalid input exits with code 2. [Model and batching study](evaluations/openrouter-study.md)

For a delegation, setup conflict or delivery handoff that needs a separate advisory read, pass `--next-action` to the same script and supply `{"state":"…"}` on stdin. Include the proposed action and its constraints. The [workflow screen study](evaluations/workflow-screen-study.md) records the holdout results and cost.

## Replay the research cases

Use the [evaluation guide](evaluations/README.md) to prepare a blinded case, save a prediction, and score it against the original answer key. The private research corpus lives in the Git-ignored `evaluations/corpus/` directory outside the installable plugin. The checkout contains the inventory and offline replay tools.

The coordinator can run the [draft checker](plugin/skills/planning/references/checker-format.md) and [read-only scheduler](plugin/skills/delivery/references/project-loop.md) locally. Before creating a remote claim or pushing, verify the owner’s login with the [push identity check](plugin/skills/delivery/SKILL.md#push-identity).

On GitHub, use the [delivery skill’s merge guard](plugin/skills/delivery/references/guarded-merge.md) to require CI and completed reviews from every configured bot on the current head, resolved conversations and current base ancestry. The [setup case evaluation](evaluations/readyset-lessons.md) maps the observed lessons to their checks and procedures.

## Monitor model calls with Raindrop

Set `RAINDROP_WRITE_KEY` from your secret store and `RAINDROP_USER_ID` to a stable identifier for the operator, such as their GitHub login. Supply both in the environment of the command you want to monitor. Monitoring sends the planning input and verdicts or the evaluation prompt and model response to your Raindrop project.

In a checkout, `bun install --frozen-lockfile` supplies the planning SDK. For a marketplace installation, install the SDK outside the plugin cache and point the host at that directory.

```sh
export RAINDROP_SDK_DIRECTORY="$HOME/.local/share/peanut-gallery/raindrop-node"
mkdir -p "$RAINDROP_SDK_DIRECTORY"
(cd "$RAINDROP_SDK_DIRECTORY" && bun add --exact raindrop-ai@1.1.1 zod@4.1.8)
```

For evaluation runs, install the Python SDK in the environment that runs the study scripts.

```sh
python3 -m venv "$HOME/.local/share/peanut-gallery/raindrop-python"
. "$HOME/.local/share/peanut-gallery/raindrop-python/bin/activate"
python -m pip install 'raindrop-ai==0.0.79'
```

Run a planning judgment or a live study and open [Raindrop Events](https://app.raindrop.ai/events). Look for `planning_judgment` with a span for each attempted provider, or `evaluation_call` with the study identifier, model and available usage. Dry runs and cached evaluation receipts send no events. Set `RAINDROP_DEBUG=1` during verification to print event and flush diagnostics on stderr, then unset it.

## Verify a checkout

With Bun, Node.js 24 or newer, Git and both host CLIs installed, run:

```sh
bun install --frozen-lockfile
bun run check
bun run verify:hosts
```

The Claude agent files carry the shared reviewer instructions. After changing one, run `bun run generate` and commit the resulting Codex definitions alongside it. The package check verifies the generated copies. The host check installs from the marketplace into temporary profiles.
