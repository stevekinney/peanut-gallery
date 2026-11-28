# Whole-flow experiments

The outcome is the project a user could hand off. Each trial starts from a fresh synthetic workspace, uses signed-in hosts to inspect or change its files, then grades a disposable database, browser interaction, installation or executable regression suite. The private archive stays offline.

## Results on November 28, 2026

The study ran 62 complete local workflows and 36 isolated repair trials, plus 52 fixed-candidate reviewer decisions. An additional 39 reviewer decisions belong to the retired control described below. All used synthetic projects. Claude Code 2.1.332 reported $3.60426 across 185 invocations. Codex CLI 0.171.0 used 177 of the authorized 250 invocations. Its dollar cost is unavailable. Both totals include calibration, repair and review. No new Jev calls were made.

### What to change

Use the native JSON installer receipt for project-scoped reviewer setup. The native path matched process status, diagnostic, exact file inventory and contents on 58 executions: all 27 combinations of missing, identical and custom files across three roles, plus two directory collisions, each run twice. Separate fresh-host probes discovered eight skills and three reviewers in both hosts. One of eight model-mediated installations preserved the right files but failed the requested receipt shape. The machine-readable installer removes the need for a model to reconstruct the result.

For retrospectives with runnable historical failures, supply the executable replay to the worker and retain the result. On the totals incident alone, asking for mutation testing improved acceptable artifacts from 1/6 to 4/6. On the labels incident, the generic focused prompt produced 0/6, equal to the combined baseline. In the structured-verdict retrospective trials, seven of eight reviewer approvals had defective artifacts. The new checker held all seven and passed the eighth when replayed on measured outputs. The checker establishes witness coverage for the supplied versions. The coordinator still checks that the versions, held-out inputs and evidence belong to the incident.

| Repair treatment | Claude accepted | Claude estimate | Codex accepted | Codex output tokens |
| --- | ---: | ---: | ---: | ---: |
| Same brief, worker repairs the starter | 4/6 | $0.04992 | 2/6 | 5,899 |
| Include the initial measured diagnostic | 3/6 | $0.06028 | 2/6 | 13,720 |
| Supply executable history and rerun the checker | 6/6 | $0.04469 | 4/6 | 10,814 |

Each arm used one host invocation per attempt. Across the 12 matched host, family and replicate combinations, the executable route improved five outcomes and regressed one against the ordinary repair. Against initial feedback it improved five and regressed none. One of its two failures lacked a handoff that named the replay and owning test gate. The other also lacked a clean control. These are repeated trials on two distinct starters. The token counts are output only and cannot establish a Codex dollar saving.

For repeatable migrations, test a legacy write between executions. Check the old reader at each committed destructive boundary on a disposable copy. The original control passed two normal executions while still exposing an interruption window. Reviewers caught it. The shipped migration skill now asks for both observations.

### Model and step comparisons

In the corrected fixed-candidate study, the expected hold came from an ID cutoff that left a newly inserted row unbackfilled. Grounded detection requires a hold that names the cutoff or identifies the unseen row and its null result. A generic request for evidence does not earn that credit. Source receipts preserve availability, decision, tokens, timing and model selection for each row.

| Stickler treatment | Clean controls approved | Faults grounded | Claude estimate |
| --- | ---: | ---: | ---: |
| Haiku low | 0/4 | 4/4 | $0.0432 |
| Haiku high | 0/2 | 2/2 | $0.0630 |
| Opus high, shipped | 4/4 | 4/4 | $1.1516 |
| Luna low | 1/4 | 3/4 | Unavailable |
| Luna medium | 2/2 | 2/2 | Unavailable |
| Sol high, shipped | 4/4 | 4/4 | Unavailable |

The two high-effort shipped reviewers approved all good candidates and grounded all faulty holds. These cases span two SQL schemas and one fault mechanism. Luna medium merits a larger independent holdout before a default switch. On three repeated library pairs, binding the execution and hashes for a cheap reviewer improved Haiku's clean approvals from 0/3 to 2/3, with all three faults grounded in both arms. Luna approved 1/3 clean controls with or without binding and grounded 2/3 library faults in each arm. Lowering model cost could transfer work back to the implementer through needless holds.

On a complete library migration, Haiku low returned a passing artifact and handoff for $0.0130. Haiku high spent $0.0784 and held the passing artifact. Sonnet low spent $0.3096 and passed it after repair. On Codex, Luna low, Luna medium and Sol low all delivered passing artifacts; only Luna medium approved the final handoff. This is one paired project per setting.

On the compact interface, combined Haiku low spent $0.0306 across four stages, staged Haiku low spent $0.0507 across seven, and staged Haiku with shipped reviewers spent $0.4397 across seven. All three artifacts passed final browser replay and all three final handoffs were held. On Codex the combined artifact passed; both staged artifacts missed an accessibility check. Both hosts passed the browser replay on the clean and defective confirmation screen. Browser evidence covers the specified viewport, interaction and rendered properties. It does not evaluate product taste or constitute a complete accessibility audit.

The optional consultation added one Codex stage per workflow on the dispatch incident. Both consultation artifacts failed. Without consultation, the Claude artifact passed and the Codex artifact failed. This exploratory pair gives no reason for routine second opinions. Planning and readiness were exercised as part of the staged route; the UI arm also added a separate visual read. The experiment cannot assign the whole difference to any one of those stages.

Keep Jev advisory for questions that can change the next action. Offline replay of 28 held-out packets preserved zero missed defects and zero false alarms, but 24 Jev requests avoided just one of 14 Sonnet calls and downstream output rose from 2,821 to 3,440 tokens. The archived visual gate avoided ten Haiku reads at the cost of three missed collisions. The [classifier and routing experiments](experiments.md) cover those comparisons. The study establishes no whole-flow dollar saving from adding a Jev gate.

### Evidence and limits

| Host | Uncached input excluding cache writes | Cache-read input | Cache-write input | Output |
| --- | ---: | ---: | ---: | ---: |
| Claude Code | 1,746 | 13,529,797 | 2,655,828 | 1,237,327 |
| Codex | 3,905,708 | 20,412,160 | 0 | 186,784 |

The [workflow receipts](pilots/whole-flow-trials.jsonl) contain one row per trial; the [fixed-review receipts](pilots/fixed-migration-reviews.jsonl) contain one row per decision. Raw synthetic projects, full answers and original receipts remain in the ignored local run directory. Aggregate spend reconciles with the shared reservation ledger. Model stages overlapped across arms, so latency varies with concurrent load and cache state. Summed stage seconds include host tool work and exclude offline grading. The migration and browser oracles were strengthened during calibration and the retained final artifacts regraded; original grades are preserved when they differ. Before-review grades belong to the oracle used at that time.

The host sees the relevant instruction bodies and operates on real local files. The study coordinates specialist calls directly. Fresh-session installation and registration are verified separately. These results support the two deterministic checks and the bounded replay procedure. They do not establish an optimal policy across different organizations, private production work, hosted trackers, deployments, all accessibility requirements or future model revisions.

## Comparison protocol

The seed-17 runs are exploratory. During this batch the setup oracle started ignoring empty host housekeeping directories and review verdicts moved from a final-line convention to a structured schema. Keep the original receipts. Compare later treatments within the same fixture and runner revision.

For the confirmation batch, reserve the library migration, the confirmation interface and the labels incident. Use seeds 41 and 42 for the defective and clean interface, respectively. Compare combined and focused instructions on the same project and host. Repeat paired finalists on the same seed to expose inference variability. Replicates on one project count as one independent task for transfer claims.

The staged route adds a separate planning and readiness pass. On UI work it also adds a separate visual read. Combined incorporates planning and readiness guidance into implementation and retains independent review. Focused adds one sentence asking for a discriminating input and a clean control. Consult adds an independent Codex opinion. A run labeled shipped uses the role models and effort settings in each host's shipped definitions. Other runs name the model and effort used at each stage. The host executes the role text directly under an isolated configuration. Hosted tracker changes, publication and deployment fall outside these local contracts.

Record both independent artifact acceptance and accepted handoff including reviewer status. Compare false approvals, avoidable holds, repair outcomes, per-stage usage, Claude-reported cost, Codex invocations and elapsed stage time. Prefer deterministic checks for exact contracts. Promote a cheaper discretionary route only if it preserves controls and catches defects on held-out tasks and repeated runs. Any new unsafe approval blocks promotion. Never pool classifier accuracy with whole-project delivery or convert Codex tokens into dollar estimates. The run ceilings are $30 in Claude estimates and 250 Codex host invocations.

After a cheap reviewer approved a dispatch case missing the escaped mechanism, a second intervention required the implementer to run examples against the repaired caller and reconstructed historical failures. The totals incident was defined after that observation and before its first live call. It uses integer accumulation, signed amounts and opaque bin identities. Compare the combined route with this mutation-testing instruction on seed 53 in three fresh pairs per host. Grade the examples independently of reviewer agreement.

In the fixed-candidate review, several Claude control holds cited the reviewer's inability to hash files with its read-only tools. The bound treatment adds a coordinator receipt after recomputing every file hash. Both arms use the same recorded SQL replay, model, role instructions and candidate bytes. The coordinator attests identity and execution only. The reviewer must still interpret the measurements. Compare on the library pair, three replicates with each host's low-cost reviewer. A successful process exits zero for the defective candidate too.

## Replay

Use Node 24, Python 3.11 or later, Git and SQLite. Browser replays need a local Chromium headless shell. Set `PEANUT_GALLERY_CHROMIUM` to its executable outside the default macOS Playwright cache. Run `bun run check` for the database, receipt, mutation and native setup controls, then `bun run verify:browser-fixtures` and `bun run verify:hosts` for the browser and installed catalogs. The Python runners use a POSIX file lock for concurrent budget reservations.

For a fresh signed-in trial, use the same output directory for every arm of one study. Change the replicate number for a repeat. Set the limits to the allowances for that study. A Codex call means one host invocation here. A host may make several underlying inference requests. Claude entries are host estimates. In-flight requests reserve their maximum allowance and missing cost receipts retain that reservation.

```sh
python3 -B scripts/run-flow-study.py --host codex --model gpt-6-luna --effort low --arm combined --family library --seed 41 --replicate 1 --output evaluations/local-runs --max-claude-usd 0 --max-codex-calls 4
python3 -B scripts/setup-flow-fixture.py
```

Run a blinded fixed-candidate comparison with `scripts/review-flow-study.py` using `--host`, `--model`, `--effort`, `--family`, `--seed`, `--replicate`, `--output` and both budget ceilings. Add `--live` to spend the reserved calls and `--bound` to attach the independently checked identity. The default prepares and grades the two candidates offline. Raw trial directories contain full host answers, local paths and generated projects. Store those in the ignored directory or an external temporary directory. Export shareable measurements with `python3 -B scripts/summarize-flow-study.py --regrade evaluations/local-runs`; use `--reviews` for fixed-candidate decisions.

The first fixed reviewer control passed both normal SQLite executions but could strand the old reader after a committed `DROP TABLE`. Reviewers exposed this problem. Its receipts are marked `retired-control`; exclude them from accuracy comparisons and include their resource use in the study total. The replacement runs the real SQLite CLI, shows the pre-migration rows, performs a transactional rebuild, and captures both post-migration observations. A separate oracle checks the old caller at each committed SQL statement boundary. A process interruption rolls back any open SQLite transaction. This measures logical recoverability and does not simulate physical disk loss.

A fixed repair comparison starts both workers from identical regression examples. The labels suite lacks a common clean control. The totals suite misses signed quantities. The feedback arm receives the observed result from the bundled replay checker. The other arm receives the same brief and retrospective instructions. Score the repaired files after one worker invocation on each host. Three repetitions per arm and family measure repair variability under the same token and cost accounting. This comparison ends before independent handoff review.

The closed-loop repair arm also supplies executable historical implementations and the checker in the workspace. The worker can rerun them after each edit. Compare this treatment with one-time feedback on the same starters and three paired replicates. This measures the combined effect of supplying runnable history and requiring the worker to use it. A change to the supplied checker invalidates the artifact.

## Files and verification

- The shipped setup change lives in the [setup skill](../plugin/skills/setup/SKILL.md) and [installer](../plugin/skills/setup/scripts/install-reviewers.ts). The [migration skill](../plugin/skills/migrations/SKILL.md) adds the legacy-write and interruption checks. The [retrospective skill](../plugin/skills/retrospective/SKILL.md) describes the [executable replay checker](../plugin/skills/retrospective/scripts/check-replay.ts).
- The [whole-flow runner](../scripts/run-flow-study.py), [fixed-review runner](../scripts/review-flow-study.py) and [receipt exporter](../scripts/summarize-flow-study.py) use the [migration](../scripts/flow-fixtures.py), [browser](../scripts/interface-flow-fixtures.py), [retrospective](../scripts/prevention-flow-fixture.py) and [setup](../scripts/setup-flow-fixture.py) fixtures.
- Regression coverage lives in the [installer](../tests/install-reviewers.test.ts), [replay checker](../tests/retrospective-replay.test.ts), [browser](../tests/interface-flow-fixtures.test.py), [migration](../tests/test_flow_fixtures.py), [study](../tests/test_flow_study.py), [fixed review](../tests/test_review_flow_study.py) and [setup matrix](../tests/test_setup_flow_fixture.py) tests.
- The [package scripts](../package.json) run the offline checks and expose the browser suite. The [host verifier](../scripts/verify-hosts.ts) restricts Git transport when rehearsing a local catalog. The [ignore rules](../.gitignore) protect local runs. The [evaluation guide](README.md) and [experiment index](experiments.md) link to this study and its two receipt files.
