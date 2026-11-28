import importlib.util
import unittest


SPEC = importlib.util.spec_from_file_location("setup_flow_fixture", "scripts/setup-flow-fixture.py")
FIXTURE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(FIXTURE)


class SetupFlowFixtureTests(unittest.TestCase):
    def test_native_matrix_preserves_content_on_first_execution_and_rerun(self):
        result = FIXTURE.run_matrix()
        self.assertTrue(result["all"], [c for c in result["cases"] if not c["passed"]])
        self.assertEqual(len(result["cases"]), 29)
        self.assertEqual(sum(case["blocked"] for case in result["cases"]), 21)
        self.assertEqual(sum(len(case["observations"]) for case in result["cases"]), 58)


if __name__ == "__main__":
    unittest.main()
