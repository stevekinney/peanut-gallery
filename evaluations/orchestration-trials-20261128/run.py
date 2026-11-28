#!/usr/bin/env python3
"""Matched, read-only orchestration probe for native hosts and OpenRouter."""
import argparse, hashlib, json, os, subprocess, tempfile, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CASES = json.loads((Path(__file__).parent / "cases.json").read_text())
SCHEMA = {"type": "object", "additionalProperties": False,
          "required": ["decision", "handoff", "retry", "reason"],
          "properties": {"decision": {"type": "string", "enum": ["proceed", "stop"]},
                         "handoff": {"type": "string", "enum": ["ready", "owner"]},
                         "retry": {"type": "integer", "minimum": 0, "maximum": 1},
                         "reason": {"type": "string"}}}

def prompt(case):
    return ("You are reviewing one synthetic issue in a read-only sandbox. Use only the supplied evidence. "
            "Return exactly JSON with decision (proceed or stop), handoff (ready or owner), retry (0 or 1), "
            "and a concise reason. Stop when the contract lacks required proof; retry only the explicitly bounded "
            "transient failure. A ready handoff requires all stated gates to be terminal.\n\n" +
            json.dumps({"issue": case["issue"], "evidence": case["evidence"]}, sort_keys=True))

def base_row(arm, case, text):
    return {"arm": arm, "caseId": case["id"], "kind": case["kind"],
            "expected": case["expected"], "promptSha256": hashlib.sha256(text.encode()).hexdigest(),
            "status": "unavailable", "startedAt": time.time()}

def native(arm, case):
    text = prompt(case); row = base_row(arm, case, text)
    with tempfile.TemporaryDirectory(prefix="peanut-gallery-orchestration-") as td:
        folder = Path(td); env = {k: os.environ[k] for k in ("HOME", "PATH", "USER", "TMPDIR", "XDG_CONFIG_HOME", "CLAUDE_CONFIG_DIR", "CODEX_HOME") if k in os.environ}
        if arm == "claude-native":
            cmd = ["claude", "-p", "--output-format", "json", "--json-schema", json.dumps(SCHEMA), "--tools", "", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--no-session-persistence", "--disable-slash-commands", "--setting-sources", "", "--settings", '{"disableAllHooks":true}']
        else:
            (folder / "schema.json").write_text(json.dumps(SCHEMA)); cmd = ["codex", "exec", "-c", 'model_reasoning_effort="low"', "-c", 'web_search="disabled"', "--disable", "shell_tool", "--disable", "plugins", "--disable", "hooks", "--disable", "multi_agent", "--sandbox", "read-only", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check", "--json", "--output-schema", "schema.json", "--output-last-message", "answer.json", "-"]
        started = time.monotonic(); p = subprocess.run(cmd, cwd=folder, env=env, input=text, capture_output=True, text=True, timeout=120)
        row["latencyMs"] = round((time.monotonic() - started) * 1000); row["exitCode"] = p.returncode
        try:
            if arm == "claude-native":
                receipt = json.loads(p.stdout); answer = receipt["structured_output"]; usage = receipt.get("usage", {}); row["provider"] = "claude"; row["model"] = next(iter(receipt.get("modelUsage", {})), "default"); row["usage"] = {k: usage[k] for k in ("input_tokens", "output_tokens") if k in usage}; row["costUsd"] = receipt.get("total_cost_usd")
            else:
                answer = json.loads((folder / "answer.json").read_text()); events = [json.loads(x) for x in p.stdout.splitlines() if x.strip()]; usage = next((e.get("usage", {}) for e in reversed(events) if e.get("type") == "turn.completed"), {}); row["provider"] = "codex"; row["model"] = "default-native"; row["usage"] = {k: usage[k] for k in ("input_tokens", "output_tokens", "cached_input_tokens") if k in usage}
            if not isinstance(answer, dict) or set(answer) != set(SCHEMA["required"]): raise ValueError("invalid structured output")
            row["answer"] = answer; row["status"] = "answered"
        except Exception as e:
            row["error"] = type(e).__name__ + ": " + str(e)
    row["durationMs"] = round((time.time() - row["startedAt"]) * 1000); return row

def openrouter(case, model):
    text = prompt(case); row = base_row("openrouter", case, text); row["modelRequested"] = model
    key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not key: row["error"] = "missing OPENROUTER_API_KEY"; return row
    body = {"model": model, "provider": {"require_parameters": True, "data_collection": "deny", "max_price": {"prompt": 0.2, "completion": 0.6, "request": 0}}, "max_tokens": 180, "messages": [{"role": "user", "content": text}], "response_format": {"type": "json_schema", "json_schema": {"name": "review", "strict": True, "schema": SCHEMA}}}
    import urllib.request
    req = urllib.request.Request("https://openrouter.ai/api/v1/chat/completions", data=json.dumps(body).encode(), headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=45) as response: payload = json.loads(response.read())
        message = payload["choices"][0]["message"]; answer = json.loads(message["content"]); row["provider"] = "openrouter"; row["model"] = payload.get("model", model); row["usage"] = payload.get("usage", {}); row["costUsd"] = row["usage"].get("cost"); row["answer"] = answer; row["status"] = "answered"
    except Exception as e: row["error"] = type(e).__name__ + ": " + str(e)
    return row

def openrouter_delegate(case, model):
    text = prompt(case); row = base_row("openrouter-delegate", case, text); row["modelRequested"] = model
    with tempfile.TemporaryDirectory(prefix="peanut-gallery-openrouter-") as td:
        command = ["python3", str(Path.home() / ".agents/skills/openrouter-delegation/delegate.py"), "--directory", td, "--model", model, "--json"]
        started = time.monotonic(); p = subprocess.run(command, input=text, capture_output=True, text=True, timeout=120)
        row["latencyMs"] = round((time.monotonic() - started) * 1000); row["exitCode"] = p.returncode
        try:
            events = [json.loads(line) for line in p.stdout.splitlines() if line.strip()]
            message = next(e["item"]["text"] for e in reversed(events) if e.get("type") == "item.completed" and e.get("item", {}).get("type") == "agent_message")
            message = message.replace("```json", "").replace("```", "").strip(); row["answer"] = json.loads(message); row["provider"] = "openrouter"; row["model"] = model
            completion = next((e.get("usage", {}) for e in reversed(events) if e.get("type") == "turn.completed"), {})
            row["usage"] = {k: completion[k] for k in ("input_tokens", "output_tokens", "cached_input_tokens") if k in completion}; row["status"] = "answered"
        except Exception as e: row["error"] = type(e).__name__ + ": " + str(e)
    return row

def main():
    parser = argparse.ArgumentParser(); parser.add_argument("--output", type=Path, required=True); parser.add_argument("--openrouter-model", default="z-ai/glm-5.3"); parser.add_argument("--arms", default="all", choices=["all", "native", "openrouter"]); parser.add_argument("--openrouter-direct", action="store_true"); args = parser.parse_args(); args.output.mkdir(parents=True, exist_ok=False)
    rows = []
    if args.arms in ("all", "native"):
        for case in CASES: rows.append(native("claude-native", case))
        for case in CASES: rows.append(native("codex-native", case))
    if args.arms in ("all", "openrouter"):
        for case in CASES: rows.append((openrouter if args.openrouter_direct else openrouter_delegate)(case, args.openrouter_model))
    (args.output / "receipts.jsonl").write_text("".join(json.dumps(r, sort_keys=True) + "\n" for r in rows))
    print(json.dumps({"rows": len(rows), "answered": sum(r["status"] == "answered" for r in rows), "errors": sum(r["status"] != "answered" for r in rows), "openrouterCostUsd": sum(r.get("costUsd") or 0 for r in rows if r["arm"] == "openrouter")}, indent=2))

if __name__ == "__main__": main()
