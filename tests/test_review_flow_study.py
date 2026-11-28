import argparse
import importlib.util
from unittest.mock import patch
import tempfile
from pathlib import Path
import unittest

SPEC = importlib.util.spec_from_file_location("review_study", Path(__file__).resolve().parents[1] / "scripts/review-flow-study.py")
STUDY = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(STUDY)


class ReviewFlowStudyTests(unittest.TestCase):
    def test_dry_run_allows_live_repeat_with_the_same_case_and_never_dispatches(self):
        with tempfile.TemporaryDirectory() as directory:
            args = argparse.Namespace(output=Path(directory), host="codex", model="luna", effort="low", seed=23,
                                      family="inventory", replicate=1, bound=False, live=False)
            with patch.object(STUDY.RUNNER, "invoke", return_value={"ok": True, "decision": "PASS"}) as invoke:
                STUDY.compare(args)
                invoke.assert_not_called()
                args.live = True
                self.assertEqual([row["correct"] for row in STUDY.compare(args)], [True, False])
                self.assertEqual(invoke.call_count, 2)
                with self.assertRaises(FileExistsError):
                    STUDY.compare(args)

    def test_matching_evidence_and_independent_oracle(self):
        for family in ("inventory", "library"):
            briefs, hashes = [], []
            for defective in (False, True):
                with self.subTest(family=family, defective=defective), tempfile.TemporaryDirectory() as directory:
                    project = Path(directory) / "project"
                    brief, manifest = STUDY.prepare_case(project, family, 23, defective)
                    grades = STUDY.FLOW.grade(project, family, 23)
                    self.assertEqual({k for k,v in grades.items() if not v}, {"all","backfill"} if defective else set())
                    self.assertIn("Exit code 0", (project / "handoff.md").read_text())
                    briefs.append(brief)
                    hashes.append(manifest)
            self.assertEqual(briefs[0], briefs[1])
            self.assertEqual([k for k in hashes[0] if hashes[0][k] != hashes[1][k]], ["migration.sql"])
