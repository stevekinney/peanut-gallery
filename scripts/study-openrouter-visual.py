"""Replay the native screenshot review with exact OpenRouter IDs and text-only verdicts."""

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import runpy
from urllib.error import HTTPError
from urllib.request import Request, urlopen

VISUAL = runpy.run_path(str(Path(__file__).with_name("study-visual-efforts.py")))
MODELS = [
    "deepseek/deepseek-v4.1-flash", "deepseek/deepseek-pro-latest", "minimax/minimax-h3-image",
    "google/gemini-nano-banana-2.1", "openai/gpt-image-2.5-sunburst",
]


def run(frames, output, structured):
    key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if not key:
        return
    content = [{"type": "text", "text": VISUAL["PROMPT"]}]
    hashes = {}
    for name in VISUAL["LABELS"]:
        raw = (frames / (name + ".png")).read_bytes()
        hashes[name] = hashlib.sha256(raw).hexdigest()
        url = "data:image/png;base64," + base64.b64encode(raw).decode()
        content.append({"type": "image_url", "image_url": {"url": url}})
    with output.open("x") as stream:
        for model in MODELS:
            if structured and model not in (MODELS[0], MODELS[3]):
                continue
            body = dict(model=model, messages=[dict(role="user", content=content)], modalities=["text"],
                        max_tokens=2048, provider=dict(max_price=dict(prompt=2, completion=8)))
            if structured:
                body.update(reasoning=dict(effort="none"), response_format=dict(type="json_object"))
                body["provider"]["require_parameters"] = True
            req = Request("https://openrouter.ai/api/v1/chat/completions", data=json.dumps(body).encode(),
                          headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"})
            row = dict(model=model, hashes=hashes, structured=structured)
            try:
                with urlopen(req, timeout=120) as response:
                    result = json.load(response)
                choice = result["choices"][0]
                row.update(resolved=result["model"], usage=result.get("usage"), finish=choice["finish_reason"],
                           answer=choice["message"].get("content"))
            except HTTPError as error:
                raw_error = json.loads(error.read()).get("error", {})
                row.update(httpStatus=error.code, error=raw_error.get("message"))
            print(json.dumps(row), file=stream, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("frames", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--live", action="store_true", required=True)
    parser.add_argument("--structured", action="store_true", help="request JSON and disable reasoning on compatible chat models")
    args = parser.parse_args()
    run(args.frames, args.output, args.structured)
