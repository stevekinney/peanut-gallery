import argparse
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path


def load():
    path = Path(__file__).resolve().parents[1] / "scripts" / "study-coordinator-implementation.py"
    spec = importlib.util.spec_from_file_location("coordinator_study", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class CoordinatorImplementationTest(unittest.TestCase):
    def test_offline_arms_share_fixture_and_pass_independent_gate(self):
        study = load()
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            for arm in study.ARMS:
                args = argparse.Namespace(arm=arm, family="identifier", output=output, replicate=1, host="codex",
                                          cheap_model="cheap", cheap_effort="low", strong_model="strong",
                                          strong_effort="high", call_budget=.5, max_claude_usd=0,
                                          max_codex_calls=0, live=False, started=0)
                receipt = study.run(args)
                self.assertTrue(receipt["accepted"])
                self.assertTrue(receipt["verification"]["passed"])
                self.assertEqual(receipt["stages"][-1]["stage"], "implement")
                saved = json.loads((output / f"identifier-{arm}-r1" / "receipt.json").read_text())
                self.assertEqual(saved["artifactHash"], receipt["artifactHash"])

    def test_fixture_rejects_the_unimplemented_starter(self):
        study = load()
        with tempfile.TemporaryDirectory() as temporary:
            project = Path(temporary) / "project"
            study.prepare(project, "identifier")
            with tempfile.TemporaryDirectory() as trusted:
                grader = Path(trusted) / "grade-identifier.py"
                grader.write_text("raise SystemExit(1)\n")
                self.assertFalse(study.verify(project, "identifier", Path(trusted))["passed"])

    def test_offline_migration_family_uses_sqlite_oracle(self):
        study = load()
        with tempfile.TemporaryDirectory() as temporary:
            args = argparse.Namespace(arm="coordinated", family="migration", output=Path(temporary), replicate=1,
                                      host="codex", cheap_model="cheap", cheap_effort="low", strong_model="strong",
                                      strong_effort="high", call_budget=.5, max_claude_usd=0, max_codex_calls=0,
                                      live=False, started=0)
            self.assertTrue(study.run(args)["accepted"])


if __name__ == "__main__":
    unittest.main()
