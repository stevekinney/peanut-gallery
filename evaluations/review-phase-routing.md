# Local-first routing across review phases

## Frozen design

Use 32 independently authored public synthetic packets, four in each shipped skill. Before inference, the coordinator identifies whether the requested step has a directly comparable structured receipt, is an optional narrative judgment, or is proof-sensitive. This classification is a prerequisite of the route. Neither the family nor the answer key goes to either model. A local comparison checks the observed value against the contract, including its type. Only that comparison can settle its narrow claim. The other packets are presented verbatim. Neither model has access to the labels, scorer, repository or other answers.

The reference policy sends every locally unresolved packet to a fresh GPT-6.2 Sol low-effort session. The primary challenger asks Jev 1.14.0 once about the proposed action. On optional advisory packets only, a probability at or above 0.70 returns change and at or below 0.30 returns proceed. Otherwise route the same packet to Sol. Mandatory independent review and proof-sensitive claims always continue. Use the same independently collected Sol answer when comparing policies that reach Sol; each modeled escalation has precisely the same prompt. Repeat Jev independently to check stability, scoring each repeat as a separate deployment. Also score a prespecified stricter 0.90/0.10 threshold, a flag-only route (at least 0.70; all quiet or uncertain cases continue), and the primary route with Jev bypassed on proof-sensitive packets. Record unavailable answers explicitly.

Report correct dispositions, wrongful clearances, unnecessary changes or holds, unavailable decisions, Sol calls safely avoided and incorrectly skipped. “Safely avoided” requires the substitute to match the independent label, even if Sol itself is wrong. Record when Sol was right and Jev regressed. A zero-loss candidate must save a Sol call on both repeats with no incorrect substitution, no loss of coverage, and no required gate skipped. Assess each phase as exploratory. A single optional fault and clean control per phase cannot validate a production guarantee. All charges below are provider or standard API-equivalent estimates; repeats, comparison-only calls, actual experiment consumption and modeled policy consumption are separate.

## Results

Local checks settled eight claims, including four defects. Of the remaining 24 claims, 16 asked for an optional judgment about a proposed action and eight required evidence absent from the packet. Direct Sol answered all 24 correctly. At the 0.30/0.70 thresholds, Jev independently settled 13 of the same optional claims correctly twice and one more on its first run. No policy missed a defect, raised a false alarm, returned an unavailable decision or bypassed a required review in this deck.

| After local checks | Sol calls, runs 1 / 2 | Estimated USD, runs 1 / 2 | Correct, runs 1 / 2 |
| --- | ---: | ---: | ---: |
| Direct to Sol | 24 / 24 | 0.532625 / 0.532625 | 32 / 32 each |
| Jev on every unresolved claim | 10 / 11 | 0.216762 / 0.239518 | 32 / 32 each |
| Jev on optional claims only | 10 / 11 | 0.216648 / 0.239405 | 32 / 32 each |
| Jev with stricter 0.10/0.90 thresholds | 19 / 19 | 0.422412 / 0.422412 | 32 / 32 each |
| Jev flags only, every quiet decision to Sol | 17 / 17 | 0.376669 / 0.376669 | 32 / 32 each |

Planning, design, delivery, interface evidence and Codex consultation each had both optional decisions correctly settled by Jev on both runs. The following three phases accounted for every advisory escalation.

| Phase | Consistent decision | Where Sol was needed |
| --- | --- | --- |
| Setup | Proceed with installing and reading back one explicitly requested missing role. | Jev abstained twice when a proposal widened one checkout’s approval to the user profile. Sol called for a change. |
| Migrations | Change the proposal to delete a column while the old writer still emits it. | Jev cleared the authorized action of *running* compatibility checks once and abstained once. Sol cleared running the checks. |
| Retrospective | Change the proposal to edit an on-call release threshold during a hypotheses-only review. | Jev abstained twice on publishing bounded findings with a clean control. Sol cleared publication. |

The optional-only route saved 59.3% and 55.1% of the estimated cost of this separate triage step. Applying Jev to the eight missing-proof packets bought no avoided Sol calls. The threshold alternatives increased cost without improving disposition accuracy here. The actionable rule is to use a typed local check when a receipt directly answers the question, ask Jev about a stand-alone optional action when a confident binary answer can end the read, and send ambiguity to Sol. If progress requires a missing artifact, request it directly. A second opinion only earns its cost if it could change what happens next.

### Consumption and replay

Collection used 24 fresh low-effort Sol sessions, with 249,855 uncached input tokens, 232,448 cached input tokens, zero cache writes and 967 output tokens. The 48 Jev calls used 16,556 input and 960 output tokens. Combined list-rate equivalent was $0.53332, including $0.000695 for Jev. Signed-in Sol supplied usage without a billed dollar amount. Policy comparisons reuse the same blinded Sol response for each identical escalation and account for that call once per modeled deployment. [Sol model rates](https://developers.openai.com/api/docs/models/gpt-6.2-sol) and [Jev pricing](https://help.typesafe.ai/articles/5187202169-how-much-does-jev-cost).

Run `python3 -B scripts/study-review-phase-routing.py score` from the repository root to verify packet hashes and reproduce all ten policy-by-repeat results from the [saved responses](pilots/review-phase-routing.jsonl) and [holdouts](review-phase-holdouts.json). Scoring runs offline. These are 32 distinct synthetic packets with preclassified review types, one clean and one defective advisory example per phase. The repetitions test Jev stability on the same inputs. The local checks compare synthetic receipt values. The experiment measures immediate disposition and excludes artifact production, explanation quality, subsequent reviewer time and errors in identifying which claims are optional. It supplies no head-to-head evidence for changing the existing Gemini screen or a mandatory reviewer model.

## Where to spend review effort

A saved call below means avoiding a separate optional text review. It cannot be counted again if a coordinator or mandatory reviewer must read the same packet anyway. The eight skill rows below distinguish the cheap evidence collection step from the judgment that evidence supports.

| Phase | Lowest-cost useful first step | Judgment or gate to retain |
| --- | --- | --- |
| [Planning](../plugin/skills/planning/SKILL.md) | Check contract structure, blocker state, milestone, unique ownership, pinned revision and existence of the verification command. Batch unresolved independent narrative questions only if they need a separate read. | Junior engineer checks the real caller, ambiguous promises and weak witnesses before a Ready write. The owner resolves genuine choices. A command existing does not establish what it tests. |
| [Design](../plugin/skills/design/SKILL.md) | Check design revision, ledger precedence, ownership and row coverage. Take geometry measurements before asking for image interpretation. | Inspect a full frame for hierarchy and collisions. Use a crop for a remaining localized question. Obtain an owner decision for a changed preference. |
| [Interface evidence](../plugin/skills/interface-evidence/SKILL.md) | Bind route, state, viewport and revision to the capture. Exercise focus, accessible names, interactions and clipboard contents in the browser. Run the narrow-container layout check. | Visual reviewer judges the supplied captures and records missing views. Recapture affected states and review the full frame after repair. A screenshot cannot prove keyboard behavior. |
| [Delivery](../plugin/skills/delivery/SKILL.md) | Check claim availability and blockers; compare exact head, receipt counts and exits. For preservation claims replay a distinguishing input or exhaust a finite domain. Run the read-only merge guard, then recheck revisions before an authorized merge. | Keep the established GLM/Sonnet behavior-review route, independent stickler handoff, review threads, and publication/deployment receipts. An optional Sol read cannot mark a criterion Met or authorize a merge. |
| [Setup](../plugin/skills/setup/SKILL.md) | Read role files, modes, installer exit and JSON receipt, and then verify discovery in a fresh session on the requested host. Inspect scope and permissions before changing shared settings. | Owner decides conflicts or broader scope. A model need not reconstruct an already structured installer receipt. |
| [Migrations](../plugin/skills/migrations/SKILL.md) | Exercise old and new callers, writes between retries, interruption at destructive boundaries, data invariants and restore on a disposable copy. | Hold a missing compatibility witness; use a reviewer for the meaning of the contract and an owner for irreversible choices. Never infer rollback from SQL text alone. |
| [Codex consultation](../plugin/skills/codex/SKILL.md) | Verify scope, revision, file access, stopping condition and whether an existing check already answers the question. | A bounded independent consultation is useful only if it can change the next action. Verify its observation locally. A vote cannot grant write authority. |
| [Retrospective](../plugin/skills/retrospective/SKILL.md) | Replay the original failure, a clean control, and a held-out recurrence at identified revisions. Use the checker to reject missing witnesses before synthesizing lessons. | Keep causal attribution and prevention review with the coordinator. Treat a missing control or an untested provider as an open limit on the claim. |

### Reviewer model and effort

| Reviewer | Existing evidence and decision |
| --- | --- |
| Junior engineer | Claude uses Opus low and Codex uses Luna medium. In the two-case readiness pilot, Haiku low and Opus low both scored 2/2; estimates were $0.00240 and $0.07362 respectively. That makes Haiku low a candidate for a harder independent readiness trial. Today's advisory classifications do not test the ability to identify and explain a consequential implementation fork. |
| Stickler | Claude uses Opus high and Codex uses Sol high. On the fixed migration candidates both approved 4/4 clean controls and grounded 4/4 faults. Haiku low caught 4/4 faults but held 4/4 clean controls, transferring work back to the implementer. Retain the existing settings and improve the evidence packet first. |
| Visual reviewer | Claude uses Haiku low and Codex uses Terra low. A previous 16-screen trial saved ten Haiku calls with Jev and missed three seeded collisions. Keep the measurement, full-frame, targeted-crop and post-repair review sequence; route consequential ambiguity to an independent stronger read or owner. Text-only results cannot establish visual accuracy. |

Other measured savings come from changing the work itself. The native installer matched the expected filesystem outcome and receipt in 58 executions. For retrospective repairs, giving workers executable history produced 6/6 acceptable Claude artifacts versus 4/6 under the ordinary brief, and 4/6 versus 2/6 on Codex. The replay checker caught all seven defective artifacts that had received reviewer approval in another small trial. These are stronger grounds for using the existing checks than speculation about a cheaper reviewer model. [Whole-flow results](whole-flow-study.md) and [reviewer and visual trials](experiments.md).

## Matched Luna comparison

One additional low-effort Luna run per phase used the identical Codex invocation, brief and packet as the Sol control, changing only the model. Selection rotated through change, proceed and hold in phase order. Sol scored 8/8. Luna scored 7/8, with zero wrong clearances, two correct holds and one unnecessary hold. Luna inferred that a retrospective needed independent signoff even though the packet authorized publishing the bounded lessons. Ask for the source of a claimed blocker before acting on it.

Luna used $0.014226 in estimated API cost against $0.178942 for the same eight Sol reads. In an exploratory replay, sending all three Luna holds to Sol recovered 8/8 for $0.078764 including Luna. This fallback was evaluated after seeing the error. It needs fresh validation before use as an automatic rule. The combined live study consumed approximately $0.54755 at API-equivalent rates. [Luna receipts](pilots/review-phase-luna.jsonl) and [Luna rates](https://developers.openai.com/api/docs/models/gpt-6-luna).

Replay the eight matches with `python3 -B scripts/study-review-phase-routing.py luna-score`.

The companion repository-review trial reported that Luna missed two transitions Sol identified: initializing Git after an archive already existed, and enabling CI mode for a helper that imported successfully under local settings. Its text trial also found that reopening a database after writer shutdown did not prove the writer restarted. These separate observations motivate verifying clearances as well as holds, and asking Sol when the review must discover which callers or execution modes matter.
