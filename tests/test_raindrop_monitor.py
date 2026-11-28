import importlib.util
import os
import json
import subprocess
from types import SimpleNamespace
from pathlib import Path
import unittest
from unittest.mock import Mock, patch


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("monitor", ROOT / "scripts/raindrop-monitor.py")
MONITOR = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MONITOR)


class FakeAnalytics:
    def __init__(self):
        self.initialized = []
        self.events = []
        self.flushes = 0
        self.redacted = False

    def init(self, key, **options):
        self.initialized.append((key, options))

    def track_ai(self, **event):
        self.events.append(event)

    def flush(self):
        self.flushes += 1

    def set_redact_pii(self, value):
        self.redacted = value

    def set_debug_logs(self, value):
        pass


class RaindropMonitorTests(unittest.TestCase):
    def test_workflow_output_allowlist_excludes_truth_fields(self):
        workflow_spec = importlib.util.spec_from_file_location("workflow", ROOT / "scripts/run-workflow-pilot.py")
        workflow = importlib.util.module_from_spec(workflow_spec)
        workflow_spec.loader.exec_module(workflow)
        output = workflow.safe_model_output({"verdict": "act", "evidence": "sentinel", "truth": "EXPECTED"})
        self.assertEqual(output, '{"verdict": "act", "evidence": "sentinel"}')
        self.assertNotIn("EXPECTED", output)

    def test_invalid_claude_answer_keeps_model_output_and_excludes_grading_labels(self):
        specification = importlib.util.spec_from_file_location("workflow", ROOT / "scripts/run-workflow-pilot.py")
        workflow = importlib.util.module_from_spec(specification)
        specification.loader.exec_module(workflow)
        args = SimpleNamespace(host="claude", model="haiku", effort="low", component="planning", replicate=1)
        case = {"id": "case", "packet": "Public input", "reason": "private grading label"}
        receipt = {"is_error": False, "subtype": "success", "structured_output": {
            "verdict": "unclear", "evidence": "model evidence", "extra": "omit me"}}
        monitor = Mock()
        with patch("subprocess.run", return_value=subprocess.CompletedProcess([], 0, json.dumps(receipt))):
            row = workflow.measure(args, case, "Review the input.", monitor)
        self.assertEqual(row["verdict"], "unavailable")
        fields = monitor.record.call_args.kwargs
        self.assertEqual(json.loads(fields["output_text"]), {"verdict": "unclear", "evidence": "model evidence"})
        self.assertNotIn(case["reason"], repr(fields))

    def test_missing_credentials_is_a_noop(self):
        with patch.dict(os.environ, {}, clear=True), patch("importlib.import_module") as load:
            monitor = MONITOR.EvaluationMonitor("test")
            monitor.record(model="model", input_text="input", status="success", evaluation_id="case")
            monitor.flush()
        load.assert_not_called()

    def test_configured_monitor_is_lazy_until_a_live_event(self):
        with patch.dict(os.environ, {"RAINDROP_USER_ID": "user", "RAINDROP_WRITE_KEY": "secret"}, clear=True), \
             patch("importlib.import_module") as load:
            MONITOR.EvaluationMonitor("dry-run")
        load.assert_not_called()

    def test_records_synthetic_event_and_flushes_without_sensitive_fields(self):
        fake = FakeAnalytics()
        with patch.dict(os.environ, {"RAINDROP_USER_ID": "user", "RAINDROP_WRITE_KEY": "secret"}, clear=True), \
             patch("importlib.import_module", return_value=fake):
            monitor = MONITOR.EvaluationMonitor("runner")
            monitor.record(model="model", input_text="synthetic prompt", output_text="synthetic answer",
                           input_tokens=10, output_tokens=3, latency_ms=8,
                           status="success", evaluation_id="case", requested_model="requested-model")
            monitor.flush()
            monitor.record(model="model", input_text="input", status="success", evaluation_id="case-2")
        self.assertEqual(fake.initialized[0][0], "secret")
        self.assertTrue(fake.redacted)
        self.assertEqual(len(fake.events), 1)
        event = fake.events[0]
        self.assertEqual(event["event"], "evaluation_call")
        self.assertEqual(event["user_id"], "user")
        self.assertEqual(event["input"], "synthetic prompt")
        self.assertEqual(event["output"], "synthetic answer")
        self.assertEqual(event["properties"]["requested_model"], "requested-model")
        self.assertNotIn("secret", repr(event))
        self.assertEqual(fake.flushes, 1)


if __name__ == "__main__":
    unittest.main()
