# Research corpus inventory

The November 28 snapshot contains 2,072 original research files and 3,095 additional files expanded from five evidence archives. The combined 5,167 files include 1,138 images. Counts include inputs, answer keys, judgments, tools and repeated measurements. They do not represent independent test cases.

The importer mirrors the Agentic Engineering directory into `evaluations/corpus/`, preserving the original paths and archive bytes. Expanded archives live under `archives/` at the corresponding source-relative path. System metadata, dependency caches and active Git metadata are excluded from the expanded copies. The plan/work exporter reads the synthetic fixture's history from the original archive when preparing a candidate.

| Research material | What to compare | Location inside the corpus |
| --- | --- | --- |
| Planted readiness and contract-review cases | Eight planted, two clean and two near-miss cases per workflow. Check grants of readiness, unnecessary questions, missed criteria and unsupported claims. | `archives/Archive/Research/Plan and Work Evaluation/` |
| Interface conformance and screenshot differences | Twenty-four interface builds with agreed rows and twelve screenshot pairs split evenly among intended change, defect and rendering noise. Includes captured DOM and screenshots. | Same plan/work archive, under `plan-work-eval/cases/` and `plan-work-eval/captures/` |
| Historical planning and handoffs | Reconstructed issue inputs, paired truth files, project snapshots, full versus trimmed packets, dispatch briefs, blinded judge outputs and run maps. Historical replays can require an authorized checkout at the manifest revision. | `Archive/Research/Cases/`, `Archive/Research/Outputs/` and adjacent judgments |
| Implementation review | Candidate contracts, real consumer evidence, escaped defects, clean controls and comparison with recorded bot reviews. Use the case manifest to select a revision before inspecting its truth. | `Archive/Research/Cases/` and the review judgments in `Archive/Research/` |
| Evidence and routing decisions | Development, holdout, transfer, confirmation, challenge and stage-specific packets. Includes typed-judgment experiments, receipt checks, negative examples, and historical raw predictions. | `Archive/Research/Review Signal Trial/` and `Archive/Research/Jev Backtest/` |
| Visual rules and counterexamples | Split datasets, case index, labeled captures, reference comparisons, acceptable variation and design patterns. Compare false alarms on near misses as well as missed defects. | `Design Review Examples and Antipatterns/` and `UI Patterns/` |
| Corrected visual evaluations | Frozen keys, corrected fixtures, reference manifests, row-level judgments, ownership states, operational and screenshot-only challenges. Use the corrected key with its matching revision. | `fresh-review-challenge/corrected-v2/`, `operational-challenge/`, `status-ownership/` and `screenshot-only-replay/` under the visual corpus |
| Infrastructure and workflow probes | Host discovery and startup, hooks, approval observations, CLI output comprehension, CI survey, evidence rendering, delivery trials and the stack evaluation rubric. The notes record which probes require a particular host or environment. | `Research/MCP Host Spikes/`, `Archive/Research/` and the root rubric |
| Experimental history | Raw journals, scoring harnesses, blinded assignments, usage measurements and superseded keys support rescoring and investigating disagreements. | The research evidence index at the corpus root and the five original archives with their expanded directories |

Use the [replay guide](README.md) for the offline commands. The originals also retain their historical scripts and environment assumptions.
