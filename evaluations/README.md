# Replay a workflow evaluation

Start with a clean case and a case that needs intervention for the component you changed. The checkout includes 22 public, synthetic text cases with a specific grading witness for each. The private corpus adds historical inputs, corrected visual examples, controls, raw predictions and frozen answer keys. The [experiment design](experiments.md) lists the comparisons and the [research inventory](inventory.md) describes the originals.

The [native routing study](native-routing-study.md) measures optional screens, image review, and independently graded implementation and repair on both hosts.

The [planning friction replay](planning-friction.json) pairs twelve proposed next actions with controls. Signed-in Haiku low classified 24/24 and Luna low 23/24. Luna flagged a valid request for a foundation-question round. These are next-action predictions on synthetic packets; the adapter and checker tests exercise tracker behavior. Validate the deck with `node scripts/replay-evaluation.ts --suite planning-friction --check`.

The [action-evidence study](action-evidence-study.md) compares the shipped Gemini next-action question, revised wording, and direct file checks on fresh holdouts. Its call receipts can be rescored offline.

## Public development cases

The separate finding-intake deck has seven synthetic cases for filing, duplicate detection, a renamed type label, subsequent grooming, batching routine Ready drafts and full review of a design row. Replay the deck with the existing evaluator.

```sh
node scripts/replay-evaluation.ts --suite finding-intake-trials --check
node scripts/replay-evaluation.ts --suite finding-intake-trials --case open-duplicate-02 --blind
```

The signed-in native host trial uses only an in-memory synthetic MCP tracker and does not write a real tracker. Its command is `python3 scripts/trial-finding-intake.py`; the observed ordinary, closed-distractor, and renamed-label paths used 3, 3, and 5 tracker calls respectively. The renamed-label path includes a refused stale-label create, current-label lookup, retry, and read-back. These receipts are action evidence for the synthetic fixture, not a claim about a real RDY issue.

From the checkout with Node.js 24 or newer:

```sh
node scripts/replay-evaluation.ts --list
node scripts/replay-evaluation.ts --suite workflow-trials --component planning --list
node scripts/replay-evaluation.ts --suite workflow-trials --case m7q2v9 --blind
```

Give the reviewer only the emitted packet and the prompt being tested. Save a prediction before consulting the witness. The pilot runner can exercise these public cases through an existing host sign-in. It loads the current component instructions and runs the two cases separately in temporary directories with tools disabled. This tests decisions from supplied context. Testing a real workflow’s actions requires its host, fixtures and observable side effects.

```sh
results=$(mktemp -d)
python3 scripts/run-workflow-pilot.py --component junior-engineer --host claude --model opus --effort low > "$results/baseline.jsonl"
python3 scripts/run-workflow-pilot.py --component junior-engineer --host claude --model haiku --effort low > "$results/candidate.jsonl"
node scripts/compare-workflow-runs.ts --baseline "$results/baseline.jsonl" --candidate "$results/candidate.jsonl"
```

Use `--host codex --model gpt-6-luna --effort low` for a signed-in Codex arm. Use `--host jev --model jev-1.14.0 --effort none` with the TypeSafe credential available to measure Jev alone. Jev supplies a direction and probability. An unsettled response counts against decision coverage. The pilot writes one JSON line per case, including failures, and exits 1 if an arm cannot decide every case. Ordinary plugin use still follows the signed-in fallback chain.

## Private research replay

Use Python 3.9 or newer, Git and the path to your authorized Agentic Engineering directory. The importer compares every selected byte, including the expanded archive members. An existing file with different content stops the import before it writes new files. Preserve that copy before refreshing the snapshot.

```sh
python3 scripts/sync-evaluation-corpus.py --source "$RESEARCH"
python3 scripts/sync-evaluation-corpus.py --source "$RESEARCH" --check
node scripts/replay-evaluation.ts --suite review-signal-cases --split development --list
node scripts/replay-evaluation.ts --suite visual-corrected --check
```

The originals stay in the Git-ignored `evaluations/corpus/` directory outside the installable plugin. The offline tools check deck counts, join labels by case ID, and verify that referenced screenshots exist. For visual inputs, give the reviewer the named image and reference along with the viewport, mode and context. For a workflow packet, only its ID and text go to the reviewer. Score a saved JSON array of `{"id":"…","result":"…"}` predictions with `node scripts/replay-evaluation.ts --suite SUITE --observations FILE`. Use `--check` to see a suite’s valid labels. Each score reports both the selected population and the number actually predicted. Use the original criterion-level keys to judge whether an explanation located the correct defect.

The archived plan/work bundle also supports standalone packets. The exporter restores the fixture revision for readiness and contract review, supplies the actual diff for contract review, and exports the captures and references for visual review. Give the reviewer only the newly created directory. Remove it after grading.

```sh
python3 scripts/replay-plan-work.py list
python3 scripts/replay-plan-work.py packet stickler case-01
python3 scripts/replay-plan-work.py score stickler observations.json
python3 scripts/replay-plan-work.py benchmarks
```

The last command recounts the archived paired Jev routing experiment from its raw receipts without making model calls. The other historical trials retain their original harnesses, protocols and keys inside the mirror.

The [whole-flow study](whole-flow-study.md) compares the cost and outcome of signed-in work on fresh synthetic projects. Its graders open migrated databases, drive Chromium, check installer receipts and replay the regression examples a worker actually delivered.

## OpenRouter model comparison study

The [next-action experiment](workflow-screen-study.md) replays Gemini’s four missed decisions and compares prompts and conditional confirmation on fresh holdouts. The [OpenRouter study](openrouter-study.md) records model selection, matched costs and held-out results. The production-helper runner supports the existing `development`/`holdout` studies plus `workflow` (all 22 public workflow trials with current component instructions) and `transfer` (six fresh blinded positive/negative holdouts). Dry-run is zero-network:

```sh
python3 scripts/compare-openrouter-batches.py --output /tmp/peanut-gallery-study --usd-ceiling 2 --models google/gemini-2.5-flash-lite openai/gpt-4.1-nano deepseek/deepseek-v3.2 --split transfer --dry-run
```

Live calls use the isolated planning OpenRouter helper, enforce provider `max_price`, reserve a locked budget before dispatch, and retain reservations when a charge is missing. Provide `OPENROUTER_API_KEY`; reuse the same output directory for every split sharing a spend ceiling and never pass private corpus paths or answer keys:

```sh
python3 scripts/compare-openrouter-batches.py --output /tmp/peanut-gallery-workflow --usd-ceiling 2 --models google/gemini-2.5-flash-lite openai/gpt-4.1-nano deepseek/deepseek-v3.2 --split workflow --mode single --replicate 1
```

The [local-first review study](review-phase-routing.md) compares direct Sol and advisory Jev routing across all eight skills, with blinded responses and an offline replay.

The [delivery loop study](delivery-loop-study.md) compares priority-only scheduling with the dependency-aware selector, measures compatible CI grouping, and tests fresh native workers and optional OpenRouter judgments.
