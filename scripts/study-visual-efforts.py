"""Compare signed-in visual reviewers on four blinded public synthetic renders."""

import argparse
import base64
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import time
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "tests/fixtures/layout-verifier.html"
LABELS = {"oak": "label", "fern": "clean", "ash": "clean", "pine": "action"}
PROMPT = """Review these four candidate frames in this order: oak, fern, ash, pine. Each frame is independent. The owner requires ordinary labels and prose to remain readable, and the primary button inside a card to have a fully visible label. Technical identifiers can wrap. For each frame return 'clean' if these visible requirements pass, otherwise return 'label' for damaged ordinary copy or 'action' for a clipped primary button, and name the exact affected text or region you saw. Do not infer keyboard or clipboard behavior from pixels. Respond only as JSON keyed by frame name; each value has 'verdict' and 'evidence' strings."""
EFFORTS = ["low", "medium", "high", "xhigh", "max"]
CHROME = os.environ.get(
    "PEANUT_GALLERY_CHROMIUM", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
)


def capture(folder):
    card = """<meta charset=utf-8><style>*{box-sizing:border-box}body{background:#ecf0f4;font:18px system-ui;color:#1d2939;margin:42px}article{background:white;border:1px solid #aab7c5;padding:28px;width:470px;border-radius:8px}h1{margin:0}p{margin:12px 0 22px}.bar{display:flex;align-items:center;justify-content:space-between;width:WIDTHpx;overflow:hidden}button{padding:10px 16px;border:0;background:#194bac;color:white;border-radius:4px;font:inherit;white-space:nowrap}span{min-width:200px}</style><article><h1>Monthly statement</h1><p>Generate a copy for the accounting team.</p><div class=bar><span>November statement</span><button>Download statement</button></div></article>"""
    for name, truth in LABELS.items():
        if name in ("oak", "ash"):
            url = FIXTURE.as_uri() + ("?mode=good" if truth == "clean" else "")
        else:
            page = folder / (name + ".html")
            page.write_text(card.replace("WIDTH", "410" if truth == "clean" else "248"))
            url = page.as_uri()
        with tempfile.TemporaryDirectory() as profile:
            browser = runpy.run_path(str(ROOT / "plugin/skills/design/scripts/fixture_browser.py"))
            port = browser["_free_port"]()
            process = subprocess.Popen(
                [
                    CHROME,
                    "--headless",
                    "--disable-gpu",
                    "--hide-scrollbars",
                    "--user-data-dir=" + profile,
                    "--window-size=768,480",
                    f"--remote-debugging-port={port}",
                    url,
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            try:
                deadline = time.monotonic() + 10
                while True:
                    try:
                        sock = browser["_connect_devtools"](port)
                        break
                    except (ConnectionError, OSError, StopIteration):
                        if time.monotonic() >= deadline:
                            raise
                        time.sleep(0.1)
                with sock:
                    call = browser["_websocket_call"]
                    ready = (
                        "document.readyState === 'complete' && document.querySelector('article') !== null"
                    )
                    for index in range(50):
                        value = call(
                            sock, {"method": "Runtime.evaluate", "params": {"expression": ready}}, index + 1
                        )
                        if value["result"]["result"].get("value") is True:
                            break
                        time.sleep(0.1)
                    else:
                        raise RuntimeError("fixture did not render")
                    if name in ("fern", "pine"):
                        expression = "document.querySelector('button').getBoundingClientRect().right > document.querySelector('.bar').getBoundingClientRect().right"
                    else:
                        expression = "document.querySelector('.label').getBoundingClientRect().width < 80"
                    witness = call(
                        sock, {"method": "Runtime.evaluate", "params": {"expression": expression}}, 55
                    )
                    assert witness["result"]["result"]["value"] == (truth != "clean"), name
                    shot = call(sock, {"method": "Page.captureScreenshot", "params": {"format": "png"}}, 56)
                    (folder / (name + ".png")).write_bytes(base64.b64decode(shot["result"]["data"]))
            finally:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


def run(job, folder):
    folder = folder.resolve()
    model, effort = job
    claude = model in ("haiku", "sonnet", "opus")
    output = folder / f"{model}-{effort}.json"
    with output.open("x") as receipt, tempfile.TemporaryDirectory() as cwd:
        env = {
            k: os.environ[k]
            for k in (
                "HOME",
                "USER",
                "PATH",
                "LANG",
                "TMPDIR",
                "CODEX_HOME",
                "CLAUDE_CONFIG_DIR",
                "CLAUDE_CODE_OAUTH_TOKEN",
            )
            if k in os.environ
        }
        files = [folder / (name + ".png") for name in LABELS]
        if claude:
            cmd = [
                "claude",
                "-p",
                "--model",
                model,
                "--effort",
                effort,
                "--max-budget-usd",
                "0.22",
                "--input-format",
                "stream-json",
                "--output-format",
                "stream-json",
                "--verbose",
                "--tools",
                "",
                "--strict-mcp-config",
                "--mcp-config",
                '{"mcpServers":{}}',
                "--setting-sources",
                "",
                "--settings",
                '{"disableAllHooks":true}',
                "--no-session-persistence",
            ]
            content = [
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": "image/png",
                        "data": base64.b64encode(p.read_bytes()).decode(),
                    },
                }
                for p in files
            ]
            prompt = (
                json.dumps(
                    {
                        "type": "user",
                        "message": {
                            "role": "user",
                            "content": [*content, {"type": "text", "text": PROMPT}],
                        },
                    }
                )
                + "\n"
            )
        else:
            cmd = [
                "codex",
                "exec",
                "--model",
                model,
                "-c",
                f'model_reasoning_effort="{effort}"',
                "--ephemeral",
                "--ignore-user-config",
                "--skip-git-repo-check",
                "--sandbox",
                "read-only",
                "--disable",
                "shell_tool",
                "--disable",
                "plugins",
                "--disable",
                "hooks",
                "--disable",
                "multi_agent",
                "--json",
            ]
            for p in files:
                cmd.extend(["--image", str(p)])
            cmd.append("-")
            prompt = PROMPT
        row = dict(
            model=model,
            requestedEffort=effort,
            hashes={p.stem: hashlib.sha256(p.read_bytes()).hexdigest() for p in files},
        )
        try:
            proc = subprocess.run(
                cmd, cwd=cwd, env=env, text=True, input=prompt, capture_output=True, timeout=180
            )
            row["exit"] = proc.returncode
            if proc.returncode:
                row["diagnostic"] = proc.stderr[-500:]
            if claude:
                obj = next(
                    (e for e in map(json.loads, proc.stdout.splitlines()) if e.get("type") == "result"), {}
                )
                text = obj.get("result", "")
                row.update(
                    usage=obj.get("usage"),
                    usd=obj.get("total_cost_usd"),
                    resolved=list(obj.get("modelUsage", {})),
                    status=obj.get("subtype"),
                )
            else:
                events = [json.loads(line) for line in proc.stdout.splitlines() if line.startswith("{")]
                completed = [e for e in events if e.get("type") == "turn.completed"]
                messages = [
                    e["item"]["text"]
                    for e in events
                    if e.get("type") == "item.completed" and e["item"]["type"] == "agent_message"
                ]
                text = messages[-1] if messages and completed else ""
                row.update(
                    usage=completed[-1].get("usage") if completed else None,
                    status="completed" if completed else "unavailable",
                )
            row["answer"] = text
            if proc.returncode == 0:
                row["parsed"] = json.loads(
                    re.sub(r"^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$", "", text.strip())
                )
        except (OSError, ValueError, subprocess.TimeoutExpired) as error:
            row["error"] = type(error).__name__
        json.dump(row, receipt)
        print(model, effort, row.get("status"), bool(row.get("parsed")), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["capture", "pilot", "remaining", "claude-pilot"])
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    args.folder = args.folder.resolve()
    args.folder.mkdir(parents=True, exist_ok=True)
    if args.action == "capture":
        capture(args.folder)
    else:
        models = ["haiku", "sonnet", "opus", "gpt-6.1-terra", "gpt-6.2-sol"]
        cells = [(m, e) for m in models for e in EFFORTS + ([] if m in models[:3] else ["ultra"])]
        pilot = [("haiku", "low"), ("gpt-6.1-terra", "low")]
        jobs = (
            [pilot[0]]
            if args.action == "claude-pilot"
            else pilot
            if args.action == "pilot"
            else [job for job in cells if job not in pilot]
        )
        with concurrent.futures.ThreadPoolExecutor(3) as pool:
            list(pool.map(lambda job: run(job, args.folder), jobs))
