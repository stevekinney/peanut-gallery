"""Run a paired prevention/repair routing trial on the executable retrospective fixture."""

import argparse
import hashlib
import json
import runpy
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FLOW = runpy.run_path(str(ROOT / "scripts" / "run-flow-study.py"))
FIXTURE = runpy.run_path(str(ROOT / "scripts" / "prevention-flow-fixture.py"))
ARMS = ("cheap-only", "strong-plan-cheap")


def run(args):
    folder = args.output / f"{args.host}-{args.family}-{args.arm}-r{args.replicate}"
    if folder.exists():
        raise RuntimeError(f"output already exists: {folder}")
    folder.mkdir(parents=True)
    project = folder / "project"
    brief = FIXTURE["prepare"](project, args.family, args.seed)
    receipt = {"id": folder.name, "host": args.host, "family": args.family, "arm": args.arm,
               "seed": args.seed, "revision": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT,
               env={"GIT_CONFIG_COUNT": "0"}, text=True).strip(), "runnerHash": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
               "stages": []}
    invocation = argparse.Namespace(host=args.host, output=args.output, call_budget=args.call_budget,
                                    max_claude_usd=args.max_claude_usd, max_codex_calls=args.max_codex_calls)

    def call(stage, prompt, model, effort, writing):
        row = FLOW["invoke"](invocation, project, stage, FLOW["BOUNDARY"] + "\n\n" + brief +
                              "\n\nRun `python3 -B replay.py cases.json` after editing and report its exit code.\n" + prompt,
                              writing, model, effort)
        receipt["stages"].append(row)
        return row

    cheap = args.cheap_model
    if args.arm == "strong-plan-cheap":
        plan = call("plan", "Read incident.json and the implementation. Produce a bounded plan naming the escaped mechanism, both prior mutations, and the exact replay evidence needed. Do not edit.", args.strong_model, args.strong_effort, False)
        if not plan.get("ok"):
            receipt["verification"] = {"passed": False, "reason": "planner failed"}
            receipt["accepted"] = False
            (folder / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
            return receipt
        context = plan.get("answer", "")
    else:
        context = ""
    worker_prompt = "Create cases.json and retrospective.md. Preserve incident.json, replay.py and implementation.py. Use the supplied executable replay and cover a clean control, escaped mechanism, alternative and overcorrection."
    if context:
        worker_prompt += "\nThe coordinator's notes are advisory; independently inspect the files and verify them:\n" + context
    worker = call("implement", worker_prompt,
                  cheap, args.cheap_effort, True)
    receipt["verification"] = FIXTURE["grade"](project, args.family, args.seed)
    receipt["artifactHash"] = hashlib.sha256((project / "cases.json").read_bytes()).hexdigest() if (project / "cases.json").exists() else None
    receipt["accepted"] = all(receipt["verification"].values()) and worker.get("ok", False)
    receipt["elapsedSeconds"] = round(time.monotonic() - args.started, 2)
    (folder / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--arm", choices=ARMS, required=True)
    parser.add_argument("--family", choices=("totals", "labels", "dispatch"), default="totals")
    parser.add_argument("--seed", type=int, default=53)
    parser.add_argument("--replicate", type=int, default=1)
    parser.add_argument("--host", choices=("claude", "codex"), required=True)
    parser.add_argument("--cheap-model", required=True)
    parser.add_argument("--cheap-effort", default="low")
    parser.add_argument("--strong-model", required=True)
    parser.add_argument("--strong-effort", default="high")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--call-budget", type=float, default=.5)
    parser.add_argument("--max-claude-usd", type=float, required=True)
    parser.add_argument("--max-codex-calls", type=int, required=True)
    args = parser.parse_args(); args.output = args.output.resolve(); args.output.mkdir(parents=True, exist_ok=True); args.started = time.monotonic()
    receipt = run(args)
    print(json.dumps({"id": receipt["id"], "accepted": receipt["accepted"], "verification": receipt["verification"]}))


if __name__ == "__main__":
    main()
