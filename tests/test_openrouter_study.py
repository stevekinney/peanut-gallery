import json
import importlib.util
import os
import subprocess
import tempfile
import unittest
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

    def test_dry_run_does_not_require_credentials_or_write_budget(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "study"
            run_study("transfer", output)
            self.assertFalse((output / "budget.json").exists())
            self.assertFalse((output / "budget.lock").exists())

    def test_provider_helper_has_price_guard_and_no_fallback(self):
        helper = (ROOT / "plugin/skills/planning/scripts/openrouter.ts").read_text()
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


if __name__ == "__main__":
    unittest.main()
