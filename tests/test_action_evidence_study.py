import os
from pathlib import Path
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/study-action-evidence.py"
RECEIPTS = ROOT / "evaluations/pilots/action-evidence-development.jsonl"


class ActionEvidenceStudyTests(unittest.TestCase):
    def test_collect_missing_key_fails_before_ledger_or_receipt_mutation(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            ledger = folder / "ledger"
            ledger.mkdir()
            receipt = folder / "receipts.jsonl"
            before = sorted(path.relative_to(folder).as_posix() for path in folder.rglob("*"))
            environment = {key: value for key, value in os.environ.items() if key != "OPENROUTER_API_KEY"}
            result = subprocess.run(
                ["python3", "-B", str(SCRIPT), "collect", "development", str(receipt),
                 "--ledger", str(ledger), "--ceiling", "0.15"],
                cwd=ROOT, capture_output=True, text=True, env=environment,
            )
            after = sorted(path.relative_to(folder).as_posix() for path in folder.rglob("*"))
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("missing OPENROUTER_API_KEY", result.stderr)
            self.assertEqual(after, before)

    def test_score_replays_without_credentials(self):
        environment = {key: value for key, value in os.environ.items() if key != "OPENROUTER_API_KEY"}
        result = subprocess.run(
            ["python3", "-B", str(SCRIPT), "score", "development", str(RECEIPTS)],
            cwd=ROOT, capture_output=True, text=True, env=environment,
        )
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
