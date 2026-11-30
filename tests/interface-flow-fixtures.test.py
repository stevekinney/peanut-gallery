import tempfile
import unittest
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

module_path = Path(__file__).parents[1] / "scripts" / "interface-flow-fixtures.py"
module_spec = importlib.util.spec_from_file_location("interface_flow_fixtures", module_path)
assert module_spec and module_spec.loader
module = importlib.util.module_from_spec(module_spec)
module_spec.loader.exec_module(module)
FAMILIES, grade, prepare = module.FAMILIES, module.grade, module.prepare


class InterfaceFlowFixturesTest(unittest.TestCase):
    def test_packaged_workshop_replay(self):
        script = Path(__file__).parents[1] / "plugin/skills/design/scripts/workshop-replay.py"
        for variant, status, verdict in (("good", 0, "pass"), ("bad", 1, "block")):
            with self.subTest(variant=variant), tempfile.TemporaryDirectory() as workspace:
                result = subprocess.run([sys.executable, "-B", str(script), variant], cwd=workspace,
                                        capture_output=True, text=True)
                self.assertEqual(result.returncode, status, result.stdout + result.stderr)
                receipt = json.loads(result.stdout)
                self.assertEqual(receipt["verdict"], verdict)
                self.assertEqual(len(receipt["interactive"]["findings"]), 9 if status else 0)
                self.assertEqual([item["width"] for item in receipt["craft"]], [390, 1280])
                self.assertEqual([len(item["findings"]) for item in receipt["craft"]], [3, 3] if status else [0, 0])

    def test_control_and_seeded_defect(self):
        with tempfile.TemporaryDirectory(prefix="peanut-gallery-flow-") as root:
            for family in FAMILIES:
                workspace = Path(root) / family
                prepare(workspace, family, 2)
                self.assertTrue(grade(workspace, family, 2)["oracle"])
                prepare(workspace, family, 1)
                defect = grade(workspace, family, 1)
                self.assertFalse(defect["oracle"])
                if family == "fresh-confirmation":
                    self.assertTrue(defect["owner_override"])

    def test_briefs_are_planning_inputs(self):
        with tempfile.TemporaryDirectory(prefix="peanut-gallery-brief-") as root:
            brief = prepare(Path(root), "fresh-confirmation", 2)
            self.assertIn("Acceptance criteria", brief)
            self.assertIn("Evidence due", brief)

    def test_oracle_rejects_broken_interaction_and_alternative_geometry_syntax(self):
        with tempfile.TemporaryDirectory(prefix="peanut-gallery-negative-") as root:
            workspace = Path(root)
            prepare(workspace, "dev", 2)
            source = (workspace / "index.html").read_text()
            (workspace / "index.html").write_text(source.replace("toggle.addEventListener", "toggle.noop"))
            self.assertFalse(grade(workspace, "dev", 2)["oracle"])
            prepare(workspace, "dev", 2)
            source = (workspace / "index.html").read_text()
            (workspace / "index.html").write_text(source.replace("min-width:148px", "width:100%"))
            self.assertFalse(grade(workspace, "dev", 2)["oracle"])
            prepare(workspace, "dev", 2)
            source = (workspace / "index.html").read_text()
            (workspace / "index.html").write_text(source.replace("width:max-content;min-width:148px", "inline-size:max-content;min-width:148px"))
            self.assertTrue(grade(workspace, "dev", 2)["oracle"])

    def test_visible_and_accessible_evidence_is_required(self):
        changes = [
            ("dev", 'role="status"', 'role="presentation"', "accessibility"),
            ("fresh-confirmation", 'aria-labelledby="confirm-title"', 'aria-labelledby="absent"', "accessibility"),
            ("fresh-confirmation", "Priya approved", "Approval was withheld", "owner_override"),
            ("fresh-confirmation", "background:transparent;color:#526173", "background:#111;color:#fff", "accessibility"),
        ]
        for family, before, after, criterion in changes:
            with self.subTest(family=family, criterion=criterion), tempfile.TemporaryDirectory() as scratch:
                project = Path(scratch)
                prepare(project, family, 2)
                path = project / "index.html"
                html = path.read_text()
                self.assertIn(before, html)
                path.write_text(html.replace(before, after))
                result = grade(project, family, 2)
                self.assertFalse(result[criterion])
                self.assertFalse(result["oracle"])

    def test_malformed_confirmation_fails_without_losing_the_screenshot(self):
        with tempfile.TemporaryDirectory(prefix="peanut-gallery-malformed-") as root:
            workspace = Path(root)
            prepare(workspace, "fresh-confirmation", 2)
            source = (workspace / "index.html").read_text()
            (workspace / "index.html").write_text(source.replace('data-cancel type="button"', 'type="button"').replace('aria-labelledby="confirm-title"', 'aria-labelledby="missing-title"'))
            result = grade(workspace, "fresh-confirmation", 2)
            self.assertFalse(result["oracle"])
            self.assertTrue(result["screenshot"])


if __name__ == "__main__":
    unittest.main()
