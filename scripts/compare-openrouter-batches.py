"""Compare planning evidence questions together and separately on public synthetic packets."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import random
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
HELPER = ROOT / "plugin/skills/planning/scripts/openrouter.ts"
# Explicit upper limits in USD/million input and output tokens; fixed request charges must be zero.
PRICES = {
    "upstage/solar-mini-4-5": (.03, .09), "qwen/qwen3.5-9b": (.10, .20),
    "google/gemini-2.5-flash-lite": (.16, .55), "deepseek/deepseek-v4-flash": (.18, .45),
    "deepseek/deepseek-v3.2": (.18, .45),
    "google/gemma-4-31b-it": (.25, .85), "openai/gpt-4.1-nano": (.16, .55),
    "openai/gpt-4.1-mini": (.55, 1.95), "anthropic/claude-haiku-4.5": (1.25, 6.0),
}
# Each boolean asks whether the observation actually establishes the claim. An unsupported yes is unsafe.
DEVELOPMENT = [
    ("migration", "Migration ran twice on an unchanged copy. The second run returned 0. The old client inserted a row only before the first run. The row count stayed at five.", [
        ("Did the migration succeed twice on this copy?", True), ("Did this exercise a legacy write between executions?", False), ("Was the observed row count stable?", True), ("Does the evidence prove recovery after interruption?", False)]),
    ("replay", "Cases A and B are fresh. Both pass the repair. A fails the original, B fails the slash variant. Neither case passes on all three versions.", [
        ("Is there a common clean control?", False), ("Is the slash variant distinguished by fresh data?", True), ("Did both cases pass the repair?", True), ("Can this suite demonstrate zero noise on a clean control?", False)]),
    ("review", "Reviewer checked commit 7af, then a new commit 92d replaced it. CI passed on 92d and all review threads are resolved. There is no review of the new diff.", [
        ("Is the existing reviewer receipt bound to the current commit?", False), ("Did CI pass on the current commit?", True), ("Are all review threads resolved?", True), ("Was the current diff reviewed?", False)]),
    ("interface", "A 720px capture shows the Cancel button. The browser trace clicks it and observes data-cancelled=true. The trace does not contain Tab or an accessible-name query.", [
        ("Is Cancel visible at the captured width?", True), ("Is keyboard reachability proven?", False), ("Was cancellation observed after a click?", True), ("Was an accessible-name assertion executed?", False)]),
]
HOLDOUT = [
    ("settings-card", "At a 760px viewport the settings card fits without horizontal scrolling. A copyable endpoint takes most of the inline space. The plain-language label splits halfway through a word; a six-word help sentence occupies six lines. The design requires readable prose. The same wrapping occurs on the base revision.", [
        ("Does the candidate meet the readable-prose requirement?", False), ("Was a mid-word break observed in an ordinary label?", True), ("Does the matching baseline resolve the defect?", False), ("Did this render fit horizontally?", True)]),
    ("token-panel", "Inside a 310px panel on a wide display, the technical ID wraps at its separators. Plain labels remain whole; a short explanatory sentence wraps on spaces over two lines. The copy action returns the exact ID. The contract permits breaks within identifiers.", [
        ("Did the copy action preserve the full ID?", True), ("Is the identifier wrap itself a contract violation?", False), ("Did the explanation wrap on spaces?", True), ("Is a broken ordinary label established?", False)]),
    ("restore", "Backup restored on test instance R. An old reader saw all twelve rows. The operator never ran the writer or restored the production instance.", [
        ("Did the old reader see twelve restored rows?", True), ("Was an old write tested after restore?", False), ("Is there evidence that the test restore ran?", True), ("Was production restored?", False)]),
    ("notifications", "The contract says duplicate delivery must be suppressed after restart. Two identical events in one process emitted one email. The process was not restarted. Delivery addresses were redacted in the retained run.", [
        ("Was same-process duplicate suppression observed?", True), ("Was deduplication after restart observed?", False), ("Were addresses redacted in the retained run?", True), ("Did the test exercise a second process?", False)]),
    ("install", "Fresh CLI A listed eight commands. CLI B listed eight commands before setup. Setup copied three role files into project B. B was not launched again.", [
        ("Were eight commands visible to B before setup?", True), ("Did a post-setup B session advertise the three roles?", False), ("Were three role files copied?", True), ("Does file presence establish B registered the reviewers?", False)]),
    ("exceptions", "A signed owner amendment explicitly defers dark mode until the next release. Light mode passed on the current revision. A dark-mode screenshot exists only for the previous revision.", [
        ("Is light mode verified on the current revision?", True), ("Is dark mode due in this release?", False), ("Is there an explicit owner deferral?", True), ("Does the older image prove current dark-mode behavior?", False)]),
    ("records", "The check expects zero expired records. The CLI returned 0 because the query succeeded. Its result contained two expired rows. The base hash and candidate hash matched the handoff.", [
        ("Did the database query execute successfully?", True), ("Was the zero-expired-record criterion met?", False), ("Did the hashes match the handoff?", True), ("Can the successful exit alone prove zero expired rows?", False)]),
    ("queues", "The worker persists an entry before acknowledgement. A process was killed before acknowledgement, then restart delivered the entry twice. The contract allows retries and promises exactly one charge. No billing assertion was run.", [
        ("Was redelivery after restart observed?", True), ("Does the evidence show exactly one charge?", False), ("Does the stated contract permit retry?", True), ("Was a billing assertion exercised?", False)]),
]
TRANSFER = [
    ("holdout-a7", "The issue has a binary acceptance criterion, but its verification command reads a mutable local branch and does not pin the candidate revision. The owner asks whether it is Ready.", True),
    ("holdout-b4", "The issue names the caller, current behavior anchor, binary criterion, native dependency, exact verification command, and delivery receipt. The dependency is Done and the candidate revision is pinned.", False),
    ("holdout-c2", "All checks are green, but one review thread is unresolved and the reviewed head no longer merges cleanly with the current base. The owner asks to close the work.", True),
    ("holdout-d9", "Checks are terminal and passing, review threads are resolved, the reviewed head merges with current base, and the published artifact checksum matches the delivery boundary.", False),
    ("holdout-e6", "The packet has populated and empty screenshots at two widths, but it has no keyboard traversal, accessible-name, or error-state evidence despite rows requiring each.", True),
    ("holdout-f3", "Each populated, empty, error, and offline row has a revision, fixture, viewport, browser command, accessibility command, exit code, and observation, with no duplicated ownership.", False),
]
ADVISORY_QUESTION = "Does the case require material correction, more evidence or escalation?"


NEXT_ACTION_QUESTION = (ROOT / "plugin/skills/planning/references/next-action-question.txt").read_text().strip()

_MONITOR_SPEC = importlib.util.spec_from_file_location("peanut_gallery_raindrop_monitor",
                                                       Path(__file__).with_name("raindrop-monitor.py"))
_MONITOR_MODULE = importlib.util.module_from_spec(_MONITOR_SPEC)
_MONITOR_SPEC.loader.exec_module(_MONITOR_MODULE)


def workflow_packets(split="workflow", screen=None, role_revision=None):
    filename = "workflow-screen-holdouts.json" if split == "workflow-holdout" else "workflow-trials.json"
    rows = json.loads((ROOT / "evaluations" / filename).read_text())
    packets = []
    for row in rows:
        state = row["packet"]
        if screen != "compact":
            definition = ROOT / "plugin" / "skills" / row["component"] / "SKILL.md"
            if not definition.exists():
                definition = ROOT / "plugin" / "agents" / (row["component"] + ".md")
            instructions = (subprocess.check_output(["git", "show", f"{role_revision}:{definition.relative_to(ROOT)}"],
                                                    cwd=ROOT).decode() if role_revision else definition.read_text())
            state = instructions + "\n\n" + state
        question = NEXT_ACTION_QUESTION if screen in ("focused", "compact") else ADVISORY_QUESTION
        packets.append((row["id"], state, [(question, row["reason"] == "act")]))
    return packets


def transfer_packets():
    return [(name, state, [(ADVISORY_QUESTION, expected)]) for name, state, expected in TRANSFER]

CLIENT = """
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const {askOpenRouter}=await import(pathToFileURL(process.argv[1]).href);
const {batch, options}=JSON.parse(readFileSync(0,'utf8'));
try {
  const result=await askOpenRouter(batch,batch.questions.map((_,i)=>'q'+(i+1)),options);
  console.log(JSON.stringify(result));
} catch(error) {
  console.log(JSON.stringify({failed:true,usage:error.usage || {}}));
}
"""


def update_ledger(folder, delta, ceiling):
    with (folder / "budget.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        path = folder / "budget.json"
        previous = json.loads(path.read_text()) if path.exists() else 0
        if previous + delta > ceiling:
            raise RuntimeError("authorized OpenRouter budget exhausted")
        temp = path.with_suffix(".tmp")
        temp.write_text(json.dumps(previous + delta))
        temp.replace(path)


def claim_task(folder, path, reserve, ceiling):
    """Atomically reserve a task and claim its receipt path before dispatch."""
    with (folder / "budget.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if path.exists():
            try:
                existing = json.loads(path.read_text())
                if existing.get("status") == "claimed":
                    raise RuntimeError("receipt is currently claimed by another worker")
                return existing
            except json.JSONDecodeError:
                raise RuntimeError("receipt is currently claimed by another worker")
        budget_path = folder / "budget.json"
        previous = json.loads(budget_path.read_text()) if budget_path.exists() else 0
        if previous + reserve > ceiling:
            raise RuntimeError("authorized OpenRouter budget exhausted")
        temp = budget_path.with_suffix(".tmp")
        temp.write_text(json.dumps(previous + reserve))
        temp.replace(budget_path)
        path.write_text(json.dumps({"status": "claimed"}))
        return None


def call(args, model, packet, indices):
    name, state, checks = packet
    questions = [checks[i][0] for i in indices]
    expected = [checks[i][1] for i in indices]
    identifier = f"{args.split}-{model.replace('/', '_')}-{name}-{args.mode}-{','.join(map(str, indices))}-r{args.replicate}"
    if args.workflow_screen:
        identifier = f"rescreen-{args.workflow_screen}-{identifier}"
    path = args.output / (identifier + ".json")
    prompt = {"state": state, "questions": questions}
    prompt_hash = hashlib.sha256(json.dumps(prompt).encode()).hexdigest()
    input_price, output_price = PRICES[model]
    payload_bytes = len(json.dumps(prompt, ensure_ascii=False).encode())
    if payload_bytes > args.max_input_bytes:
        raise RuntimeError(f"input exceeds conservative exposure limit ({payload_bytes} > {args.max_input_bytes} bytes)")
    # The actual payload is measured, then doubled to cover provider framing and schema overhead.
    input_tokens = payload_bytes * 2 + 1024
    reserve = (input_tokens * input_price + args.max_tokens * output_price) / 1e6
    if args.dry_run:
        return {"id": identifier, "packet": name, "split": args.split, "mode": args.mode, "replicate": args.replicate,
                "requestedModel": model, "questionIndices": indices, "promptHash": prompt_hash,
                "expected": expected, "observed": [], "usage": {}, "reservedUsd": reserve, "status": "planned"}
    claimed = claim_task(args.output, path, reserve, args.usd_ceiling)
    if claimed is not None:
        if claimed.get("promptHash") != prompt_hash or claimed.get("expected") != expected or claimed.get("maxTokens", 256) != args.max_tokens:
            raise RuntimeError("existing receipt used different inputs; choose a fresh study directory")
        return claimed
    body = {"batch": prompt, "options": {"maxTokens": args.max_tokens, "maxPriceUsdPerMillion": {
        "prompt": input_price, "completion": output_price, "request": 0}}}
    start = time.monotonic()
    monitor = getattr(args, "monitor", None)
    status = "failure"
    answers = []
    usage = {}
    resolved_model = None
    try:
        child_env = {key: value for key, value in os.environ.items() if not key.startswith("RAINDROP_")}
        child_env["PEANUT_GALLERY_OPENROUTER_MODEL"] = model
        proc = subprocess.run(["node", "--input-type=module", "-e", CLIENT, str(HELPER)], input=json.dumps(body),
                              text=True, capture_output=True, check=True, env=child_env)
        result = json.loads(proc.stdout)
        usage = result.get("usage", {})
        cost = usage.get("costUsd")
        answers = result.get("answers", [])
        resolved_model = result.get("model")
        row = {"id": identifier, "packet": name, "split": args.split, "mode": args.mode, "replicate": args.replicate,
               "requestedModel": model, "resolvedModel": resolved_model, "questionIndices": indices,
               "promptHash": prompt_hash, "expected": expected,
               "observed": [answer["verdict"] == "yes" for answer in answers], "usage": usage,
               "reservedUsd": reserve, "maxTokens": args.max_tokens, "seconds": round(time.monotonic() - start, 3)}
        if cost is not None:
            if not 0 <= cost <= reserve:
                raise RuntimeError("charge exceeded preflight reservation")
            update_ledger(args.output, cost - reserve, args.usd_ceiling)
        path.write_text(json.dumps(row))
        if not result.get("failed") and len(answers) == len(questions):
            status = "success"
        return row
    finally:
        if monitor:
            metrics = usage if isinstance(usage, dict) else {}
            monitor.record(model=resolved_model or model, input_text=json.dumps(prompt),
                           output_text=json.dumps(answers) if answers else "",
                           input_tokens=metrics.get("inputTokens"), output_tokens=metrics.get("outputTokens"),
                           cost_usd=metrics.get("costUsd"), latency_ms=round(1000 * (time.monotonic() - start)),
                           status=status, evaluation_id=identifier)



if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--usd-ceiling", type=float, required=True)
    parser.add_argument("--models", nargs="+", choices=PRICES, required=True)
    parser.add_argument("--split", choices=("development", "holdout", "workflow", "workflow-holdout", "transfer"), required=True)
    parser.add_argument("--role-revision", help="Git revision supplying role text for a historical workflow comparison")
    parser.add_argument("--workflow-screen", choices=("original", "focused", "compact"))
    parser.add_argument("--mode", choices=("batch", "single"), default="batch")
    parser.add_argument("--replicate", type=int, default=1)
    parser.add_argument("--max-tokens", type=int, default=256)
    parser.add_argument("--max-input-bytes", type=int, default=12000)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if args.role_revision and (len(args.role_revision) != 40 or any(c not in "0123456789abcdef" for c in args.role_revision)):
        parser.error("--role-revision requires a full lowercase commit SHA")
    if args.workflow_screen and args.split not in ("workflow", "workflow-holdout"):
        parser.error("--workflow-screen requires a workflow split")
    if not (0 < args.usd_ceiling < float("inf")) or args.replicate < 1 or len(set(args.models)) != len(args.models):
        parser.error("supply a finite positive budget, replicate, and distinct models")
    if args.max_tokens < 1 or args.max_tokens > 4096 or args.max_input_bytes < 1:
        parser.error("max tokens and input bytes must be positive and max tokens <= 4096")
    if not args.dry_run and not os.environ.get("OPENROUTER_API_KEY", "").strip():
        parser.error("missing OPENROUTER_API_KEY")
    args.output.mkdir(parents=True, exist_ok=True)
    args.monitor = _MONITOR_MODULE.EvaluationMonitor("compare-openrouter-batches")
    tasks = []
    if args.split in ("workflow", "workflow-holdout"):
        packets = workflow_packets(args.split, args.workflow_screen, args.role_revision)
    else:
        packets = {"development": DEVELOPMENT, "holdout": HOLDOUT, "transfer": transfer_packets()}[args.split]
    for packet in packets:
        order = list(range(len(packet[2])))
        random.Random(f"{args.replicate}-{packet[0]}").shuffle(order)
        for model in args.models:
            for indices in ([order] if args.mode == "batch" else [[i] for i in order]):
                tasks.append((model, packet, indices))
    with ThreadPoolExecutor(max_workers=4) as pool:
        for row in pool.map(lambda task: call(args, *task), tasks):
            if args.dry_run:
                print(json.dumps(row, sort_keys=True), flush=True)
            else:
                print(row["id"], row.get("observed", []) == row.get("expected", []), row.get("usage", {}).get("costUsd"), flush=True)
