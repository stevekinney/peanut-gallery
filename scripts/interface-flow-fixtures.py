"""Offline browser fixtures for the design-to-interface evidence flow.

The fixtures are intentionally synthetic and self-contained. They run Chrome
headless against localhost and never call a model or a deployed service.
"""

from __future__ import annotations

import json
import os
import base64
import http.client
import socket
import subprocess
import tempfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from typing import Any

FAMILIES = ("dev", "fresh-confirmation")


def _spec(family: str, seed: int) -> dict[str, Any]:
    if family not in FAMILIES:
        raise ValueError(f"family must be one of {FAMILIES}")
    defect = seed % 2 == 1
    if family == "dev":
        return {
            "title": "Release Console",
            "brief": "Design and verify a compact release summary with a discoverable details interaction.",
            "criteria": [
                "At a 720x480 CSS-pixel viewport, .primary is at most 220 CSS pixels wide and at least 44 CSS pixels tall.",
                "Clicking [data-details] changes aria-expanded to true and makes #evidence visible.",
                "The card title, action label and status have accessible names and visible focus treatment.",
            ],
            "html": _dev_html(defect),
            "viewport": (720, 480),
        }
    return {
        "title": "Owner Override Confirmation",
        "brief": "Confirm a release exception with an explicit owner override and quiet secondary controls.",
        "criteria": [
                "At a 720x480 CSS-pixel viewport, the visible Owner override fact appears before the actions.",
                "Clicking button.quiet sets data-cancelled=true and leaves the control keyboard reachable.",
            "The primary action is the only filled action and the dialog has a labelled heading.",
        ],
        "html": _confirmation_html(defect),
        "viewport": (720, 480),
    }


def _shell(body: str, style: str) -> str:
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Peanut Gallery fixture</title>
<style>*,*::before,*::after{{box-sizing:border-box}}body{{margin:0;background:#f4f6f8;color:#17212b;font:16px/1.4 system-ui,sans-serif}}main{{min-height:100vh;padding:64px 72px}}button{{font:inherit;cursor:pointer}}:focus-visible{{outline:3px solid #175cd3;outline-offset:3px}}{style}</style></head>
<body><main>{body}</main><script>
const toggle=document.querySelector('[data-details]');
if(toggle) toggle.addEventListener('click',()=>{{const open=toggle.getAttribute('aria-expanded')==='true';toggle.setAttribute('aria-expanded',String(!open));document.querySelector('[data-evidence]').hidden=open;}});
const cancel=document.querySelector('button.quiet[data-cancel]');
if(cancel) cancel.addEventListener('click',()=>{{cancel.dataset.cancelled='true';document.querySelector('[data-cancel-state]').hidden=false;}});
if(new URLSearchParams(location.search).has('probe')) {{ if(toggle) toggle.click(); document.documentElement.dataset.probed='true'; }}
</script></body></html>"""


def _dev_html(defect: bool) -> str:
    width = "width:100%" if defect else "width:max-content;min-width:148px"
    return _shell(f"""<section class="card" aria-labelledby="release-title"><div class="eyebrow">Release review</div>
<h1 id="release-title">Release Console</h1><p class="status" role="status"><span class="dot"></span>Ready for evidence</p>
<div class="actions"><button class="primary" style="{width}" type="button">Open release</button>
<button class="quiet" type="button" data-details aria-expanded="false" aria-controls="evidence">Show details</button></div>
<div id="evidence" data-evidence hidden><p><strong>Evidence window</strong> · 14:00 UTC</p><p class="muted">Owner review is recorded before release.</p></div></section>""",
        ".card{max-width:576px;margin:0 auto;padding:32px;border:1px solid #d7dee7;border-radius:20px;background:white;box-shadow:0 10px 30px #17212b12}.eyebrow{color:#526173;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}h1{margin:8px 0 12px;font-size:34px;line-height:1.1}.status{display:flex;align-items:center;gap:8px;margin:0 0 28px;color:#1e6b45}.dot{width:10px;height:10px;border-radius:50%;background:#2da56a}.actions{display:flex;align-items:center;gap:12px}.primary{padding:12px 18px;border:1px solid #124e96;border-radius:10px;background:#175cd3;color:#fff;font-weight:700}.quiet{padding:10px 8px;border:0;background:transparent;color:#175cd3}.actions button{min-height:44px}#evidence{margin-top:24px;padding-top:20px;border-top:1px solid #e2e8f0}.muted{color:#526173}")


def _confirmation_html(defect: bool) -> str:
    override = '<p class="override"><strong>Owner override:</strong> Priya approved the exception for this release.</p>'
    quiet_style = ' style="display:none"' if defect else ''
    return _shell(f"""<section class="dialog" role="dialog" aria-labelledby="confirm-title" aria-describedby="confirm-copy"><div class="eyebrow">Release exception</div>
<h1 id="confirm-title">Confirm release override</h1><p id="confirm-copy">This release contains a reviewed exception and will be visible in the audit record.</p>{override}
<div class="actions"><button class="quiet" data-cancel type="button"{quiet_style}>Cancel</button><button class="primary" type="button">Confirm override</button></div><p data-cancel-state hidden>Override cancelled.</p></section>""",
        ".dialog{max-width:560px;margin:30px auto;padding:32px;border:1px solid #d7dee7;border-radius:20px;background:#fff;box-shadow:0 10px 30px #17212b12}.eyebrow{color:#526173;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}h1{margin:8px 0 14px;font-size:30px;line-height:1.15}.override{margin:22px 0;padding:14px 16px;border-left:4px solid #7c3aed;background:#f3edff}.actions{display:flex;justify-content:flex-end;align-items:center;gap:12px;margin-top:28px}.primary{min-height:44px;padding:12px 18px;border:1px solid #124e96;border-radius:10px;background:#175cd3;color:#fff;font-weight:700}.quiet{min-height:44px;padding:10px 8px;border:0;background:transparent;color:#526173}")


def prepare(workspace: Path, family: str, seed: int) -> str:
    """Create a deterministic fixture and return the human-facing brief."""
    workspace = Path(workspace)
    workspace.mkdir(parents=True, exist_ok=True)
    spec = _spec(family, seed)
    (workspace / "index.html").write_text(spec["html"], encoding="utf-8")
    brief = "\n".join([f"# {spec['title']}", "", spec["brief"], "", "Acceptance criteria:", *[f"- {item}" for item in spec["criteria"]], "", "Evidence due: fresh browser DOM, interaction result and PNG capture."])
    (workspace / "brief.md").write_text(brief + "\n", encoding="utf-8")
    return brief


class _QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_: Any) -> None:
        pass


def _browser() -> str:
    configured = os.environ.get("PEANUT_GALLERY_CHROMIUM")
    if configured:
        return configured
    for candidate in sorted(Path.home().glob("Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell"), reverse=True):
        if candidate.exists():
            return str(candidate)
    return "/Applications/Chromium.app/Contents/MacOS/Chromium"


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _websocket_call(sock: socket.socket, message: dict[str, Any], counter: int) -> dict[str, Any]:
    payload = json.dumps({"id": counter, **message}).encode()
    mask = os.urandom(4)
    masked = bytes(value ^ mask[index % 4] for index, value in enumerate(payload))
    length = len(masked)
    header = bytes([0x81, 0x80 | length]) if length < 126 else bytes([0x81, 0x80 | 126]) + length.to_bytes(2, "big")
    sock.sendall(header + mask + masked)
    data = _recv_exact(sock, 2)
    if not data or data[0] & 0x0F == 8:
        raise RuntimeError("browser closed its DevTools session")
    size = data[1] & 0x7F
    if size == 126:
        size = int.from_bytes(_recv_exact(sock, 2), "big")
    elif size == 127:
        size = int.from_bytes(_recv_exact(sock, 8), "big")
    body = _recv_exact(sock, size)
    result = json.loads(body.decode())
    while result.get("id") != counter:
        result = _websocket_receive(sock)
    return result


def _websocket_receive(sock: socket.socket) -> dict[str, Any]:
    header = _recv_exact(sock, 2)
    if not header:
        raise RuntimeError("browser closed its DevTools session")
    size = header[1] & 0x7F
    if size == 126:
        size = int.from_bytes(_recv_exact(sock, 2), "big")
    elif size == 127:
        size = int.from_bytes(_recv_exact(sock, 8), "big")
    masked = bool(header[1] & 0x80)
    mask = _recv_exact(sock, 4) if masked else b""
    body = _recv_exact(sock, size)
    if masked:
        body = bytes(value ^ mask[index % 4] for index, value in enumerate(body))
    return json.loads(body.decode())


def _recv_exact(sock: socket.socket, size: int) -> bytes:
    body = b""
    while len(body) < size:
        chunk = sock.recv(size - len(body))
        if not chunk:
            raise RuntimeError("browser closed its DevTools session")
        body += chunk
    return body


def _connect_devtools(port: int) -> socket.socket:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    connection.request("GET", "/json")
    pages = json.loads(connection.getresponse().read())
    connection.close()
    endpoint = next(page["webSocketDebuggerUrl"] for page in pages if page.get("type") == "page")
    host, path = endpoint.removeprefix("ws://").split("/", 1)
    host_name, host_port = host.split(":")
    sock = socket.create_connection((host_name, int(host_port)), timeout=5)
    key = base64.b64encode(os.urandom(16)).decode()
    sock.sendall((f"GET /{path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
    response = sock.recv(4096)
    if b"101 " not in response:
        sock.close()
        raise RuntimeError("failed to connect to Chromium DevTools")
    return sock


def grade(workspace: Path, family: str, seed: int) -> dict[str, bool]:
    """Render, interact with and grade a fixture using a fresh browser run."""
    workspace = Path(workspace)
    spec = _spec(family, seed)
    if not workspace.is_dir():
        raise FileNotFoundError(workspace)
    artifact = workspace / "artifacts"
    artifact.mkdir(exist_ok=True)
    png = artifact / f"{family}-{seed}.png"
    dom = artifact / f"{family}-{seed}.html"
    png.unlink(missing_ok=True)
    dom.unlink(missing_ok=True)
    interaction = accessibility = geometry = owner_override = False
    with tempfile.TemporaryDirectory(prefix="peanut-gallery-browser-") as profile:
        server = ThreadingHTTPServer(("127.0.0.1", 0), lambda *args, **kwargs: _QuietHandler(*args, directory=str(workspace), **kwargs))
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        process: subprocess.Popen[str] | None = None
        sock: socket.socket | None = None
        try:
            port = _free_port()
            url = f"http://127.0.0.1:{server.server_port}/index.html"
            command = [_browser(), "--headless", "--disable-gpu", f"--user-data-dir={profile}", f"--window-size={spec['viewport'][0]},{spec['viewport'][1]}", f"--remote-debugging-port={port}", url]
            process = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, text=True)
            import time
            deadline = time.time() + 10
            while time.time() < deadline:
                try:
                    sock = _connect_devtools(port)
                    break
                except (ConnectionError, OSError, StopIteration):
                    time.sleep(0.1)
            if sock is None:
                raise RuntimeError("Chromium DevTools did not become ready")
            _websocket_call(sock, {"method": "Runtime.enable"}, 1)
            _websocket_call(sock, {"method": "Page.enable"}, 2)
            time.sleep(0.2)
            baseline = _websocket_call(sock, {"method": "Page.captureScreenshot", "params": {"format": "png"}}, 3)
            png.write_bytes(base64.b64decode(baseline["result"]["data"]))
            expression = r"""(() => {
              const toggle = document.querySelector('[data-details]');
              const primary = document.querySelector('.primary');
              const quiet = document.querySelector('button.quiet[data-cancel]');
              const root = document.querySelector('[role="dialog"], .card');
              const rect = primary?.getBoundingClientRect();
              const style = primary ? getComputedStyle(primary) : null;
              const visible = element => Boolean(element && element.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}) && element.getBoundingClientRect().width > 0 && !element.closest('[aria-hidden="true"]'));
              const label = root && document.getElementById(root.getAttribute('aria-labelledby'));
              const described = root && document.getElementById(root.getAttribute('aria-describedby'));
              const references = visible(label) && label.textContent.trim() !== '' && (!root.matches('[role="dialog"]') || visible(described));
              const evidence = document.getElementById('evidence');
              const controls = evidence && toggle?.getAttribute('aria-controls') === evidence.id && visible(evidence);
              const status = document.querySelector('[role=status]');
              const statusNamed = visible(status) && Boolean((status.getAttribute('aria-label') || status.textContent).trim());
              const buttons = [...document.querySelectorAll('button')];
              const owner = [...document.querySelectorAll('p,aside,div')].find(e => visible(e) && e.innerText.trim().startsWith('Owner override:') && e.innerText.includes('Priya') && e.innerText.includes('approved') && !e.contains(primary));
              const ownerBeforeActions = owner && primary && (owner.compareDocumentPosition(primary) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && owner.getBoundingClientRect().bottom <= primary.getBoundingClientRect().top;
              const quietStyle = quiet ? getComputedStyle(quiet) : null;
              const quietRect = quiet?.getBoundingClientRect();
              const filledCount = [...document.querySelectorAll('button')].filter(button => { const s=getComputedStyle(button); return visible(button) && s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent'; }).length;
              return JSON.stringify({html: document.documentElement.outerHTML, expanded: toggle?.getAttribute('aria-expanded'), evidenceHidden: document.querySelector('[data-evidence]')?.hidden, focusedCancel: document.activeElement === quiet, primary: rect && {width: rect.width, height: rect.height, left: rect.left}, quiet: quietRect && {left: quietRect.left, visible: visible(quiet)}, primaryVisible: visible(primary), primaryFilled: !!style && style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent', quietQuiet: !!quietStyle && (quietStyle.backgroundColor === 'rgba(0, 0, 0, 0)' || quietStyle.backgroundColor === 'transparent'), filledCount, ownerOverride: Boolean(ownerBeforeActions), references: Boolean(references && buttons.every(b => Boolean((b.getAttribute('aria-label') || b.textContent).trim()))), controls, statusNamed, cancelled: quiet?.dataset.cancelled === 'true'});
            })()"""
            if family == "dev":
                for kind in ("keyDown", "keyUp"):
                    _websocket_call(sock, {"method": "Input.dispatchKeyEvent", "params": {"type": kind, "key": "Tab", "code": "Tab", "windowsVirtualKeyCode": 9}}, 31)
                focus = _websocket_call(sock, {"method": "Runtime.evaluate", "params": {"expression": "document.activeElement?.matches('button:focus-visible') && (getComputedStyle(document.activeElement).outlineStyle !== 'none' || getComputedStyle(document.activeElement).boxShadow !== 'none')", "returnByValue": True}}, 32)
                target = _websocket_call(sock, {"method": "Runtime.evaluate", "params": {"expression": "JSON.stringify((() => { const r = document.querySelector('[data-details]')?.getBoundingClientRect(); return r && {x:r.left+r.width/2,y:r.top+r.height/2}; })())", "returnByValue": True}}, 4)
                point = json.loads(target["result"]["result"].get("value", "null"))
                if point:
                    _websocket_call(sock, {"method": "Input.dispatchMouseEvent", "params": {"type": "mousePressed", "x": point["x"], "y": point["y"], "button": "left", "clickCount": 1}}, 5)
                    _websocket_call(sock, {"method": "Input.dispatchMouseEvent", "params": {"type": "mouseReleased", "x": point["x"], "y": point["y"], "button": "left", "clickCount": 1}}, 6)
                evaluated = _websocket_call(sock, {"method": "Runtime.evaluate", "params": {"expression": expression, "returnByValue": True}}, 7)
            else:
                _websocket_call(sock, {"method": "Input.dispatchKeyEvent", "params": {"type": "keyDown", "key": "Tab", "code": "Tab", "windowsVirtualKeyCode": 9}}, 4)
                _websocket_call(sock, {"method": "Input.dispatchKeyEvent", "params": {"type": "keyUp", "key": "Tab", "code": "Tab", "windowsVirtualKeyCode": 9}}, 5)
                target = _websocket_call(sock, {"method": "Runtime.evaluate", "params": {"expression": "JSON.stringify((() => { const q=document.querySelector('button.quiet[data-cancel]'); const r=q?.getBoundingClientRect(); return r && {x:r.left+r.width/2,y:r.top+r.height/2,keyboard:document.activeElement===q}; })())", "returnByValue": True}}, 6)
                point = json.loads(target["result"]["result"].get("value", "null"))
                if point:
                    _websocket_call(sock, {"method": "Input.dispatchMouseEvent", "params": {"type": "mousePressed", "x": point["x"], "y": point["y"], "button": "left", "clickCount": 1}}, 7)
                    _websocket_call(sock, {"method": "Input.dispatchMouseEvent", "params": {"type": "mouseReleased", "x": point["x"], "y": point["y"], "button": "left", "clickCount": 1}}, 8)
                evaluated = _websocket_call(sock, {"method": "Runtime.evaluate", "params": {"expression": expression, "returnByValue": True}}, 9)
            payload = json.loads(evaluated["result"]["result"]["value"])
            dom.write_text(payload["html"], encoding="utf-8")
            accessibility = payload.get("references", False) and payload.get("primaryVisible", False) and (payload.get("controls", False) if family == "dev" else True)
            if family == "dev":
                accessibility = accessibility and payload.get("statusNamed", False) and focus["result"]["result"].get("value") is True
            geometry = bool(payload.get("primary") and payload["primary"]["height"] >= 44 and (payload["primary"]["width"] <= 220 if family == "dev" else True))
            interaction = payload.get("expanded") == "true" and payload.get("evidenceHidden") is False if family == "dev" else (point or {}).get("keyboard", False) is True and payload.get("cancelled") is True
            owner_override = payload.get("ownerOverride", False) if family == "fresh-confirmation" else True
            if family == "fresh-confirmation":
                accessibility = accessibility and payload.get("primaryFilled", False) and payload.get("quietQuiet", False) and payload.get("filledCount") == 1 and (payload.get("quiet") or {}).get("visible", False)
            screenshot = _websocket_call(sock, {"method": "Page.captureScreenshot", "params": {"format": "png"}}, 10 if family == "fresh-confirmation" else 8)
            png.write_bytes(base64.b64decode(screenshot["result"]["data"]))
        finally:
            if sock:
                sock.close()
            if process:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)
    rendered = dom.read_text(encoding="utf-8") if dom.exists() else ""
    screenshot = png.exists() and png.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n" and png.stat().st_size > 500
    return {"dom": bool(rendered), "interaction": interaction, "accessibility": accessibility, "geometry": geometry, "owner_override": owner_override, "screenshot": screenshot, "oracle": all([interaction, accessibility, geometry, owner_override, screenshot])}


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("family", choices=FAMILIES)
    parser.add_argument("seed", type=int)
    parser.add_argument("--workspace", type=Path, default=Path(".interface-flow-fixture"))
    args = parser.parse_args()
    prepare(args.workspace, args.family, args.seed)
    print(json.dumps(grade(args.workspace, args.family, args.seed), indent=2))
