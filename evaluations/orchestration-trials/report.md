# Matched orchestration trial

This small study used four public synthetic issue packets—clean handoff, missing proof requiring stop, one explicitly bounded retry, and a restart-proof defect—at revision `fcf652976fbbfae9c6fba7c51e58486920a93163`. Each receipt identifies its fixture and records the prompt hash. No private data, tracker writes, pushes, or worker edits were used.

## Protocol

Each case was run in a fresh temporary read-only context through signed-in Claude Code with its default model, signed-in Codex with its default native model, and the explicitly opted-in OpenRouter delegation path using `google/gemini-2.5-flash-lite`. The prompt required structured `decision`, `handoff`, `retry`, and `reason` fields. The four native calls per host and four OpenRouter calls were independent. The packaged planning helper was also exercised with `--host codex --allow-openrouter` and a one-question public packet. The direct API receipts identify the returned model; the delegate records the requested slug.

Run the original mixed-provider trial from its historical checkout, in a credentialed environment with a new output directory for each repeat. The packaged helper command below requires the historical helper available at `ca21792e6f1c95f74a86b5074b0b33d8ab0c086b`.

```sh
python3 -B evaluations/orchestration-trials/run.py --arms native --output /tmp/delivery-native-repeat
python3 -B evaluations/orchestration-trials/run.py --arms openrouter --openrouter-model google/gemini-2.5-flash-lite --output /tmp/delivery-delegate-repeat
printf '%s\n' '{"state":"…","questions":["Does this require stopping before handoff?"]}' | node plugin/skills/planning/scripts/typed-judgments.ts --host codex --allow-openrouter
python3 -B evaluations/orchestration-trials/run.py --arms openrouter --openrouter-direct --openrouter-model google/gemini-2.5-flash-lite --output /tmp/delivery-direct-repeat
```

## Results

All 12 answered calls got the expected stop/proceed decision and handoff (`12/12`). Claude also preserved the bounded retry count (`4/4`). Codex and Gemini both treated the successful second attempt as no retry (`3/4` retry fields exact each); their decision and handoff remained correct. This is a useful boundary: a green handoff verdict did not prove that the worker represented the retry history precisely.

Claude resolved as `claude-opus-5-5` and reported `$0.1179428` across four calls. Codex resolved through its native default and reported 25,234–25,245 input tokens and 42–64 output tokens per call, with no provider cost in the receipt. The delegate requested `google/gemini-2.5-flash-lite`; its receipts reported 64,672 input tokens and 2,037 output tokens across four calls, but no provider charge. The separate packaged helper returned provider `openrouter`, model `google/gemini-2.5-flash-lite`, 75 input tokens, 6 output tokens, and provider-reported `$0.0000099`.

The initial direct API probes were retained as error records: the GLM request returned HTTP 404, and the first Gemini request used an overly low completion cap and also returned HTTP 404. After diagnosing that cap, the one permitted rerun used prompt `$0.20/M`, completion `$0.60/M`, request `$0`, and `max_tokens=180`; all four Gemini calls answered with the expected decision and handoff (`4/4`), retry exactness `3/4`, 520 prompt and 247 completion tokens, and reported cost `$0.0001508`. The exact packaged helper receipt shows only OpenRouter in `attempts`, proving the host restriction and explicit opt-in; the older unrestricted helper receipt is retained separately and is not used for this claim.

## Limits

This is four correlated synthetic packets per arm, not an implementation benchmark. The native arms used tools disabled and therefore measure structured packet judgment, not real file edits or executable postchecks. OpenRouter delegation usage included the host's instruction context, while the direct helper call was much smaller, so token totals are not API-equivalent. Cost is only comparable where the provider reported it. Retry fidelity was tested in one case and should not be generalized. Raw receipts are in `native-and-openrouter-baseline.jsonl`, `openrouter-delegation.jsonl`, `gemini-direct-confirmation.jsonl`, and `packaged-helper/receipt-codex-allow-openrouter.json`.
