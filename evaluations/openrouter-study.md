# OpenRouter routing study

This report is a sanitized recomputation from the raw receipts in `evaluations/local-runs/openrouter-batches-20261128` and `evaluations/local-runs/openrouter-workflows-20261128` on 2026-11-28. The shareable per-call numerical receipts are in [`evaluations/pilots/openrouter-routing.jsonl`](pilots/openrouter-routing.jsonl). They contain no prompts, answer text, or private corpus data.

## Outcome

The early eight-model screen covered the four development packets of four questions each. Scores were Claude 15/16, Solar 14/16, Gemma 14/16, Qwen 14/16, Nano 14/16, Gemini 13/16, Mini 12/16, and DeepSeek 3/16 with 12 unavailable questions. The later workflow screen covered all 22 public workflow cases. The holdout batch receipts include rotations r1–r3, with the r1 singleton comparison retained for the same question set. The transfer replay covered six fresh cases, three repeated runs, and the three workflow finalists. Qwen also had a separate three-replicate batch holdout.

| Population | Model | Correct / questions | Wrong | Unavailable | False quiet | False act | Reported charge | Gross reservation |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Workflow | Qwen 3.5 9B | 20 / 22 | 2 | 0 | 1 | 1 | $0.001733545 | $0.022791600 |
| Workflow | Gemini 2.5 Flash Lite | 18 / 22 | 4 | 0 | 3 | 1 | $0.002144200 | $0.037761920 |
| Workflow | Solar Mini 4.5 | 15 / 22 | 7 | 0 | 0 | 7 | $0.000229620 | $0.007006440 |
| Transfer, 3 runs | Gemini 2.5 Flash Lite | 18 / 18 | 0 | 0 | 0 | 0 | $0.000207800 | $0.007089600 |
| Transfer, 3 runs | Qwen 3.5 9B | 12 / 18 | 6 | 0 | 6 | 0 | $0.000166730 | $0.003768600 |
| Transfer, 3 runs | Solar Mini 4.5 | 11 / 18 | 7 | 0 | 0 | 7 | $0.000042360 | $0.001268820 |
| Qwen batch holdout, 3 runs | Qwen 3.5 9B | 93 / 96 | 3 | 0 | — | — | $0.000364760 | $0.005699400 |

We selected Gemini for the optional advisory route. It answered all six transfer cases correctly on each of three runs. Qwen led the workflow screen, then missed the need to escalate in six transfer responses. The Qwen fixed-evidence holdout was added after seeing its workflow score. Solar over-escalated on both sets, with zero workflow and transfer false quiet decisions, but seven false acts in each workflow/transfer population.

## Batch versus singleton

The matched holdout questions were run in batch and singleton modes for the same three models. Batch results below use batch replicate 1; singleton results combine the four single-question files for that same replicate and packet set.

| Model | Batch | Singleton | Singleton unavailable | Batch charge | Singleton charge reported |
| --- | ---: | ---: | ---: | ---: | ---: |
| Gemini 2.5 Flash Lite | 31 / 32 | 32 / 32 | 0 / 32 | $0.0001909 | $0.0003789 |
| Solar Mini 4.5 | 31 / 32 | 30 / 32 | 0 / 32 | $0.00003109 | $0.00007621 |
| Claude Haiku 4.5 | 32 / 32 | 11 / 32 | 20 / 32 | $0.003806 | $0.003580 (incomplete) |

## Accounting and limits

Across all 388 numerical receipts, reported provider charges total `$0.050463690`. Gross pre-dispatch reservations total `$1.209349860`; after released reservations, the two persistent ledgers retain `$0.307856470` (`$0.259481055` batch ledger plus `$0.048375415` workflow ledger). The ledger includes known charges and reserves the full bound for 24 calls with missing billing data.

Gemini batching roughly halved the measured charge for the same 32 evidence questions. One unsupported conclusion still slipped through. Use local assertions where evidence is measurable, and combine a few related questions when a separate advisory screen is warranted.

The workflow and transfer populations are small synthetic studies. The six transfer cases were deliberately repeated three times, so they are not independent estimates. Provider errors and missing charges can be distinguished from wrong verdicts, but an error’s eventual dollar charge is not observable when the provider omits usage. The batch and singleton comparison also has model-specific unavailable receipts, especially Claude singleton. These results do not establish broad efficacy or replace production monitoring.

## Reproduction

The runner uses the isolated planning OpenRouter helper, provider price caps, locked reservations, and no fallback. Dry-run is zero-network. Recompute the public workflow and transfer populations with separate output directories as follows:

```sh
python3 -B scripts/compare-openrouter-batches.py --output /tmp/openrouter-workflow --usd-ceiling 2 --models qwen/qwen3.5-9b google/gemini-2.5-flash-lite upstage/solar-mini-4-5 --split workflow --dry-run
python3 -B scripts/compare-openrouter-batches.py --output /tmp/openrouter-transfer --usd-ceiling 2 --models qwen/qwen3.5-9b google/gemini-2.5-flash-lite upstage/solar-mini-4-5 --split transfer --dry-run
```
