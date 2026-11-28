# Scheduling and fresh issue workers

The delivery coordinator reads Linear, selects from a deterministic snapshot, reserves each eligible issue and hands it to a fresh worker. The live model trials used public synthetic tasks. Linear writes, remote CI, pull request merges and production releases were outside the trial. The packaged selector is executable; the coordinator carries out the project loop using the host’s Linear connection, worktrees and verified delivery procedure.

## Scheduling

We generated two sets of 48 seven-issue projects with native blocker edges, overlapping write paths and a mix of tied and different owner priorities. Each simulated issue took one time unit. At each wave the trial independently checked that every dependency was complete, no scopes overlapped, and the selected group fit the available slots. It then advanced the completed snapshot. The exact oracle enumerated all legal subsets and completion orders, ignoring the requirement to favor higher-priority work. It supplies a throughput lower bound. A second oracle required every wave to include at least one currently highest-priority issue; its totals were 199 and 170 waves, respectively.

| Worker slots | Projects | Serial waves | Priority-only first fit | Delivery selector | Exact minimum | Projects at minimum |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 48 | 336 | 204 | 200 | 199 | 47 |
| 3 | 48 | 336 | 174 | 171 | 169 | 46 |

All 672 issue completions passed the independent legality check. The selector finished within one wave of the oracle on each remaining project. Most of the benefit came from using free slots for independent work. Ranking by downstream dependency chain saved seven more waves across both sets relative to priority-only first fit. Real durations, worker availability, implicit shared interfaces and CI contention can change these comparisons. Prefer accurate issue footprints and live replanning over more expensive model-based scheduling.

Reproduce both comparisons offline:

```sh
node scripts/study-delivery-scheduling.ts 2 728091
node scripts/study-delivery-scheduling.ts 3 398477
```

## CI grouping

Two local Git projects implemented the same three independent file contracts. The control used three candidate commits; the treatment integrated two compatible issues on one candidate and kept a third delivery boundary separate. At each head a full gate read every file from its committed blob and checked the expected state. Both arms ended at tree `171b8f4657b7548db5c9a3970655d211fa08f57e` with all three criteria met. The separate route ran three gates; the grouped route ran two. These are executed local gate counts. One saved candidate gate does not predict GitHub Actions minutes or establish that arbitrary issues should share a pull request. Reproduce with `python3 -B scripts/study-delivery-ci.py`.

## Native implementation

Each host started with the same defective Python project. A fresh worker implemented a public formatter; after an independent check passed, a second worker implemented its dependent caller. The second charter received the prerequisite’s verified file hash. The coordinator checked file scope and both requirements, including a substituted formatter that exposed any caller that reimplemented the transformation. All four pre-change checks failed; all four candidates passed on the first worker attempt. Each worker operated in its own fresh model session; the coordinator retained the disposable project between issues to test the dependent handoff. This exercises implementation and handoff on two small changes per host. It does not isolate an accuracy advantage of fresh sessions over resumed sessions.

Claude Haiku low reported $0.00484347 for two workers. Codex Luna low reported 244,407 input tokens including 197,760 cache reads and 959 output tokens for two workers. Codex supplied no billed dollar amount. Both hosts used their sign-ins. [Worker receipts](pilots/delivery-workers.json) and [worker trial](../scripts/study-delivery-workers.py).

## Advisory routing

The [matched packet trial](orchestration-trials-20261128/report.md) compares each host’s native default against explicitly permitted OpenRouter, including missing-proof and bounded-retry cases. Retry history belongs to the coordinator’s execution record. A successful handoff decision alone does not establish that the model correctly counted attempts.

The selector always runs locally. Start in the current host, use a cheap native worker for bounded implementation with inexpensive executable checks, and preserve the required specialist review. Only invoke an external advisory model when the user explicitly permits the packet and its answer could eliminate a separate read. If the key or provider is unavailable, the restricted helper tries only the current host; the coordinator continues manually if it also fails. Packaging tests exercise both native hosts with external credentials already present, the opt-in success path, and provider failure.

### Fresh packaged screens

Four initial packets asked about deployment evidence, authorized investigation, an existing worker lease and a changed base. With a generic yes/no question, signed-in Haiku scored 4/4, Luna 2/4 and Gemini Flash Lite 1/4. Reusing the plugin’s existing fixed next-action question on those same packets produced 4/4, 4/4 and 2/4 respectively. The new host-restricted invocation supports that exact question with `--next-action`.

| Fixed question | Calibration | Four new confirmation packets | Confirmation cost |
| --- | ---: | ---: | ---: |
| Claude Code Haiku | 4/4 | 4/4 | Native helper supplies no dollar figure |
| Codex Luna low | 4/4 | 4/4 | Native helper supplies no dollar figure |
| OpenRouter Gemini Flash Lite | 2/4 | 2/4 | $0.0000763 reported |
| OpenRouter GPT-4.1 mini | 2/4 | 1/4 | $0.0003468 reported |

Both external models failed to flag a candidate using its parent’s receipt and a dependent issue treating a canceled release as delivered. GPT-4.1 mini also flagged a legitimate investigation of an existing lease. These were one-shot matched calls, not tool-using code reviews. The packet schema matters: Gemini’s 4/4 decisions on the separate structured task did not carry over to the binary handoff screen. A more expensive model did not repair this. Keep claim/close gates local and discretionary handoff interpretation native; external judgments can suggest a check when the user opts in and the coordinator can verify the result.

The [comparison runner](orchestration-trials-20261128/compare-packet-routes.py) freezes the generic, calibration and confirmation inputs. The [generic](orchestration-trials-20261128/packaged-holdouts.jsonl), [calibration](orchestration-trials-20261128/packaged-calibration.jsonl), [confirmation](orchestration-trials-20261128/packaged-confirmation.jsonl), [mini calibration](orchestration-trials-20261128/mini-calibration.jsonl) and [mini confirmation](orchestration-trials-20261128/mini-confirmation.jsonl) receipts retain each answer and actual provider. Each set contains only four unique cases. These results support a routing decision for this workflow; they do not measure account-wide spend or prove a general model ranking.

Across these probes the available OpenRouter charges total $0.0010629. The two native Claude workers and four default-Claude structured reads reported $0.12278627 together. The delegated external arm, signed-in Codex sessions and host-restricted native binary screens did not expose comparable billed amounts. The totals are partial provider telemetry. To score the fixed-question confirmation offline, run `python3 -B evaluations/orchestration-trials-20261128/compare-packet-routes.py --score --round confirmation evaluations/orchestration-trials-20261128/packaged-confirmation.jsonl`.

## Implementation and verification files

- [Planning entry point](../plugin/skills/planning/SKILL.md), [delivery entry point](../plugin/skills/delivery/SKILL.md), [coordinator procedure](../plugin/skills/delivery/references/project-loop.md) and [user-facing overview](../README.md).
- [Batch selector](../plugin/skills/delivery/scripts/plan-batch.ts), [host-restricted advisory helper](../plugin/skills/planning/scripts/typed-judgments.ts) and [explicit opt-in for external behavior review](../plugin/skills/delivery/scripts/review-behavior.ts).
- [Scheduler regressions](../tests/plan-batch.test.ts), [provider isolation tests](../tests/typed-judgments.test.ts), [behavior routing tests](../tests/behavior-review.test.ts) and [installed-host checks](../scripts/verify-hosts.ts).
- [Scheduling oracle](../scripts/study-delivery-scheduling.ts), [CI grouping trial](../scripts/study-delivery-ci.py), [worker trial](../scripts/study-delivery-workers.py), [worker receipts](pilots/delivery-workers.json), [advisory trial files](orchestration-trials-20261128) and the [evaluation index](README.md).
