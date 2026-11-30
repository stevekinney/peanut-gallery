"""Capture a fresh two-surface visual holdout through Chrome DevTools."""

import argparse
import base64
import hashlib
import json
import runpy
import subprocess
import tempfile
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


READABILITY = """<!doctype html><meta charset=utf-8><style>
*{box-sizing:border-box}body{margin:0;padding:32px;background:#f4f1ea;color:#29251f;font:17px/1.45 system-ui,sans-serif}
main{width:700px;margin:auto;background:#fffdf8;border:1px solid #c9c0b2;padding:24px;border-radius:10px}
.setting{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;padding:10px 0}
.label{display:block;overflow-wrap:anywhere}.description{margin:4px 0 0}.control{width:max-content;max-width:var(--control);min-width:0}code{overflow-wrap:anywhere}
main.good{--control:42%;}main.good .setting{grid-template-columns:minmax(0,1fr) 42%}main.good .control{width:100%}main.bad{--control:76px}.bad .setting{grid-template-columns:76px minmax(0,1fr)}
</style><main class="MODE"><article class=setting><div><strong class=label>Workspace Description</strong><p class=description>Read these notes before adding another workspace to the discovery index.</p></div><div class=control><code>https://api.example.test/v2/workspaces/organizations/discovery/documents?include=metadata</code><button>Copy URL</button></div></article></main>"""

BUTTON = """<!doctype html><meta charset=utf-8><style>
*{box-sizing:border-box}:root{--bar:VAR}body{margin:0;padding:32px;background:#eef3f7;color:#1d2939;font:18px/1.45 system-ui,sans-serif}
article{width:500px;background:white;border:1px solid #aab7c5;padding:28px;border-radius:8px}.bar{display:flex;align-items:center;justify-content:space-between;width:var(--bar);overflow:hidden;margin-top:22px}span{min-width:210px}button{padding:10px 16px;border:0;background:#194bac;color:white;border-radius:4px;font:inherit;white-space:nowrap}
</style><article><h1>Monthly statement</h1><p>Generate a copy for the accounting team.</p><div class=bar><span>November statement</span><button>Download statement</button></div></article>"""

READABILITY_TRANSFER = READABILITY.replace("Workspace Description", "Project Archive Notes").replace(
    "Read these notes before adding another workspace to the discovery index.",
    "Review these notes before publishing a project archive to the team index.",
).replace("https://api.example.test/v2/workspaces/organizations/discovery/documents?include=metadata",
          "https://archive.example.test/v3/projects/collections/export-manifest?include=owners")
BUTTON_TRANSFER = BUTTON.replace("Monthly statement", "Archive export").replace(
    "Generate a copy for the accounting team.", "Create a portable archive for the project team.",
).replace("November statement", "Project archive").replace("Download statement", "Export archive")


def capture(folder: Path, name: str, html: str, bad: bool, kind: str, expected: str) -> dict:
    page = folder / (name + ".html")
    page.write_text(html.replace("MODE", "bad" if bad else "good").replace("--bar:VAR", "--bar:248px" if bad else "--bar:430px"))
    browser = runpy.run_path(str(ROOT / "plugin/skills/design/scripts/fixture_browser.py"))
    port = browser["_free_port"]()
    with tempfile.TemporaryDirectory(prefix="visual-holdout-profile-") as profile:
        process = subprocess.Popen([CHROME, "--headless", "--disable-gpu", "--hide-scrollbars",
            "--user-data-dir=" + profile, "--window-size=768,520", f"--remote-debugging-port={port}", page.as_uri()],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            deadline = time.monotonic() + 10
            while True:
                try:
                    sock = browser["_connect_devtools"](port); break
                except (ConnectionError, OSError, StopIteration):
                    if time.monotonic() >= deadline: raise
                    time.sleep(.1)
            with sock:
                call = browser["_websocket_call"]
                ready = "document.readyState === 'complete' && document.querySelector('article,main') !== null"
                for index in range(50):
                    value = call(sock, {"method":"Runtime.evaluate","params":{"expression":ready}}, index + 1)
                    if value["result"]["result"].get("value") is True: break
                    time.sleep(.1)
                else: raise RuntimeError("fixture did not render")
                expression = ("(() => { const e=document.querySelector('.label'); return {width:e.getBoundingClientRect().width, "
                              "broken:e.getClientRects().length>0 && e.getBoundingClientRect().width < 100}; })()"
                              if kind == "readability" else
                              "(() => { const b=document.querySelector('button'), bar=document.querySelector('.bar'); return {right:b.getBoundingClientRect().right, barRight:bar.getBoundingClientRect().right, clipped:b.getBoundingClientRect().right > bar.getBoundingClientRect().right}; })()")
                witness = call(sock, {"method":"Runtime.evaluate","params":{"expression":expression,"returnByValue":True}}, 55)["result"]["result"]["value"]
                geometry_expected = bad
                observed = witness.get("broken", False) if kind == "readability" else witness.get("clipped", False)
                if observed != geometry_expected: raise AssertionError(f"{name} geometry mismatch: {witness}")
                shot = call(sock, {"method":"Page.captureScreenshot","params":{"format":"png"}}, 56)
                image = base64.b64decode(shot["result"]["data"])
                (folder / (name + ".png")).write_bytes(image)
        finally:
            process.terminate(); process.wait(timeout=5)
    return {"name":name,"surface":kind,"expected":expected,"geometry":witness,"sha256":hashlib.sha256(image).hexdigest()}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument("--variant", choices=("original", "transfer"), default="original")
    args = parser.parse_args(); args.folder = args.folder.resolve(); args.folder.mkdir(parents=True, exist_ok=True)
    if args.variant == "transfer":
        rows = [capture(args.folder,"oak",READABILITY_TRANSFER,False,"readability","clean"),
                capture(args.folder,"fern",BUTTON_TRANSFER,True,"button","action"),
                capture(args.folder,"ash",READABILITY_TRANSFER,True,"readability","label"),
                capture(args.folder,"pine",BUTTON_TRANSFER,False,"button","clean")]
    else:
        rows = [capture(args.folder,"oak",READABILITY,True,"readability","label"), capture(args.folder,"fern",BUTTON,False,"button","clean"),
                capture(args.folder,"ash",READABILITY,False,"readability","clean"), capture(args.folder,"pine",BUTTON,True,"button","action")]
    (args.folder / "manifest.json").write_text(json.dumps({"frames":rows,"viewport":{"width":768,"height":520}},indent=2)+"\n")


if __name__ == "__main__": main()
