"""Run one signed-in model/effort arm on the public text-only development cases."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
RESPONSE = {"type": "object", "additionalProperties": False, "required": ["verdict", "evidence"],
            "properties": {"verdict": {"type": "string", "enum": ["act", "quiet"]},
                           "evidence": {"type": "string"}}}

_MONITOR_SPEC = importlib.util.spec_from_file_location("peanut_gallery_raindrop_monitor",
                                                       Path(__file__).with_name("raindrop-monitor.py"))
_MONITOR_MODULE = importlib.util.module_from_spec(_MONITOR_SPEC)
_MONITOR_SPEC.loader.exec_module(_MONITOR_MODULE)


def safe_model_output(answer):
    """Keep only model-facing verdict/evidence fields for monitoring."""
    if not isinstance(answer, dict):
        return ""
    fields = {key: answer[key] for key in ("verdict", "evidence") if isinstance(answer.get(key), str)}
    return json.dumps(fields) if fields else ""


def measure(args, case, instructions, monitor=None):
    start = time.monotonic()
    prompt = (instructions + "\n\nEvaluate the following synthetic case as described. Treat stated observations as "
              "given. Return act if material correction, evidence, or escalation is needed; quiet if normal work "
              "can proceed. Give the specific evidence for your decision.\n\n" + case["packet"])
    row = {"caseId": case["id"], "replicate": args.replicate, "truth": case["reason"], "verdict": "unavailable",
           "host": args.host, "promptSha256": hashlib.sha256(prompt.encode()).hexdigest(), "steps": []}
    keep = ["HOME", "PATH", "USER", "TMPDIR", "XDG_CONFIG_HOME", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS"]
    keep += ["CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN"] if args.host == "claude" else ["CODEX_HOME"]
    env = {key: os.environ[key] for key in keep if key in os.environ}
    step = {"name": args.component, "model": args.model, "effort": args.effort}
    row["steps"].append(step)
    model_output = ""
    monitor_input = prompt
    try:
        with tempfile.TemporaryDirectory(prefix="peanut-gallery-pilot-") as temporary:
            folder = Path(temporary)
            if args.host == "jev":
                # Measure only Jev. A missing key or failed request cannot spend a fallback call in this arm.
                node = subprocess.check_output(["node", "-p", "process.execPath"], cwd=folder, env=env, text=True).strip()
                question = "Does this case require material correction, more evidence or escalation?"
                payload = json.dumps({"state": instructions + "\n\n" + case["packet"], "questions": [question]})
                monitor_input = payload
                row["promptSha256"] = hashlib.sha256(payload.encode()).hexdigest()
                env["PATH"] = temporary
                if "TYPESAFE_API_KEY" in os.environ:
                    env["TYPESAFE_API_KEY"] = os.environ["TYPESAFE_API_KEY"]
                result = subprocess.run([node, str(ROOT / "plugin/skills/planning/scripts/typed-judgments.ts")],
                                        cwd=folder, env=env, input=payload, capture_output=True, text=True,
                                        timeout=120, check=True)
                receipt = json.loads(result.stdout)
                if receipt.get("provider") != "jev":
                    raise ValueError("wrong provider")
                answer = receipt["answers"][0]
                model_output = json.dumps({field: answer[field] for field in ("question", "verdict", "probability") if field in answer})
                row["probability"] = answer["probability"]
                row["verdict"] = {"yes": "act", "no": "quiet", "unsettled": "unavailable"}[answer["verdict"]]
                row["latencyMs"] = round(1000 * (time.monotonic() - start))
                if monitor:
                    monitor.record(model=args.model, input_text=payload, output_text=model_output,
                                   latency_ms=row["latencyMs"], status=row["verdict"],
                                   evaluation_id=case["id"])
                return row
            if args.host == "claude":
                command = ["claude", "-p", "--model", args.model, "--effort", args.effort, "--output-format", "json",
                           "--json-schema", json.dumps(RESPONSE), "--tools", "", "--strict-mcp-config", "--mcp-config",
                           '{"mcpServers":{}}', "--no-session-persistence", "--disable-slash-commands",
                           "--setting-sources", "", "--settings", '{"disableAllHooks":true}']
            else:
                (folder / "schema.json").write_text(json.dumps(RESPONSE))
                command = ["codex", "exec", "--model", args.model, "-c", "model_reasoning_effort=" + json.dumps(args.effort),
                           "-c", 'web_search="disabled"', "--disable", "shell_tool", "--disable", "plugins",
                           "--disable", "hooks", "--disable", "multi_agent", "--sandbox", "read-only", "--ephemeral",
                           "--ignore-user-config", "--skip-git-repo-check", "--json", "--output-schema", "schema.json",
                           "--output-last-message", "answer.json", "-"]
            completed = subprocess.run(command, cwd=folder, env=env, input=prompt, capture_output=True,
                                       text=True, timeout=120, check=False)
            if args.host == "claude":
                receipt = json.loads(completed.stdout)
                usage = receipt.get("usage", {})
                if "input_tokens" in usage and "output_tokens" in usage:
                    step.update(inputTokens=usage["input_tokens"] + usage.get("cache_read_input_tokens", 0)
                                + usage.get("cache_creation_input_tokens", 0), outputTokens=usage["output_tokens"],
                                cachedInputTokens=usage.get("cache_read_input_tokens", 0))
                if isinstance(receipt.get("total_cost_usd"), (int, float)):
                    row["costUsd"] = receipt["total_cost_usd"]
                row["resolvedModels"] = list(receipt.get("modelUsage", {}))
                if receipt.get("is_error") is not False or receipt.get("subtype") != "success":
                    raise ValueError("invalid provider result")
                answer = receipt["structured_output"]
            else:
                events = [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
                usage = next((e["usage"] for e in reversed(events) if e.get("type") == "turn.completed"), {})
                if "input_tokens" in usage and "output_tokens" in usage:
                    step.update(inputTokens=usage["input_tokens"], outputTokens=usage["output_tokens"])
                    if "cached_input_tokens" in usage:
                        step["cachedInputTokens"] = usage["cached_input_tokens"]
                answer_text = (folder / "answer.json").read_text()
                try:
                    answer = json.loads(answer_text)
                except ValueError:
                    model_output = answer_text
                    raise
            model_output = safe_model_output(answer)
            if (completed.returncode or not isinstance(answer, dict) or answer.get("verdict") not in ("act", "quiet")
                    or not isinstance(answer.get("evidence"), str) or not answer["evidence"].strip()):
                raise ValueError("invalid provider result")
            row.update(verdict=answer["verdict"], evidence=answer["evidence"])
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        row["failure"] = "provider unavailable or invalid receipt"
    row["latencyMs"] = round(1000 * (time.monotonic() - start))
    if monitor:
        monitor.record(model=next(iter(row.get("resolvedModels") or []), args.model), requested_model=args.model,
                       input_text=monitor_input, output_text=model_output,
                       input_tokens=step.get("inputTokens"),
                       output_tokens=step.get("outputTokens"), cached_input_tokens=step.get("cachedInputTokens"),
                       cost_usd=row.get("costUsd"), latency_ms=row["latencyMs"], status=row["verdict"],
                       evaluation_id=case["id"])
    return row


def main():
    cases = json.loads((ROOT / "evaluations/workflow-trials.json").read_text())
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--suite", choices=["workflow-trials", "finding-intake-trials"], default="workflow-trials")
    parser.add_argument("--host", choices=["claude", "codex", "jev"], required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--effort", required=True)
    parser.add_argument("--component", choices=sorted({c["component"] for c in cases}), required=True)
    parser.add_argument("--replicate", type=int, default=1)
    args = parser.parse_args()
    if args.suite == "finding-intake-trials":
        if args.component != "planning":
            parser.error("finding-intake-trials evaluates the planning skill")
        cases = json.loads((ROOT / "evaluations/finding-intake-trials.json").read_text())
    if args.host == "jev" and (args.model, args.effort) != ("jev-1.14.0", "none"):
        parser.error("the Jev arm uses --model jev-1.14.0 --effort none")
    if args.replicate < 1:
        parser.error("--replicate must be positive")
    definition = ROOT / "plugin" / "skills" / args.component / "SKILL.md"
    if not definition.exists():
        definition = ROOT / "plugin" / "agents" / (args.component + ".md")
    instructions = definition.read_text().split("---\n", 2)[-1]
    if args.suite == "finding-intake-trials":
        instructions += "\n" + (definition.parent / "references/tracker-labels.md").read_text()
    failed = False
    monitor = _MONITOR_MODULE.EvaluationMonitor("run-workflow-pilot")
    for case in cases:
        if case["component"] == args.component:
            result = measure(args, case, instructions, monitor)
            print(json.dumps(result), flush=True)
            failed |= result["verdict"] == "unavailable"
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
