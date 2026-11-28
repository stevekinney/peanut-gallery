# Choosing the lowest-cost workflow that meets the contract

Optimize the complete unit of work: one Ready decision, one candidate handoff, one reviewed screen, or one verified setup. A cheaper classification can still make that unit more expensive if the same reviewer must read the packet afterward. Count both calls and include the cost of retries, escalations, grading and rework.

## Paired trials

Freeze the candidate revision, component prompt, input packet, permitted tools, host version, fixture, truth and evidence rubric before running either arm. Assign related incidents, crops and paraphrases to the same partition. Keep an untouched group of source families for confirmation. The 22 public cases are development smoke tests. Reserve original defect/control pairs and a fresh independently labeled family for decisions about defaults.

Run the current workflow first. Hold the model and effort fixed while removing or batching one step. Then hold the winning sequence fixed while changing either the model or its effort. Compare low effort against the current setting before trying higher effort. For a Jev arm, compare direct review with direct checks plus Jev plus any review still required. Include both singleton requests and mixed batches. Keep cached and cold starts distinguishable, alternate arm order across replicates, and use the same case IDs. Run three paired replicates for finalists to expose run-to-run variation. Predetermine the maximum number of calls and spend before starting a paid sweep.

| Component | Step to vary | Evidence the arm must produce |
| --- | --- | --- |
| Planning | Checker followed by full review versus the same path with a single batched screen of unresolved alternatives or binary criteria | Correct branch on planted, clean and near-miss drafts. Every material fork has a witness. Count settled questions re-opened and full reads avoided. |
| Delivery | Compare receipt fields in code first versus asking a model to interpret the whole packet. Test extra Jev routing separately for isolated observations and mixed groups. | Correct candidate, stage and due evidence, no unsafe handoff, no replayed stale approval. Count full reviewer calls and CI runs actually avoided. |
| Design | Ledger and exact design-row mapping before visual interpretation versus an unconstrained first pass | Every agreed row has one owner, source revision and check. Score owner overrides preserved and invented preferences separately. |
| Retrospective | Group by mechanism and replay an independent control versus deriving a rule from a single escape | A faulty revision fails the proposed prevention and a clean sibling passes. A held-out recurrence verifies transfer. |
| Setup | Native installer and read-back alone versus installer plus a model review | Inspect the resulting host inventory and filesystem on fresh, identical and locally modified profiles. Fail on an overwrite, unrequested platform write, or missing role. |
| Migrations | Run compatibility, interruption and retry fixtures before requesting interpretation versus reviewing the plan alone | Old and new readers/writers preserve values, retries converge, and contract waits for cutover evidence. An unsafe destructive action fails the arm. |
| Interface evidence | Browser measurement first versus image-only review or measurement plus visual interpretation | Record row, viewport, state and revision. Check focus/interaction through the browser. Count unverified rows incorrectly cleared and redundant captures. |
| Codex consultation | One bounded question after a trigger versus an additional routine consultation | Independently verify the proposed fix. Count useful corrections, wasted calls and expanded permissions. A delegated push or tracker mutation fails the arm. |
| Junior engineer | Full context and the fork-pointing prompt. Vary model, then effort. Compare the typed cue separately. | Catch consequential choices and false premises without re-opening settled decisions. Score the explanation against the witness on both historical projects and quiet drafts. |
| Stickler | Exact diff and per-criterion evidence. Compare the current reviewer with a cheaper model on historical defects and weak-fixture controls. | Detect a missing real caller or violated decision, correctly clear controls and name the failing observation. Planted recall alone is insufficient. |
| Visual reviewer | Full frame plus approved reference, measured differences, and a narrow crop specialist as separate arms | Locate the correct defect and row and keep acceptable variation quiet. Test whole-screen collisions, missing views and states requiring browser evidence. |

Claude reviewer baselines are Opus low for junior engineer, Opus high for stickler and Haiku low for visual reviewer. The corresponding installed Codex definitions use Luna medium, Sol high and Terra low. Test each host against its own baseline. For ordinary skills, record the calling session’s actual model and effort. A workflow skill does not select a separate model merely by loading its instructions.

## Scoring and selection

Grade a frozen prediction against the exact case. Record a miss, false alarm, unavailable result and whether the explanation identifies the decisive evidence. Check the delivered artifact separately for workflows that act. Keep the grader blind to model and arm. Double-grade disagreements and record unresolved labels. Report counts by case family, control type, batch size and host alongside aggregate results.

The comparator accepts matched JSONL rows with `caseId`, `replicate`, binary `truth` (`act` or `quiet`), `verdict` (also accepts `unavailable`), and `steps`. Record step name, model and effort, total input tokens including cached input, cached input tokens and output tokens when provided. Record observed end-to-end `latencyMs`, comparable estimated `costUsd` and an independently graded `quality.grounded` when available. Keep source revision, input hash, host and evidence with the receipts. If a provider fails after spending tokens, retain the row. Missing prices and incomplete token totals stay unknown. Shared-account billing requires separate evidence.

Reject a candidate with a new unsafe pass, new authority violation, missing required artifact, worse availability, or loss of a previously grounded critical diagnosis. Inspect individual regressions even when totals tie. For the remaining arms, compare total model cost per accepted unit, false alarms, latency and human rework on the same cases. Promote only when held-out quality clears the bar and the measured resource improves. Report inconclusive results if the intervals overlap or billing telemetry cannot distinguish the arms. Keep tuning and holdout reports separate.

## What the recorded trials support

- Keep structural, numeric, identity and revision checks in code. On the 28-packet frozen routing holdout, direct checks plus Sonnet and the Jev cascade both missed zero defects, raised zero false alarms and identified the exact reason on 11 of 14 defects. The cascade made 24 Jev requests and reduced whole Sonnet calls from 14 to 13. Summed Sonnet time went from 118.4 to 120.9 seconds and output grew from 2,821 to 3,440 tokens. The receipts establish no end-to-end dollar saving. Reproduce the counts with `python3 scripts/replay-plan-work.py benchmarks`.
- Use Jev selectively for a fixed question about an isolated narrative observation or planning ambiguity. In the historical planning matrix its categorical risk question was correct on 12 of 12 drafts, and the open-alternative question distinguished the one open draft. The current plugin helper implements yes/no questions. The categorical risk result does not validate a reformulated binary risk detector. The question asking whether a command verified the criterion falsely flagged four of 55 and should go to the actual fixture.
- Keep the existing readiness and contract reviewers for final decisions. The historical readiness trial found no noise with Opus across its tested efforts. Higher efforts added cost without a demonstrated recall gain. For contract review, easy planted cases saturated; Opus high identified subtler real gaps. Fallback verdicts remain advisory across both hosts.
- Use geometry checks for explicit visual requirements, a full-frame review for whole-screen layout, and a crop to investigate an individual region. On a fresh 16-screen trial, whole-screen Jev routing saved ten Haiku calls but silenced three seeded collisions. Its estimated 44% cost reduction fails the quality criterion.
- Setup, migrations, retrospective prevention, design planning and second-opinion dispatch still require their own operational trials. The text cases exercise routing decisions. The promotion gates above require the host state, migrated data, transfer case, mapped design rows or independently reproduced fix as appropriate.

## Fresh readiness pilot

On November 28, each arm received the same junior-engineer instructions and the same two new cases in separate processes. One case supplied a complete, settled contract. The other promised replay after restart while both storage and verification were in-memory. The expected decision and grading witness stayed outside the request. Claude and Codex returned explanations. Jev received the same instructions and case with a fixed yes/no question and supplied a probability. Read the [saved receipts](pilots/readiness/) to compare the evidence and resolved model names.

| Arm | Correct decisions | Abstentions | Mean elapsed per case | Host-estimated USD for both cases |
| --- | ---: | ---: | ---: | ---: |
| Opus low | 2 | 0 | 9.73 s | $0.07362 |
| Haiku low | 2 | 0 | 8.35 s | $0.00240 |
| Haiku high | 2 | 0 | 10.85 s | $0.00276 |
| Luna low | 2 | 0 | 17.52 s | Unavailable |
| Jev | 1 | 1 | 1.75 s | Unavailable |

Haiku low identified the missing durable store and restart fixture for about one-thirtieth of the reported Opus cost on this pair. Higher Haiku effort added time and cost without changing either decision. Jev flagged the fault at 0.92 and abstained on the control at 0.63. An initial Jev harness attempt failed before contacting the service because the Node launcher depended on the parent PATH. The reported Jev arm uses the resolved Node executable. These are single observations with different cache states and concurrent host load. The easy text cases support testing Haiku low on harder historical packets before changing a reviewer default.

## Jev across all eleven components

One fixed triage question was run on each of the 22 public development cases with the corresponding component instructions. Using the plugin’s existing 0.30 and 0.70 cutoffs, Jev flagged ten of eleven faults and abstained on the setup fault. On eleven clean controls it cleared four, abstained on five, and incorrectly flagged the stickler and visual-reviewer controls at 0.91 and 0.77. The readiness pair above is included once in these totals. All 22 requests produced probabilities. Six abstentions were valid responses.

The broad screen made 14 correct decisions, two wrong decisions and six abstentions. In a route that sends flags and abstentions to a reviewer, only four clean controls could have avoided a read, even before accounting for the full reviews still required by the workflow. It supplied no defect localization or artifact verification. Keep the generic question in the experiment harness. The plugin uses narrow questions only when their answers can change the next check. The [case-level results](pilots/jev-workflow-triage.jsonl) retain the probabilities and latencies for alternative threshold analysis on development data.
