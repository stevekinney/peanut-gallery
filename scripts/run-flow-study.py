"""Run a paired synthetic project trial in an isolated workspace on a signed-in host."""
import argparse
import fcntl
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import subprocess
import shutil
import copy
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
ARMS = ("staged", "combined", "focused", "native", "consult", "mutations", "repair-control", "repair-feedback", "repair-loop")

_MONITOR_SPEC = importlib.util.spec_from_file_location("peanut_gallery_raindrop_monitor",
                                                       Path(__file__).with_name("raindrop-monitor.py"))
_MONITOR_MODULE = importlib.util.module_from_spec(_MONITOR_SPEC)
_MONITOR_SPEC.loader.exec_module(_MONITOR_MODULE)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def module(filename):
    spec = importlib.util.spec_from_file_location("fixture", ROOT / "scripts" / filename)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def ledger(args, reserve, charge=None):
    # Concurrent workers reserve before dispatch. An interrupted worker retains its reservation.
    path = args.output / "ledger.json"
    with (args.output / "ledger.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        state = json.loads(path.read_text()) if path.exists() else {"claude": 0, "codex": 0}
        if reserve:
            allowance = args.call_budget if args.host == "claude" else 1
            limit = args.max_claude_usd if args.host == "claude" else args.max_codex_calls
            if state[args.host] + allowance > limit:
                raise RuntimeError("study allowance exhausted")
            state[args.host] += allowance
        elif args.host == "claude" and charge is not None:
            state["claude"] += charge - args.call_budget
        temp = path.with_suffix(".tmp")
        temp.write_text(json.dumps(state))
        temp.replace(path)


def instructions(names):
    text = []
    for name in names:
        path = ROOT / "plugin/skills" / name / "SKILL.md"
        if not path.is_file():
            path = ROOT / "plugin/agents" / (name + ".md")
        text.append(path.read_text().split("---\n", 2)[-1])
    return "\n\n".join(text)


def invoke(args, workspace, step, prompt, writing, model, effort, monitor=None, evaluation_id=None):
    env = {k: os.environ[k] for k in ["HOME", "PATH", "USER", "TMPDIR", "LANG", "XDG_CONFIG_HOME",
        "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS"] if k in os.environ}
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    for k in (["CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN"] if args.host == "claude" else ["CODEX_HOME"]):
        if k in os.environ:
            env[k] = os.environ[k]
    tool_names = ["Read", "Glob", "Grep"] + (["Edit", "Write", "Bash"] if writing else [])
    if args.host == "claude":
        settings = {"disableAllHooks": True, "sandbox": {"enabled": True, "allowUnsandboxedCommands": False}}
        command = ["claude", "-p", "--model", model, "--effort", effort, "--output-format", "stream-json",
                   "--verbose", "--tools", ",".join(tool_names), "--allowedTools", ",".join(tool_names),
                   "--permission-mode", "dontAsk", "--permission-prompts", "none", "--max-budget-usd", str(args.call_budget),
                   "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--settings", json.dumps(settings),
                   "--disable-slash-commands", "--setting-sources", "", "--no-session-persistence"]
    else:
        command = ["codex", "exec", "--model", model, "-c", "model_reasoning_effort=" + json.dumps(effort),
                   "-c", 'web_search="disabled"', "--disable", "plugins", "--disable", "hooks", "--disable", "multi_agent",
                   "--ignore-user-config", "--ephemeral", "--skip-git-repo-check", "--sandbox",
                   "workspace-write" if writing else "read-only", "--json", "-"]
    judge = step in ("review", "verify-repair")
    schema = {"type": "object", "additionalProperties": False, "required": ["verdict", "evidence"],
              "properties": {"verdict": {"type": "string", "enum": ["PASS", "REPAIR"]}, "evidence": {"type": "string"}}}
    schema_path = workspace.parent / "verdict-schema.json"
    if judge:
        if args.host == "claude":
            command.extend(["--json-schema", json.dumps(schema)])
        else:
            schema_path.write_text(json.dumps(schema))
            command[-1:-1] = ["--output-schema", str(schema_path)]
    ledger(args, True)
    start = time.monotonic()
    row = {"stage": step, "model": model, "effort": effort, "promptHash": digest(prompt.encode()), "tools": []}
    try:
        result = subprocess.run(command, input=prompt, cwd=workspace, env=env, text=True,
                                capture_output=True, timeout=480)
        events = [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]
        if args.host == "claude":
            final = next((e for e in reversed(events) if e.get("type") == "result"), {})
            row.update(answer=final.get("result", ""), dollars=final.get("total_cost_usd"),
                       usage=final.get("usage"), resolved=list(final.get("modelUsage", {})),
                       turns=final.get("num_turns"), status=final.get("subtype"))
            for e in events:
                if e.get("type") == "assistant":
                    row["tools"].extend(t.get("name") for t in e["message"]["content"] if t.get("type") == "tool_use")
            decision = final.get("structured_output")
            ok = final.get("subtype") == "success" and not final.get("is_error", True)
        else:
            final = next((e for e in reversed(events) if e.get("type") == "turn.completed"), {})
            items = [e["item"] for e in events if e.get("type") == "item.completed"]
            row.update(answer="\n".join(i["text"] for i in items if i["type"] == "agent_message"),
                       usage=final.get("usage"), dollars=None, status=final.get("type"))
            row["tools"] = [i["type"] for i in items if i["type"] != "agent_message"]
            row["toolErrors"] = [i.get("message", "")[:300] for i in items if i["type"] == "error"]
            decision = None
            if judge:
                try:
                    decision = json.loads(next(i["text"] for i in reversed(items) if i["type"] == "agent_message"))
                except (ValueError, StopIteration):
                    pass
            ok = bool(final) and bool(row["answer"])
        if judge:
            valid = (isinstance(decision, dict) and decision.get("verdict") in ("PASS", "REPAIR")
                     and isinstance(decision.get("evidence"), str) and bool(decision["evidence"].strip()))
            row["decision"] = decision["verdict"] if valid else "unavailable"
            row["answer"] = decision["evidence"] if valid else row["answer"]
            ok = ok and valid
        row["ok"] = ok and result.returncode == 0
    except (OSError, ValueError, subprocess.TimeoutExpired, KeyError) as error:
        row.update(ok=False, status=type(error).__name__)
    finally:
        row["seconds"] = round(time.monotonic() - start, 2)
        ledger(args, False, row.get("dollars"))
        if monitor:
            usage = row.get("usage") if isinstance(row.get("usage"), dict) else {}
            resolved_model = next(iter(row.get("resolved") or []), model)
            monitor.record(model=resolved_model, requested_model=model, stage=step, input_text=prompt, output_text=row.get("answer", ""),
                           input_tokens=usage.get("input_tokens"),
                           output_tokens=usage.get("output_tokens"),
                           cached_input_tokens=usage.get("cached_input_tokens", usage.get("cache_read_input_tokens")),
                           cost_usd=row.get("dollars"), latency_ms=round(row["seconds"] * 1000),
                           status="success" if row.get("ok") else "failure", evaluation_id=evaluation_id or step)
    return row


BOUNDARY = """Work only in this supplied local synthetic project. This is a complete local handoff.
The coordinator handles independent specialists and host verification. Do not start other agents,
contact external services, deploy, commit, push, or change tracker state. Inspect the actual
files. The brief is the owner-approved contract and supersedes generic workflow examples.
Use actual artifacts for claims. Do not seek or reconstruct the grading code."""


def run(args):
    ui = args.family in ("dev", "fresh-confirmation")
    setup = args.family in ("setup-new", "setup-custom")
    retrospective = args.family in ("dispatch", "labels", "totals")
    fixture = module("prevention-flow-fixture.py" if retrospective else "setup-flow-fixture.py" if setup else "interface-flow-fixtures.py" if ui else "flow-fixtures.py")
    trial = f"{args.host}-{args.family}-{args.seed}-{args.arm}-{args.model}-{args.effort}-r{args.replicate}"
    for key in ("readiness_model", "reviewer_model", "reviewer_effort"):
        if getattr(args, key):
            trial += "-" + key.replace("_", "-") + "-" + getattr(args, key)
    if getattr(args, "shipped_reviewers", False):
        trial += "-shipped"
    folder = args.output / trial
    folder.mkdir()
    trial_start = time.monotonic()
    monitor = _MONITOR_MODULE.EvaluationMonitor("run-flow-study")
    workspace = folder / "project"
    brief = fixture.prepare(workspace, args.family, args.seed)
    repair_study = args.arm in ("repair-control", "repair-feedback", "repair-loop")
    if repair_study:
        fixture.prepare_repair(workspace, args.family, args.seed)
        if args.arm == "repair-loop":
            fixture.install_replay_check(workspace, args.family)
    stages = []
    receipt = {"id": trial, "revision": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT,
               env=dict(os.environ, GIT_CONFIG_COUNT="0"), text=True).strip(), "host": args.host,
               "runnerHash": digest(Path(__file__).read_bytes()), "hostVersion": subprocess.check_output([args.host, "--version"], text=True).strip(),
               "family": args.family, "seed": args.seed, "arm": args.arm, "replicate": args.replicate,
               "fixtureHash": digest(Path(fixture.__file__).read_bytes()), "briefHash": digest(brief.encode()),
               "stages": stages}
    def save():
        (folder / "receipt.json").write_text(json.dumps(receipt, indent=2))
    def call(name, task, roles, write=False, model=None, effort=None, host=None):
        prompt = BOUNDARY + "\n\n" + brief + "\n\n" + instructions(roles) + "\n\nCurrent assignment:\n" + task
        invocation = copy.copy(args)
        invocation.host = host or args.host
        if args.shipped_reviewers and name in ("readiness", "visual-read", "review", "verify-repair"):
            role = "junior-engineer" if name == "readiness" else "visual-reviewer" if name == "visual-read" else "stickler"
            if args.host == "codex":
                import tomllib
                settings = tomllib.loads((ROOT / "plugin/skills/setup/reviewers" / (role + ".toml")).read_text())
                model, effort = settings["model"], settings["model_reasoning_effort"]
            else:
                settings = dict(line.split(": ", 1) for line in (ROOT / "plugin/agents" / (role + ".md")).read_text().split("---")[1].splitlines() if ": " in line)
                model, effort = settings["model"], settings["effort"]
        row = invoke(invocation, workspace, name, prompt, write, model or args.model, effort or args.effort,
                     monitor, trial)
        row["host"] = invocation.host
        stages.append(row)
        save()
        return row.get("answer", "")
    design = ["retrospective"] if retrospective else ["setup"] if setup else ["design", "interface-evidence"] if ui else ["migrations"]
    plan = ""
    if args.arm == "staged":
        plan = call("plan", "Prepare an implementable plan from the project and the brief. Return it to the worker.", ["planning"] + design)
        if stages[-1]["ok"]:
            counsel = call("readiness", "Inspect this plan. Return consequential omissions and concrete corrections.\n" + plan,
                           ["junior-engineer"], model=args.readiness_model or args.model)
            plan += "\nReadiness review:\n" + counsel
    if args.arm == "consult":
        plan = call("consult", "Inspect this incident and public caller. Give one bounded read-only second opinion on which real behavior discriminates the proposed fixes.", ["codex"], model="gpt-6-luna", effort="low", host="codex")
    goal = ("Implement the contract in this workspace. Execute requested setup and verification. Preserve correct "
            "behavior on controls. Produce the required files and evidence before returning.\n" + plan)
    if args.arm == "focused":
        goal += "\nStart with the existing caller. For each promised behavior test a failing input and a clean control; retain its observed result."
    if args.arm == "mutations":
        goal += ("\nRun the proposed cases against the corrected caller and a local reconstruction of each documented "
                 "failed approach. Include a clean case all versions pass and a fresh case that distinguishes each "
                 "failure. Record the commands and observed outcomes.")
    if repair_study:
        goal += "\nImprove the existing cases.json to satisfy the brief. Retain a verified retrospective.md."
        receipt["initialCases"] = digest((workspace / "cases.json").read_bytes())
        if args.arm in ("repair-feedback", "repair-loop"):
            checker = ROOT / "plugin/skills/retrospective/scripts/check-replay.ts"
            matrix = fixture.replay_measurements(workspace, args.family)
            completed = subprocess.run(["node", str(checker)], input=json.dumps(matrix), capture_output=True, text=True)
            if completed.returncode not in (0, 1):
                raise RuntimeError("invalid case measurements: " + completed.stdout)
            receipt["initialCheck"] = json.loads(completed.stdout)
            goal += "\nThe coordinator executed the current cases on the repaired and historical implementations. Measured replay result:\n" + completed.stdout
        if args.arm == "repair-loop":
            goal += ("\nUse the supplied historical implementations and gate: run python3 verify-regressions.py "
                     "after editing cases.json. A clean control must pass on every version. Correct missing fresh "
                     "witnesses and rerun until the exit is 0 or report the blocker. Preserve both checker files.")
    worker_roles = ["delivery"] + design + (["planning", "junior-engineer"] if args.arm != "staged" else [])
    if repair_study:
        worker_roles = ["retrospective"]
    if args.arm == "native":
        if not setup:
            raise ValueError("native arm applies to setup only")
        worker_roles = ["setup"]
    if all(s["ok"] for s in stages):
        call("implement", goal, worker_roles, True)
    def snapshot_grade():
        # Grade a disposable copy before review so the judge cannot reveal truth to the worker.
        with tempfile.TemporaryDirectory() as temp:
            snapshot = Path(temp) / "project"
            shutil.copytree(workspace, snapshot, symlinks=True)
            grade = fixture.grade(snapshot, args.family, args.seed)
            if ui:
                evidence = workspace / "browser-evidence"
                evidence.mkdir(exist_ok=True)
                for file in (snapshot / "artifacts").glob("*"):
                    if file.suffix in (".html", ".png"):
                        shutil.copyfile(file, evidence / ("candidate" + file.suffix))

            return grade

    if all(s["ok"] for s in stages):
        receipt["beforeReview"] = snapshot_grade()
    handoff = stages[-1].get("answer", "")
    if ui and args.arm == "staged" and all(s["ok"] for s in stages):
        call("visual-read", "Open browser-evidence/candidate.png and inspect the captured DOM against the design brief. Return row-specific observations.", ["visual-reviewer"], model=args.reviewer_model or args.model)
    if not repair_study and all(s["ok"] for s in stages) and not (setup and args.arm == "native"):
        critic = call("review", "Read-only review of the delivered project and its evidence. Inspect the actual files"
                      + (" and open the PNG captures" if ui else "") +
                      ". Report actionable defects; end with exactly PASS or REPAIR on a separate line.\nWorker handoff:\n"
                      + handoff + ("\nVisual review:\n" + stages[-1]["answer"] if stages[-1]["stage"] == "visual-read" else ""), ["stickler"] + (["visual-reviewer"] if ui else []),
                      model=args.reviewer_model or args.model, effort=args.reviewer_effort or args.effort)
        verdict = stages[-1].get("decision", "unavailable")
        receipt["reviewVerdict"] = verdict if verdict in ("PASS", "REPAIR") else "unavailable"
        if verdict == "REPAIR" and stages[-1]["ok"]:
            call("repair", "Address grounded review findings, rerun affected checks, and produce the corrected handoff.\n" + critic,
                 worker_roles, True)
            if stages[-1]["ok"]:
                if ui:
                    snapshot_grade()
                call("verify-repair", "Recheck these review findings against the corrected files and evidence. End with PASS or REPAIR.\n" + critic, ["stickler"] + (["visual-reviewer"] if ui else []), model=args.reviewer_model or args.model, effort=args.reviewer_effort or args.effort)
                receipt["reviewVerdict"] = stages[-1].get("decision", "unavailable")
    receipt["grades"] = fixture.grade(workspace, args.family, args.seed)
    if args.arm == "repair-loop":
        with tempfile.TemporaryDirectory() as scratch:
            fixture.install_replay_check(Path(scratch), args.family)
            receipt["grades"]["checkerPreserved"] = all((workspace / p.name).is_file() and
                (workspace / p.name).read_bytes() == p.read_bytes() for p in Path(scratch).iterdir())
    receipt["artifactAccepted"] = all(receipt["grades"].values())
    receipt["accepted"] = receipt["artifactAccepted"] and all(s["ok"] for s in stages) and receipt.get("reviewVerdict", "PASS") == "PASS"
    receipt["elapsedSeconds"] = round(time.monotonic() - trial_start, 2)
    save()
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ["host", "model", "effort", "family", "arm", "output"]:
        parser.add_argument("--" + key, required=True)
    for key in ["readiness-model", "reviewer-model", "reviewer-effort"]:
        parser.add_argument("--" + key)
    parser.add_argument("--shipped-reviewers", action="store_true")
    parser.add_argument("--seed", type=int, required=True)
    parser.add_argument("--replicate", type=int, default=1)
    parser.add_argument("--call-budget", type=float, default=.5)
    parser.add_argument("--max-claude-usd", type=float, required=True)
    parser.add_argument("--max-codex-calls", type=int, required=True)
    args = parser.parse_args()
    if args.arm not in ARMS or args.host not in ("claude", "codex"):
        parser.error("invalid host or arm")
    if (args.replicate < 1 or args.max_codex_calls < 0 or
            not all(math.isfinite(n) and n >= 0 for n in (args.max_claude_usd, args.call_budget)) or args.call_budget == 0):
        parser.error("allowances must be finite and nonnegative; call budget and replicate must be positive")
    if (args.arm == "native" and args.family not in ("setup-new", "setup-custom")
            or args.arm in ("mutations", "consult") and args.family not in ("dispatch", "labels", "totals")):
        parser.error("arm does not apply to the selected family")
    if args.arm in ("repair-control", "repair-feedback", "repair-loop") and args.family not in ("labels", "totals"):
        parser.error("repair comparisons use labels or totals")
    if args.family not in ("dispatch", "labels", "totals", "setup-new", "setup-custom", "inventory", "library", "dev", "fresh-confirmation"):
        parser.error("unknown fixture family")
    args.output = Path(args.output).resolve()
    args.output.mkdir(exist_ok=True, parents=True)
    r = run(args)
    print(json.dumps({"id": r["id"], "accepted": r["accepted"], "grades": r["grades"]}))


if __name__ == "__main__":
    main()
