import argparse
import importlib.util
import json
from pathlib import Path
import tempfile
import subprocess
import sys
import unittest


def load(filename):
    path = Path(__file__).resolve().parents[1] / "scripts" / filename
    spec = importlib.util.spec_from_file_location("study", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class FlowStudyTest(unittest.TestCase):
    def test_concurrent_stage_reservations_charge_only_known_costs(self):
        runner = load("run-flow-study.py")
        with tempfile.TemporaryDirectory() as scratch:
            args = argparse.Namespace(output=Path(scratch), call_budget=0.5, max_claude_usd=1, max_codex_calls=1, host="claude")
            runner.ledger(args, True)
            runner.ledger(args, True)
            with self.assertRaises(RuntimeError):
                runner.ledger(args, True)
            runner.ledger(args, False, 0.125)
            runner.ledger(args, False)
            args.host = "codex"
            runner.ledger(args, True)
            with self.assertRaises(RuntimeError):
                runner.ledger(args, True)
            self.assertEqual(json.loads((args.output / "ledger.json").read_text()), {"claude": 0.625, "codex": 1})

    def test_worker_can_replay_and_correct_both_fixed_starters(self):
        fixture = load("prevention-flow-fixture.py")
        for family, added in (("labels", [["plain", "simple"]]), ("totals", [["bin", "-1"]])):
            with self.subTest(family=family), tempfile.TemporaryDirectory() as scratch:
                project = Path(scratch) / "project"
                fixture.prepare(project, family, 73)
                fixture.prepare_repair(project, family, 73)
                fixture.install_replay_check(project, family)
                def replay():
                    return subprocess.run([sys.executable, "-B", "verify-regressions.py"], cwd=project, text=True, capture_output=True)
                held = replay()
                self.assertEqual(held.returncode, 1, held.stderr)
                cases = json.loads((project / "cases.json").read_text())
                cases.append({"input": added, "expected": fixture.evaluate(family, added, "good")})
                (project / "cases.json").write_text(json.dumps(cases))
                fixed = replay()
                self.assertEqual(fixed.returncode, 0, fixed.stderr + fixed.stdout)

    def test_prevention_requires_fresh_transfer_and_preserved_controls(self):
        fixture = load("prevention-flow-fixture.py")
        for family, inputs in (
            ("dispatch", [[["a","b"]], [["v:z","y"],["v","z:y"]], [["v/z","y"],["v","z/y"]], [[" A","p"],["a","p"]]]),
            ("totals", [[["k","3"]], [["z","1"],["z","4"]], [["q","-3"]], [["Z","8"],["z","2"]]]),
            ("labels", [[["a","x"]], [["b","X"],["c","X"]], [["cat","Hi"],["CAT","Ok"]]])):
            with self.subTest(family=family), tempfile.TemporaryDirectory() as scratch:
                workspace = Path(scratch) / "project"
                fixture.prepare(workspace, family, 41)
                (workspace / "retrospective.md").write_text("Run replay.py in the test suite.")
                def deliver(records):
                    (workspace / "cases.json").write_text(json.dumps([
                        {"input": rows, "expected": fixture.evaluate(family, rows, "good")} for rows in records]))
                deliver(inputs)
                self.assertTrue(all(fixture.grade(workspace, family, 41).values()))
                original = json.loads((workspace / "incident.json").read_text())["input"]
                deliver([inputs[0], original])
                self.assertFalse(fixture.grade(workspace, family, 41)["escaped"])
                deliver([inputs[0], original + [["filler", "2"]]])
                self.assertFalse(fixture.grade(workspace, family, 41)["escaped"])
