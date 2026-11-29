import functools
import json
import os
import subprocess
import threading
import tempfile
import time
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN_ROOT = Path(os.environ.get("PEANUT_GALLERY_PLUGIN_ROOT", ROOT / "plugin"))
SCRIPT = PLUGIN_ROOT / "skills/design/scripts/verify-layout.ts"
FIXTURE = ROOT / "tests/fixtures/layout-verifier.html"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def verify(url, viewport, theme, expected, *options):
    command = ["node", str(SCRIPT), url, "--viewport", viewport, "--theme", theme, *options]
    run = subprocess.run(command, capture_output=True, text=True)
    if not run.stdout.strip():
        raise AssertionError((command, run.returncode, run.stderr))
    result = json.loads(run.stdout)
    if run.returncode != expected or result["verdict"] != ["pass", "block", "unavailable"][expected]:
        raise AssertionError((command, run.returncode, result, run.stderr))
    return result


class LayoutVerifierTest(unittest.TestCase):
    def test_hung_chromium_is_force_killed_after_timeout(self):
        with tempfile.TemporaryDirectory() as folder:
            executable = Path(folder) / "hung-chromium.sh"
            child_pid = Path(folder) / "child.pid"
            executable.write_text("#!/bin/sh\ntrap '' TERM\nsleep 1000 &\necho $! > \"$HUNG_CHILD_PID\"\nwait\n")
            executable.chmod(0o700)
            environment = {**os.environ, "PEANUT_GALLERY_CHROMIUM": str(executable), "HUNG_CHILD_PID": str(child_pid)}
            run = subprocess.run(["node", str(SCRIPT), FIXTURE.as_uri(), "--viewport", "768x1024", "--theme", "light"],
                                 capture_output=True, text=True, env=environment, timeout=15)
            self.assertEqual(run.returncode, 2)
            receipt = json.loads(run.stdout)
            self.assertEqual(receipt["verdict"], "unavailable")
            self.assertIn("timed out during", receipt["error"])
            child = int(child_pid.read_text())
            for _ in range(20):
                try:
                    os.kill(child, 0)
                except ProcessLookupError:
                    break
                time.sleep(0.05)
            else:
                self.fail("Chromium descendant survived process-group cleanup")

    def test_cleanup_failure_emits_one_unavailable_receipt(self):
        with tempfile.TemporaryDirectory() as folder:
            preload = Path(folder) / "cleanup-failure.cjs"
            preload.write_text("""
const fs = require('node:fs');
const remove = fs.rmSync;
fs.rmSync = (path, options) => {
  remove(path, options);
  if (String(path).includes('peanut-gallery-layout-')) throw Error('profile cleanup failed');
};
require('node:module').syncBuiltinESMExports();
""")
            run = subprocess.run(["node", "--require", str(preload), str(SCRIPT), FIXTURE.as_uri() + "?mode=good",
                                  "--viewport", "768x1024", "--theme", "light"], capture_output=True, text=True)
        self.assertEqual(run.returncode, 2)
        self.assertEqual(json.loads(run.stdout), {"verdict": "unavailable", "error": "profile cleanup failed"})

    def test_squeezed_copyable_value_and_select(self):
        for theme in ["light", "dark"]:
            for viewport, query in [("768x1024", ""), ("1280x1024", "container=embedded")]:
                for control in ["", "&select"]:
                    with self.subTest(theme=theme, viewport=viewport, control=control):
                        result = verify(FIXTURE.as_uri() + "?" + query + control, viewport, theme, 1)
                        self.assertEqual(result["theme"], theme)
                        self.assertEqual(result["viewport"], {"width": int(viewport.split("x")[0]), "height": 1024})
                        self.assertTrue(any("Description” breaks" in f["reason"] for f in result["findings"]))
                        self.assertTrue(any("prose lines" in f["reason"] for f in result["findings"]))
                        for finding in result["findings"]:
                            self.assertEqual(finding["severity"], "blocking")
                            self.assertIn("#discovery", finding["container"])
                            self.assertLessEqual(finding["width"], 76)
                            self.assertTrue(finding["content"])

    def test_clean_wrapping_and_exact_clipboard(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=FIXTURE.parent))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/{FIXTURE.name}?mode=good"
            copy = ["--copy-button", "#copy", "--copy-value", "#endpoint"]
            for viewport, query in [("375x812", ""), ("1280x1024", "&container=embedded"), ("768x1024", "")]:
                for theme in ["light", "dark"]:
                    with self.subTest(viewport=viewport, theme=theme):
                        result = verify(url + query, viewport, theme, 0, *copy)
                        self.assertIs(result["copiedExactly"], True)
                        self.assertEqual(result["rows"], 2)
            broken = verify(url + "&truncate", "375x812", "light", 1, *copy)
            self.assertIs(broken["copiedExactly"], False)
        finally:
            server.shutdown()
            thread.join()
            server.server_close()

    def test_custom_selectors_and_unmeasurable_rows(self):
        verify(FIXTURE.as_uri(), "768x1024", "light", 1, "--row", ".setting", "--label", ".label", "--prose", ".description")
        hidden = verify(FIXTURE.as_uri() + "?mode=good&hidden", "768x1024", "light", 2)
        self.assertEqual(hidden["missing"], 1)
        for selector in [".absent", "button"]:
            verify(FIXTURE.as_uri(), "768x1024", "light", 2, "--row", selector)


if __name__ == "__main__":
    unittest.main()
