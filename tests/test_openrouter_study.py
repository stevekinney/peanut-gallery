import argparse
import json
import importlib.util
import os
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/compare-openrouter-batches.py"
MODELS = ["google/gemini-2.5-flash-lite", "openai/gpt-4.1-nano"]


def run_study(split, output, *extra):
    result = subprocess.run(["python3", "-B", str(SCRIPT), "--output", str(output), "--usd-ceiling", "2",
                             "--models", *MODELS, "--split", split, "--dry-run", *extra],
                            cwd=ROOT, capture_output=True, text=True, check=True)
    return [json.loads(line) for line in result.stdout.splitlines()]


class OpenRouterStudyTests(unittest.TestCase):
    def test_workflow_and_transfer_are_public_and_blinded(self):
        with tempfile.TemporaryDirectory() as directory:
            workflow = run_study("workflow", Path(directory) / "workflow")
            transfer = run_study("transfer", Path(directory) / "transfer")
        self.assertEqual(len(workflow), 44)
        self.assertEqual(len(transfer), 12)
        self.assertEqual(len({row["packet"] for row in workflow}), 22)
        self.assertEqual(len({row["packet"] for row in transfer}), 6)
        self.assertTrue(all(row["status"] == "planned" and row["observed"] == [] for row in workflow + transfer))
        self.assertTrue(all(len(row["promptHash"]) == 64 for row in workflow + transfer))
        expected = {row["packet"]: row["expected"][0] for row in transfer}
        self.assertEqual(expected, {
            "holdout-a7": True, "holdout-b4": False, "holdout-c2": True,
            "holdout-d9": False, "holdout-e6": True, "holdout-f3": False,
        })

    def test_workflow_screen_arms_change_only_the_intended_input(self):
        specification = importlib.util.spec_from_file_location("study_runner", SCRIPT)
        runner = importlib.util.module_from_spec(specification)
        specification.loader.exec_module(runner)
        rows = json.loads((ROOT / "evaluations/workflow-screen-holdouts.json").read_text())
        original, focused, compact = [runner.workflow_packets("workflow-holdout", arm)
                                      for arm in ("original", "focused", "compact")]
        self.assertEqual(len(rows), 32)
        self.assertEqual(len({row["id"] for row in rows}), len(rows))
        self.assertEqual(len({row["family"] for row in rows}), 4)
        for family in {row["family"] for row in rows}:
            self.assertEqual(sorted(row["reason"] for row in rows if row["family"] == family),
                             ["act"] * 4 + ["quiet"] * 4)
        for row, old, new, short in zip(rows, original, focused, compact):
            self.assertEqual(old[1], new[1])
            self.assertNotEqual(old[2][0][0], new[2][0][0])
            self.assertEqual(new[2], short[2])
            self.assertEqual(short[1], row["packet"])
            self.assertTrue(old[1].endswith("\n\n" + row["packet"]))
            self.assertNotIn(row["witness"], old[1])
            self.assertNotIn(row["id"], old[1])
            self.assertEqual(old[2][0][1], row["reason"] == "act")

    def test_role_revision_resolves_paths_in_that_revision(self):
        specification = importlib.util.spec_from_file_location("study_runner", SCRIPT)
        runner = importlib.util.module_from_spec(specification)
        specification.loader.exec_module(runner)
        revision = "a" * 40
        shown = []

        # A revision from before components were retired: every component is still a skill or an agent there.
        def exists(command, **_):
            return subprocess.CompletedProcess(command, 1 if "retired-components" in command[-1] or "/agents/" in command[-1] else 0)

        def show(command, **_):
            shown.append(command[-1])
            return b"historical definition"

        with patch.object(runner.subprocess, "run", exists), patch.object(runner.subprocess, "check_output", show):
            packets = runner.workflow_packets("workflow", None, revision)
        self.assertTrue(shown)
        self.assertTrue(all(path.startswith(revision + ":plugin/skills/") for path in shown), shown)
        self.assertTrue(all(state.startswith("historical definition") for _, state, _ in packets))

    def test_replay_keeps_unavailable_confirmations_and_unknown_cost(self):
        output = subprocess.check_output(["node", str(ROOT / "scripts/score-workflow-screens.ts"),
                                          str(ROOT / "evaluations/pilots/workflow-screen-receipts.jsonl")], text=True)
        rows = {(r["name"], r["replicate"]): r for r in map(json.loads, output.splitlines())
                 if r["split"] == "workflow-holdout" }
        second = rows["conditional", 2]
        self.assertEqual((second["calls"], second["covered"], second["unavailable"]), (51, 13, 19))
        self.assertIsNone(second["costUsd"])
        self.assertEqual(rows["compact", 2]["correct"], 29)

    def test_dry_run_does_not_require_credentials_or_write_budget(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "study"
            run_study("transfer", output)
            self.assertFalse((output / "budget.json").exists())
            self.assertFalse((output / "budget.lock").exists())

    def test_provider_helper_has_price_guard_and_no_fallback(self):
        helper = (ROOT / "scripts/openrouter-study-client.ts").read_text()
        self.assertIn("provider.max_price", helper)
        self.assertIn("missing OpenRouter key", helper)

    def test_live_mode_requires_key_before_dispatch(self):
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run(["python3", "-B", str(SCRIPT), "--output", directory, "--usd-ceiling", "2",
                                     "--models", MODELS[0], "--split", "transfer"], cwd=ROOT,
                                    capture_output=True, text=True, env={k: v for k, v in os.environ.items() if k != "OPENROUTER_API_KEY"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("missing OPENROUTER_API_KEY", result.stderr)

    def test_pending_claim_is_not_replayed_as_a_receipt(self):
        specification = importlib.util.spec_from_file_location("study_runner", SCRIPT)
        runner = importlib.util.module_from_spec(specification)
        specification.loader.exec_module(runner)
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            path = folder / "receipt.json"
            path.write_text(json.dumps({"status": "claimed"}))
            with self.assertRaises(RuntimeError):
                runner.claim_task(folder, path, 0.01, 2)

    def test_live_call_records_valid_answer_and_isolates_child_credentials(self):
        specification = importlib.util.spec_from_file_location("study_runner", SCRIPT)
        runner = importlib.util.module_from_spec(specification)
        specification.loader.exec_module(runner)
        with tempfile.TemporaryDirectory() as directory:
            args = argparse.Namespace(output=Path(directory), split="development", mode="batch", replicate=1,
                                      max_tokens=256, max_input_bytes=12000, dry_run=False, usd_ceiling=2,
                                      workflow_screen=None)
            packet = runner.DEVELOPMENT[0]
            fake = subprocess.CompletedProcess([], 0, stdout=json.dumps({
                "answers": [{"verdict": "yes"}] * len(packet[2]), "model": "resolved-model",
                "usage": {"inputTokens": 10, "outputTokens": 4, "costUsd": 0.000001}}), stderr="")
            with patch.dict(os.environ, {"TYPESAFE_API_KEY": "must-not-reach-child", "OPENROUTER_API_KEY": "synthetic-openrouter-key"}), \
                 patch("subprocess.run", return_value=fake) as run:
                row = runner.call(args, MODELS[0], packet, list(range(len(packet[2]))))
            self.assertNotIn("status", row)
            self.assertEqual(row["observed"], [True] * len(packet[2]))
            self.assertEqual(row["resolvedModel"], "resolved-model")
            self.assertEqual(row["usage"]["costUsd"], 0.000001)
            child_request = json.loads(run.call_args.kwargs["input"])
            self.assertEqual(len(child_request["batch"]["questions"]), len(packet[2]))
            self.assertNotIn("expected", child_request)
            child_environment = run.call_args.kwargs["env"]
            self.assertNotIn("TYPESAFE_API_KEY", child_environment)
            self.assertEqual(child_environment["OPENROUTER_API_KEY"], "synthetic-openrouter-key")

    def test_failed_openrouter_result_is_not_reported_as_success(self):
        runner_spec = importlib.util.spec_from_file_location("study_runner", SCRIPT)
        runner = importlib.util.module_from_spec(runner_spec)
        runner_spec.loader.exec_module(runner)
        with tempfile.TemporaryDirectory() as directory:
            args = argparse.Namespace(output=Path(directory), split="development", mode="single", replicate=1,
                                      max_tokens=256, max_input_bytes=12000, dry_run=False, usd_ceiling=2,
                                      workflow_screen=None)
            packet = runner.DEVELOPMENT[0]
            fake = subprocess.CompletedProcess([], 0, stdout=json.dumps({"failed": True, "usage": {}}), stderr="")
            with patch("subprocess.run", return_value=fake):
                row = runner.call(args, MODELS[0], packet, [0])
                self.assertEqual(row["observed"], [])
                self.assertEqual(runner.call(args, MODELS[0], packet, [0]), row)

    def test_cache_hit_does_not_dispatch_again(self):
        runner_spec = importlib.util.spec_from_file_location("study_runner", SCRIPT)
        runner = importlib.util.module_from_spec(runner_spec)
        runner_spec.loader.exec_module(runner)
        with tempfile.TemporaryDirectory() as directory:
            packet = runner.DEVELOPMENT[0]
            base = dict(output=Path(directory), split="development", mode="single", replicate=1,
                        max_tokens=256, max_input_bytes=12000, dry_run=False, usd_ceiling=2, workflow_screen=None)
            args = argparse.Namespace(**base)
            fake = subprocess.CompletedProcess([], 0, stdout=json.dumps({"answers": [{"verdict": "yes"}],
                "model": "resolved-model", "usage": {}}), stderr="")
            with patch("subprocess.run", return_value=fake):
                original = runner.call(args, MODELS[0], packet, [0])
            with patch("subprocess.run") as dispatch:
                self.assertEqual(runner.call(args, MODELS[0], packet, [0]), original)
                dispatch.assert_not_called()


if __name__ == "__main__":
    unittest.main()
