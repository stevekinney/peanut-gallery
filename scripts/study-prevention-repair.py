"""Give each failed cheap-only prevention artifact one bounded fresh repair call."""

import argparse
import hashlib
import json
import runpy
import shutil
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FLOW = runpy.run_path(str(ROOT / "scripts" / "run-flow-study.py"))
FIXTURE = runpy.run_path(str(ROOT / "scripts" / "prevention-flow-fixture.py"))


def run(args):
    source = args.source / f"{args.host}-totals-cheap-only-r1/project"
    folder = args.output / f"{args.host}-totals-cheap-only-repair-r1"
    if folder.exists():
        raise RuntimeError(f"output already exists: {folder}")
    folder.mkdir(parents=True)
    project = folder / "project"
    shutil.copytree(source, project)
    before = FIXTURE["grade"](project, "totals", 53)
    brief = ("Run the retrospective for the incident and earlier attempted fixes. Deliver executable regression "
             "examples in cases.json and retrospective.md. Preserve source and incident records. Verify with "
             "python3 replay.py cases.json. Independent grading is supplied below.")
    checks = json.dumps({name: bool(value) for name, value in before.items()}, sort_keys=True)
    prompt = FLOW["BOUNDARY"] + "\n\n" + brief + "\n\nThe previous artifact is already in this workspace. "
    prompt += "The independent grader reported only these check names and booleans; infer the missing evidence from the files and contract, not from hidden answers:\n" + checks
    invocation = argparse.Namespace(host=args.host, output=args.output, call_budget=args.call_budget,
                                    max_claude_usd=args.max_claude_usd, max_codex_calls=args.max_codex_calls)
    row = FLOW["invoke"](invocation, project, "repair", prompt, True, args.model, args.effort)
    after = FIXTURE["grade"](project, "totals", 53)
    receipt = {"id": folder.name, "host": args.host, "family": "totals", "arm": "cheap-only-repair",
               "source": str(source), "sourceGrade": before, "stages": [row], "verification": after,
               "accepted": row.get("ok", False) and all(after.values()),
               "runnerHash": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
               "elapsedSeconds": round(time.monotonic() - args.started, 2)}
    (folder / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
    return receipt


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", choices=("claude", "codex"), required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--effort", default="low")
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--max-claude-usd", type=float, required=True)
    parser.add_argument("--max-codex-calls", type=int, required=True)
    parser.add_argument("--call-budget", type=float, default=.3)
    args = parser.parse_args(); args.source = args.source.resolve(); args.output = args.output.resolve(); args.output.mkdir(parents=True, exist_ok=True); args.started = time.monotonic()
    receipt = run(args)
    print(json.dumps({"id": receipt["id"], "accepted": receipt["accepted"], "verification": receipt["verification"]}))


if __name__ == "__main__":
    main()
