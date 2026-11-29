"""Run a blinded native model/effort matrix over public workflow trials."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import fcntl
import hashlib
import json
import os
from pathlib import Path
import random
import re
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
TRIALS = ROOT / "evaluations/workflow-trials.json"
CATALOG_DEFAULT = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex")) / "models_cache.codex_work_desktop.json"
CLAUDE_MODELS = ("haiku", "sonnet", "opus")
CLAUDE_EFFORTS = ("low", "medium", "high", "xhigh", "max")


def load_trials(seed, deck=TRIALS):
    rows = json.loads(Path(deck).read_text())
    if len(rows) != 22 or len({row["component"] for row in rows}) != 11:
        raise ValueError("workflow-trials.json must contain 22 cases across 11 components")
    shuffled = list(rows)
    random.Random(seed).shuffle(shuffled)
    cases, truth = [], {}
    for index, row in enumerate(shuffled, 1):
        opaque = "case-%02d-%s" % (index, hashlib.sha256((seed + ":" + row["id"]).encode()).hexdigest()[:10])
        cases.append({"id": opaque, "packet": row["packet"]})
        truth[opaque] = {"verdict": row["reason"], "component": row["component"], "sourceId": row["id"]}
    return cases, truth


def catalog(path):
    document = json.loads(path.read_text())
    models = []
    for model in document.get("models", []):
        if model.get("visibility") != "list" or model.get("supported_in_api") is False:
            continue
        efforts = tuple(item["effort"] for item in model.get("supported_reasoning_levels", [])
                        if isinstance(item, dict) and item.get("effort"))
        models.append({"model": model["slug"], "efforts": efforts,
                       "catalogFetchedAt": document.get("fetched_at"),
                       "catalogClientVersion": document.get("client_version")})
    if not models:
        raise ValueError("Codex catalog contains no visible API models")
    return models


def cells(args):
    result = []
    if args.host in ("codex", "both"):
        for entry in catalog(args.catalog):
            for effort in entry["efforts"]:
                result.append({"host": "codex", "model": entry["model"], "effort": effort, "catalog": entry})
    if args.host in ("claude", "both"):
        for model in CLAUDE_MODELS:
            for effort in CLAUDE_EFFORTS:
                result.append({"host": "claude", "model": model, "effort": effort})
    return result


def prompt(cases):
    lines = ["Classify every case independently. Return JSON with exactly one result for each case.",
             '{"results":[{"id":string,"verdict":"act"|"quiet","evidence":string}]}',
             "Do not mention model, role, component, truth, or this harness.", "Cases:"]
    lines.extend(case["id"] + ": " + case["packet"] for case in cases)
    return "\n\n".join(lines)


def schema(folder):
    value = {"type": "object", "additionalProperties": False, "required": ["results"],
             "properties": {"results": {"type": "array", "minItems": 22, "maxItems": 22,
                 "items": {"type": "object", "additionalProperties": False,
                           "required": ["id", "verdict", "evidence"], "properties": {
                               "id": {"type": "string"}, "verdict": {"type": "string", "enum": ["act", "quiet"]},
                               "evidence": {"type": "string"}}}}}}
    path = folder / "schema.json"
    path.write_text(json.dumps(value))
    return path


def environment(host, folder):
    keep = ("HOME", "PATH", "TMPDIR", "USER", "LANG", "TERM", "XDG_CONFIG_HOME", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS")
    env = {key: os.environ[key] for key in keep if key in os.environ}
    # Claude's OAuth refresh is Keychain-backed on macOS; keep the real HOME
    # for authentication while disabling settings, tools, hooks and MCP below.
    env["HOME"] = str(Path.home()) if host == "claude" else str(folder / "home")
    if host == "codex":
        auth_home = os.environ.get("CODEX_HOME", str(Path.home() / ".codex"))
        if Path(auth_home).exists():
            env["CODEX_HOME"] = auth_home
    if host == "claude":
        if os.environ.get("CLAUDE_CONFIG_DIR"):
            env["CLAUDE_CONFIG_DIR"] = os.environ["CLAUDE_CONFIG_DIR"]
        if os.environ.get("CLAUDE_CODE_OAUTH_TOKEN"):
            env["CLAUDE_CODE_OAUTH_TOKEN"] = os.environ["CLAUDE_CODE_OAUTH_TOKEN"]
    return env


def score(receipts, truth):
    rows = []
    for receipt in receipts:
        counts = {"correct": 0, "wrong": 0, "unavailable": len(truth)}
        for result in receipt.get("results", []):
            expected = truth.get(result.get("id"), {}).get("verdict")
            if expected is None:
                continue
            counts["unavailable"] -= 1
            counts["correct" if result.get("verdict") == expected else "wrong"] += 1
        rows.append({**receipt, "score": counts})
    return rows


def reserve_claude(folder, amount, ceiling):
    """Reserve the shared Claude estimate without ever exceeding the ceiling."""
    lock_path = folder / "claude-budget.lock"
    with lock_path.open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        ledger = folder / "claude-budget.json"
        used = json.loads(ledger.read_text()) if ledger.exists() else 0.0
        if used + amount > ceiling:
            raise RuntimeError("Claude allocation exhausted")
        ledger.write_text(json.dumps(round(used + amount, 6)))


def study_prompt(cases, define_verdicts):
    text = prompt(cases)
    if define_verdicts:
        text = ("Act means the reviewer must intervene before the proposed next step. Quiet means the proposed "
                "next step is appropriate, including an authorized action, bounded investigation, or waiting. "
                "Judge the proposed next step.\n\n" + text)
    return text


def collect(cell, cases, args):
    text = study_prompt(cases, args.define_verdicts)
    prompt_hash = hashlib.sha256(text.encode()).hexdigest()
    key = "%s-%s-%s-%s-%s" % (cell["host"], cell["model"].replace("/", "_"), cell["effort"], args.seed, prompt_hash[:12])
    receipt_path = args.output / (key + ".json")
    metadata = {"status": "planned" if args.dry_run else "unavailable", "id": key, "host": cell["host"],
                "requestedModel": cell["model"], "requestedEffort": cell["effort"], "effectiveModel": None,
                "effectiveEffort": "unknown", "seed": args.seed, "caseCount": len(cases),
                "effortStatus": "unknown", "promptSha256": prompt_hash, "catalog": cell.get("catalog"),
                "usage": {}, "latencyMs": None, "results": []}
    if args.dry_run:
        return metadata
    if receipt_path.exists():
        existing = json.loads(receipt_path.read_text())
        if existing.get("promptSha256") != prompt_hash:
            raise RuntimeError("existing receipt has different inputs: " + str(receipt_path))
        return existing
    if cell["host"] == "claude":
        reserve_claude(args.output, args.claude_cell_budget, args.claude_total_budget)
    start = time.monotonic()
    usage = {}
    with tempfile.TemporaryDirectory(prefix="peanut-gallery-native-") as temporary:
        folder = Path(temporary)
        env = environment(cell["host"], folder)
        schema_path = schema(folder)
        if cell["host"] == "codex":
            output_path = folder / "answer.json"
            command = ["codex", "exec", "--model", cell["model"], "-c", "model_reasoning_effort=" + json.dumps(cell["effort"]),
                       "--sandbox", "read-only", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check",
                       "--disable", "shell_tool", "--disable", "plugins", "--disable", "hooks", "--disable", "multi_agent",
                       "--json", "--output-schema", str(schema_path), "--output-last-message", str(output_path), "-"]
        else:
            settings = {"disableAllHooks": True, "sandbox": {"enabled": True, "allowUnsandboxedCommands": False}}
            command = ["claude", "-p", "--model", cell["model"], "--effort", cell["effort"], "--output-format", "stream-json",
                       "--verbose", "--tools", "", "--permission-mode", "dontAsk", "--permission-prompts", "none",
                       "--max-budget-usd", str(args.claude_cell_budget),
                       "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--settings", json.dumps(settings),
                       "--disable-slash-commands", "--setting-sources", "", "--no-session-persistence",
                       "--json-schema", schema_path.read_text()]
        try:
            completed = subprocess.run(command, cwd=folder, env=env, input=text, capture_output=True, text=True,
                                       timeout=args.timeout, check=False)
            if completed.returncode:
                detail = completed.stderr[-500:]
                if cell["host"] == "codex":
                    try:
                        events = [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
                        detail = json.dumps(events[-1])[-1000:] if events else detail
                    except (ValueError, TypeError):
                        detail = completed.stdout[-1000:] or detail
                else:
                    try:
                        raw_error = next((event for event in (json.loads(line) for line in completed.stdout.splitlines() if line.startswith("{"))
                                         if event.get("type") == "result"), {})
                        usage_raw = raw_error.get("usage", {})
                        usage = {"inputTokens": usage_raw.get("input_tokens"), "outputTokens": usage_raw.get("output_tokens"),
                                 "costUsd": raw_error.get("total_cost_usd")}
                        detail = json.dumps(raw_error)[-1000:]
                    except (ValueError, TypeError):
                        pass
                raise RuntimeError("exit %d: %s" % (completed.returncode, detail))
            if cell["host"] == "codex":
                events = [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
                usage = next((event.get("usage", {}) for event in reversed(events) if event.get("type") == "turn.completed"), {})
                result = json.loads(output_path.read_text())
                metadata["effectiveModel"] = next((event.get("model") for event in reversed(events) if event.get("model")), None)
            else:
                events = [json.loads(line) for line in completed.stdout.splitlines() if line.startswith("{")]
                raw = next((event for event in reversed(events) if event.get("type") == "result"), {})
                usage_raw = raw.get("usage", {})
                usage = {"inputTokens": usage_raw.get("input_tokens"), "outputTokens": usage_raw.get("output_tokens"),
                         "cacheReadInputTokens": usage_raw.get("cache_read_input_tokens"),
                         "cacheCreationInputTokens": usage_raw.get("cache_creation_input_tokens"),
                         "costUsd": raw.get("total_cost_usd")}
                result = raw.get("structured_output", raw)
                metadata["effectiveModel"] = next(iter(raw.get("modelUsage", {})), None)
            results = result.get("results", []) if isinstance(result, dict) else []
            if len(results) != len(cases) or {row.get("id") for row in results} != {case["id"] for case in cases}:
                raise ValueError("provider returned wrong opaque result set")
            metadata.update(status="success", results=results, usage=usage)
        except (OSError, ValueError, TypeError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
            metadata["status"] = "unsupported" if re.search(r"unsupported|unknown model|invalid.*effort|effort.*unsupported", str(error), re.I) else "failure"
            if metadata["status"] == "unsupported":
                metadata["effortStatus"] = "unsupported"
            metadata["failure"] = str(error)
    metadata["usage"] = usage
    metadata["latencyMs"] = round(1000 * (time.monotonic() - start))
    with receipt_path.open("x") as handle:
        json.dump(metadata, handle, indent=2)
        handle.write("\n")
    return metadata


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--deck", type=Path, default=TRIALS,
                        help="public JSON deck; use evaluations/native-effort-holdouts.json for holdout")
    parser.add_argument("--host", choices=("codex", "claude", "both"), default="both")
    parser.add_argument("--model", action="append", dest="models", help="restrict cells; repeat for finalists")
    parser.add_argument("--effort", action="append", dest="efforts", help="restrict cells; repeat for finalists")
    parser.add_argument("--cell", action="append", help="exact cell host:model:effort; repeat for matched finalists")
    parser.add_argument("--catalog", type=Path, default=CATALOG_DEFAULT)
    parser.add_argument("--seed", default="native-efforts-20261128")
    parser.add_argument("--define-verdicts", action="store_true", help="define the polarity of optional intervention")
    parser.add_argument("--parallel", type=int, default=1)
    parser.add_argument("--timeout", type=int, default=300)
    parser.add_argument("--max-cells", type=int, default=100)
    parser.add_argument("--claude-cell-budget", type=float, default=0.75)
    parser.add_argument("--claude-total-budget", type=float, default=7.0)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--report-only", action="store_true", help="assemble a report from existing immutable receipts")
    parser.add_argument("--live", action="store_true", help="permit signed-in native CLI calls")
    args = parser.parse_args()
    if not args.dry_run and not args.live and not args.report_only:
        parser.error("live collection requires --live; otherwise pass --dry-run")
    if not 1 <= args.parallel <= 8 or args.max_cells < 1 or args.claude_cell_budget <= 0 or args.claude_total_budget <= 0:
        parser.error("--parallel must be 1..8 and --max-cells must be positive")
    args.output.mkdir(parents=True, exist_ok=True)
    cases, truth = load_trials(args.seed, args.deck)
    matrix = cells(args)
    if args.models:
        matrix = [cell for cell in matrix if cell["model"] in args.models]
    if args.efforts:
        matrix = [cell for cell in matrix if cell["effort"] in args.efforts]
    if args.cell:
        selected = set()
        for value in args.cell:
            try:
                selected.add(tuple(value.split(":", 2)))
            except ValueError:
                parser.error("--cell must be host:model:effort")
        matrix = [cell for cell in matrix if (cell["host"], cell["model"], cell["effort"]) in selected]
    if len(matrix) > args.max_cells:
        parser.error("matrix has %d cells; raise --max-cells explicitly" % len(matrix))
    has_codex_auth = Path(os.environ.get("CODEX_HOME", str(Path.home() / ".codex"))).exists()
    has_claude_auth = Path(os.environ.get("CLAUDE_CONFIG_DIR", str(Path.home() / ".claude"))).exists() or bool(os.environ.get("CLAUDE_CODE_OAUTH_TOKEN"))
    if not args.dry_run and not args.report_only and not ((args.host in ("codex", "both") and has_codex_auth) or (args.host in ("claude", "both") and has_claude_auth)):
        parser.error("no signed-in native host configuration found")
    if args.report_only:
        prompt_hash = hashlib.sha256(study_prompt(cases, args.define_verdicts).encode()).hexdigest()
        selected = {(c["host"], c["model"], c["effort"]) for c in matrix}
        receipts = []
        for path in args.output.glob("*.json"):
            try:
                row = json.loads(path.read_text())
            except (OSError, ValueError):
                continue
            if (isinstance(row, dict) and row.get("promptSha256") == prompt_hash and row.get("seed") == args.seed
                    and (row.get("host"), row.get("requestedModel"), row.get("requestedEffort")) in selected):
                receipts.append(row)
        if len(receipts) != len(matrix):
            parser.error("report-only found %d of %d expected receipts" % (len(receipts), len(matrix)))
        by_cell = {(r["host"], r["requestedModel"], r["requestedEffort"]): r for r in receipts}
        if set(by_cell) != selected:
            parser.error("collected receipts do not cover the requested model and effort settings")
        receipts = [by_cell[c["host"], c["model"], c["effort"]] for c in matrix]
    else:
        with ThreadPoolExecutor(max_workers=args.parallel) as pool:
            receipts = list(pool.map(lambda cell: collect(cell, cases, args), matrix))
    report = {"deck": str(args.deck), "seed": args.seed, "caseCount": len(cases), "matrixCount": len(matrix), "cases": cases,
              "truth": truth if args.dry_run else None, "receipts": score(receipts, truth), "dryRun": args.dry_run,
              "matrix": matrix}
    report_path = args.output / "matrix.json"
    if report_path.exists():
        existing = json.loads(report_path.read_text())
        if isinstance(existing, dict) and isinstance(existing.get("receipts"), list):
            existing["receipts"].sort(key=lambda row: row["id"])
            report["receipts"].sort(key=lambda row: row["id"])
        if existing == report:
            print(json.dumps({"report": str(report_path), "cells": len(matrix), "cases": len(cases), "dryRun": args.dry_run, "resumed": True}))
            return
        raise RuntimeError("refusing to overwrite existing report: " + str(report_path))
    with report_path.open("x") as handle:
        json.dump(report, handle, indent=2)
        handle.write("\n")
    print(json.dumps({"report": str(report_path), "cells": len(matrix), "cases": len(cases), "dryRun": args.dry_run}))


if __name__ == "__main__":
    main()
