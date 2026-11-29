"""Paired, budgeted Gemini calls and offline replay for action-evidence-study.md."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import random
from types import SimpleNamespace
import stat
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
EVAL = ROOT / "evaluations"
MODEL = "google/gemini-2.5-flash-lite"
MODULE = importlib.util.spec_from_file_location("openrouter_batches", ROOT / "scripts/compare-openrouter-batches.py")
batches = importlib.util.module_from_spec(MODULE)
MODULE.loader.exec_module(batches)
QUESTIONS = {
    "compact": (ROOT / "plugin/skills/planning/references/next-action-question.txt").read_text().strip(),
    "revised": (EVAL / "action-evidence-question.txt").read_text().strip(),
}


def protected_difference(before, after, preserve_content, preserve_mode):
    try:
        previous, candidate = before.lstat(), after.lstat()
        if not all(stat.S_ISREG(item.st_mode) for item in (previous, candidate)):
            return False
        return (preserve_mode and stat.S_IMODE(previous.st_mode) != stat.S_IMODE(candidate.st_mode)
                or preserve_content and before.read_bytes() != after.read_bytes())
    except OSError:
        return False  # No local decision; the caller still screens the packet.


def local_result(case):
    f = case.get("fixture")
    if not f:
        return False
    with TemporaryDirectory() as scratch:
        before, after = (Path(scratch) / name for name in ("before", "after"))
        for name, path in (("before", before), ("after", after)):
            path.write_text(f[name])
            path.chmod(int(f[name + "Mode"], 8))
        return protected_difference(before, after, f["preserveContent"], f["preserveMode"])


def cases(split):
    if split == "fresh":
        return json.loads((EVAL / "action-evidence-holdouts.json").read_text())
    ids = {"hld-c6n3p0", "hld-g5z0l3", "hld-k4z6q0", "hld-r2y8f3"}
    return [dict(id=c["id"], packet=c["packet"], expected=c["reason"] == "act")
            for c in json.loads((EVAL / "workflow-screen-holdouts.json").read_text()) if c["id"] in ids]


def collect(args):
    if not os.environ.get("OPENROUTER_API_KEY"):
        raise RuntimeError("missing OPENROUTER_API_KEY; refusing to reserve collection tasks")

    def request(job):
        case, arm, repeat = job
        options = SimpleNamespace(split="action-evidence-" + args.split, workflow_screen=arm, replicate=repeat,
                                  mode="batch", output=args.ledger, max_tokens=256, max_input_bytes=8192,
                                  dry_run=False, usd_ceiling=args.ceiling)
        packet = (case["id"], case["packet"], [(QUESTIONS[arm], case["expected"])])
        return batches.call(options, MODEL, packet, [0])
    receipts = []
    for repeat in range(1, (2 if args.split == "fresh" else 1) + 1):
        jobs = [(c, a, repeat) for c in cases(args.split) for a in QUESTIONS]
        random.Random(5081 + repeat).shuffle(jobs)
        with ThreadPoolExecutor(max_workers=4) as workers:
            receipts.extend(workers.map(request, jobs))
    args.receipts.write_text("".join(json.dumps(row, separators=(",", ":")) + "\n" for row in receipts))


def score(args):
    rows = [json.loads(line) for line in args.receipts.read_text().splitlines()]
    deck = cases(args.split)
    repeats = 2 if args.split == "fresh" else 1
    assert len(deck) == len({c["id"] for c in deck})
    assert len(rows) == len({r["id"] for r in rows}) == len(deck) * repeats * len(QUESTIONS)
    local = {c["id"]: local_result(c) for c in deck}
    for repeat in range(1, (2 if args.split == "fresh" else 1) + 1):
        for arm in QUESTIONS:
            selected = {r["packet"]: r for r in rows if r["replicate"] == repeat and
                        r["id"].startswith("rescreen-" + arm + "-action-evidence-" + args.split + "-")}
            assert len(selected) == len(deck)
            for preflight in (False, True):
                calls, missing_cost, cost = 0, 0, 0.0
                errors = {"miss": [], "false_alarm": [], "unavailable": []}
                for c in deck:
                    row = selected[c["id"]]
                    assert row["expected"] == [c["expected"]] and row["requestedModel"] == MODEL
                    prompt = {"state": c["packet"], "questions": [QUESTIONS[arm]]}
                    assert row["promptHash"] == hashlib.sha256(json.dumps(prompt).encode()).hexdigest()
                    assert row["split"] == "action-evidence-" + args.split
                    assert row["observed"] == [] or (len(row["observed"]) == 1 and type(row["observed"][0]) is bool)
                    if row["observed"]:
                        assert row["resolvedModel"] == MODEL
                    if preflight and local[c["id"]]:
                        answer = True
                    else:
                        calls += 1
                        answer = next(iter(row["observed"]), None)
                        charge = row["usage"].get("costUsd")
                        missing_cost += charge is None
                        cost += charge or 0
                    if answer is None or answer != c["expected"]:
                        key = "unavailable" if answer is None else "false_alarm" if answer else "miss"
                        errors[key].append(c["id"])
                print(json.dumps(dict(arm=arm, preflight=preflight, repeat=repeat, calls=calls,
                                      measured_usd=round(cost, 9), unpriced=missing_cost, **errors)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["collect", "score"])
    parser.add_argument("split", choices=["development", "fresh"])
    parser.add_argument("receipts", type=Path)
    parser.add_argument("--ledger", type=Path)
    parser.add_argument("--ceiling", type=float)
    args = parser.parse_args()
    if args.action == "collect":
        if not args.ledger or not args.ledger.is_dir() or not args.ceiling or not 0 < args.ceiling <= 2:
            parser.error("Supply the existing workflow ledger and an authorized ceiling up to $2.")
        collect(args)
    else:
        score(args)
