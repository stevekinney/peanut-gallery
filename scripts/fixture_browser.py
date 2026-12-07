"""Local Chromium transport shared by the design replay and study fixtures."""
from __future__ import annotations

import base64
import http.client
import json
import os
import shutil
import socket
import subprocess
import tempfile
import time
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from typing import Any


class _QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_: Any) -> None:
        pass


def _browser() -> str:
    configured = os.environ.get("PEANUT_GALLERY_CHROMIUM")
    if configured:
        return configured
    caches = [Path(os.environ["PLAYWRIGHT_BROWSERS_PATH"])] if os.environ.get("PLAYWRIGHT_BROWSERS_PATH") else [
        Path.home() / "Library/Caches/ms-playwright", Path.home() / ".cache/ms-playwright",
        *([Path(os.environ["LOCALAPPDATA"]) / "ms-playwright"] if os.environ.get("LOCALAPPDATA") else [])]
    for cache in caches:
        for candidate in sorted(cache.glob("chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell*"), reverse=True):
            if candidate.is_file():
                return str(candidate)
    for name in ("chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "chrome"):
        found = shutil.which(name)
        if found:
            return found
    for candidate in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"):
        if Path(candidate).exists():
            return candidate
    raise RuntimeError("Set PEANUT_GALLERY_CHROMIUM to the path to Chrome or Chromium.")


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


@contextmanager
def fixture_browser(workspace, viewport, page="index.html", handler=_QuietHandler):
    """Serve a local fixture and yield its Chromium DevTools connection."""
    with tempfile.TemporaryDirectory(prefix="peanut-gallery-browser-") as profile:
        server = ThreadingHTTPServer(("127.0.0.1", 0), lambda *args, **kwargs: handler(*args, directory=str(workspace), **kwargs))
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        process: subprocess.Popen[str] | None = None
        sock: socket.socket | None = None
        try:
            port = _free_port()
            url = f"http://127.0.0.1:{server.server_port}/{page}"
            command = [_browser(), "--headless", "--disable-gpu", f"--user-data-dir={profile}", f"--window-size={viewport[0]},{viewport[1]}", f"--remote-debugging-port={port}", url]
            process = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, text=True)
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline:
                try:
                    sock = _connect_devtools(port)
                    break
                except (ConnectionError, OSError, StopIteration):
                    time.sleep(0.1)
            if sock is None:
                raise RuntimeError("Chromium DevTools did not become ready")
            _websocket_call(sock, {"method": "Runtime.enable"}, 1)
            _websocket_call(sock, {"method": "Page.enable"}, 2)
            wait_for_page_value(sock, f"location.href === {json.dumps(url)} && document.readyState === 'complete'", deadline)
            yield sock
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


def wait_for_page_value(sock, expression, deadline):
    while time.monotonic() < deadline:
        result = _websocket_call(sock, {
            "method": "Runtime.evaluate",
            "params": {"expression": expression, "returnByValue": True},
        }, 90)
        if result.get("result", {}).get("result", {}).get("value") is True:
            return
        time.sleep(0.05)
    raise RuntimeError(f"Chromium did not reach the expected page state: {expression}")
