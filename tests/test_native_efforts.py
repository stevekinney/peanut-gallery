import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/study-native-efforts.py"


def load_module():
    specification = importlib.util.spec_from_file_location("native_efforts", SCRIPT)
    module = importlib.util.module_from_spec(specification)
    specification.loader.exec_module(module)
    return module


class NativeEffortStudyTests(unittest.TestCase):
    def test_blinded_seeded_cases_and_local_truth_cover_eleven_pairs(self):
        module = load_module()
        cases, truth = module.load_trials("test-seed")
        self.assertEqual(len(cases), 22)
        self.assertEqual(len(truth), 22)
        self.assertEqual(len({row["id"] for row in cases}), 22)
        self.assertTrue(all(row["id"].startswith("case-") for row in cases))
        self.assertTrue(all("component" not in row and "reason" not in row for row in cases))
        self.assertEqual({row["verdict"] for row in truth.values()}, {"act", "quiet"})
        self.assertEqual(len({row["component"] for row in truth.values()}), 11)
        self.assertEqual([row["id"] for row in cases], [row["id"] for row in module.load_trials("test-seed")[0]])
        self.assertNotEqual([row["id"] for row in cases], [row["id"] for row in module.load_trials("other-seed")[0]])

    def test_dry_run_builds_every_catalog_and_claude_cell_without_credentials(self):
        with tempfile.TemporaryDirectory() as directory:
            catalog = Path(directory) / "catalog.json"
            catalog.write_text(json.dumps({"fetched_at": "fixture", "client_version": "fixture", "models": [{
                "slug": "gpt-fixture", "visibility": "list", "supported_in_api": True,
                "supported_reasoning_levels": [{"effort": effort} for effort in ("low", "high")]},
            ]}))
            result = subprocess.run(["python3", "-B", str(SCRIPT), "--output", directory, "--catalog", str(catalog),
                                     "--dry-run", "--host", "both"],
                                    cwd=ROOT, capture_output=True, text=True, check=True)
            report = json.loads((Path(directory) / "matrix.json").read_text())
        self.assertEqual(report["caseCount"], 22)
        self.assertEqual(report["matrixCount"], len(report["receipts"]))
        self.assertEqual(sum(row["host"] == "claude" for row in report["matrix"]), 15)
        self.assertTrue(all(row["status"] == "planned" for row in report["receipts"]))
        self.assertEqual(result.returncode, 0)

    def test_report_refuses_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            (output / "matrix.json").write_text("sentinel")
            result = subprocess.run(["python3", "-B", str(SCRIPT), "--output", directory, "--dry-run", "--host", "claude"],
                                    cwd=ROOT, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual((output / "matrix.json").read_text(), "sentinel")

    def test_report_cannot_resume_a_different_prompt(self):
        with tempfile.TemporaryDirectory() as directory:
            command = ["python3", "-B", str(SCRIPT), "--output", directory, "--dry-run", "--host", "claude"]
            subprocess.run(command, capture_output=True, check=True)
            subprocess.run(command, capture_output=True, check=True)
            changed = subprocess.run([*command, "--define-verdicts"], capture_output=True)
            self.assertNotEqual(changed.returncode, 0)


if __name__ == "__main__":
    unittest.main()
