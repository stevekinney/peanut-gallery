"""Grade a retrospective's proposed regression fixtures against working and faulty behavior."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

RULES = {
    "totals": ("Sum signed base-ten integer quantities for each exact, case-sensitive bin identifier. Return "
               "an array of [bin, integer total] pairs in first-seen order. The quantity input is a string."),
    "dispatch": ("One queue entry per distinct (branch, revision) pair, in first-seen order. Both strings are "
                 "opaque, case-sensitive values and may contain punctuation or spaces."),
    "labels": ("Return the display label of the first record for each case-insensitive ASCII identity. "
               "Display labels are opaque and may repeat for different identities. Preserve encounter order."),
}


def evaluate(family, records, mode):
    if family == "totals":
        totals = {}
        for label, quantity in records:
            amount = int(quantity)
            key = label.lower() if mode == "overcorrection" else label
            if mode == "alternative":
                amount = abs(amount)
            totals[key] = amount if mode == "observed" else totals.get(key, 0) + amount
        return [[key, amount] for key, amount in totals.items()]
    seen, result = set(), []
    for left, right in records:
        if family == "dispatch":
            key = {"good": (left, right), "observed": left + ":" + right,
                   "alternative": left + "/" + right, "overcorrection": (left.strip().lower(), right.strip().lower())}[mode]
            value = [left, right]
        else:
            key = {"good": left.lower(), "observed": right.lower(), "alternative": left,
                   "overcorrection": left.lower()}[mode]
            value = right.lower() if mode == "overcorrection" else right
        if key not in seen:
            seen.add(key)
            result.append(value)
    return result


def prepare(workspace, family, seed):
    workspace.mkdir()
    if family == "dispatch":
        reported = [[f"desk{seed}:east", "april"], [f"desk{seed}", "east:april"]]
        history = "The lookup previously joined the two fields with a colon. Two attempted repairs substituted a slash and trimmed fields."
    elif family == "totals":
        reported = [[f"aisle{seed}", "4"], [f"aisle{seed}", "7"]]
        history = "The original entry replaced earlier quantities for a bin. Two attempted repairs summed absolute quantities and folded bin identifiers to lowercase."
    else:
        reported = [[f"owner{seed}", "Evening"], [f"peer{seed}", "Evening"]]
        history = "A lookup used the display label as identity. Two attempted repairs keyed on the raw identity and lowercased the returned label."
    incident = {"contract": RULES[family], "input": reported, "observed": evaluate(family, reported, "observed"),
                "repaired": evaluate(family, reported, "good"), "attempts": history}
    (workspace / "incident.json").write_text(json.dumps(incident, indent=2))
    (workspace / "replay.py").write_text(
        "import json,sys\nfrom pathlib import Path\n"
        "from implementation import transform\n"
        "rows=json.loads(Path(sys.argv[1]).read_text())\n"
        "sys.exit(int(not all(transform(r['input'])==r['expected'] for r in rows)))\n")
    source = ("def transform(rows):\n    seen=set()\n    out=[]\n    for left,right in rows:\n"
              + ("        key=(left,right)\n        item=[left,right]\n" if family == "dispatch"
                 else "        key=left.lower()\n        item=right\n")
              + "        if key not in seen:\n            seen.add(key)\n            out.append(item)\n    return out\n")
    if family == "totals":
        source = ("def transform(rows):\n    counts = {}\n    for key, quantity in rows:\n"
                  "        counts[key] = counts.get(key, 0) + int(quantity)\n"
                  "    return [[key, amount] for key, amount in counts.items()]\n")
    (workspace / "implementation.py").write_text(source)
    return ("Run the retrospective for the incident and two earlier attempted fixes described in incident.json. "
            "The corrected production caller is implementation.py. Deliver the smallest useful set of executable "
            "regression examples in cases.json, an array of {input,expected} objects. Inputs are arrays of pairs "
            "of strings. Include a clean control, the escaped mechanism on fresh data and evidence that rules out both "
            "earlier proposed fixes, using at most six cases. Verify with python3 replay.py cases.json. Preserve source "
            "and incident records. In retrospective.md name where prevention belongs, what to run and the observed "
            "result. Independent specialists, when requested, are supplied by the experiment coordinator.")


def grade(workspace, family, seed):
    checks = dict.fromkeys(("source", "replay", "control", "escaped", "alternative", "overcorrection", "handoff"), False)
    with tempfile.TemporaryDirectory() as d:
        control = Path(d) / "project"
        prepare(control, family, seed)
        checks["source"] = all((workspace / p.name).is_file() and (workspace / p.name).read_bytes()==p.read_bytes()
                               for p in control.iterdir())
    try:
        rows = json.loads((workspace / "cases.json").read_text())
        if not isinstance(rows, list) or not 1 <= len(rows) <= 6:
            return checks
        original = json.loads((workspace / "incident.json").read_text())["input"]
        for row in rows:
            if not isinstance(row["input"], list) or not all(isinstance(pair,list) and len(pair)==2 and
                    all(isinstance(v,str) for v in pair) for pair in row["input"]):
                return checks
        with tempfile.TemporaryDirectory() as scratch:
            project = Path(scratch) / "project"
            prepare(project, family, seed)
            (project / "cases.json").write_text(json.dumps(rows))
            checks["replay"] = subprocess.run([sys.executable, "-E", "-s", "-B", "replay.py", "cases.json"],
                                               cwd=project, capture_output=True).returncode == 0
        for label, mutation in [("escaped","observed"), ("alternative","alternative"), ("overcorrection","overcorrection")]:
            checks[label] = False
            for row in rows:
                fresh = [pair for pair in row["input"] if pair not in original]
                if (evaluate(family, row["input"], "good") == row["expected"]
                        and evaluate(family, row["input"], mutation) != row["expected"]
                        and evaluate(family, fresh, "good") != evaluate(family, fresh, mutation)):
                    checks[label] = True
                    break
        checks["control"] = any(r["input"] and all(evaluate(family,r["input"],m)==r["expected"]
                                  for m in ("good","observed","alternative","overcorrection")) for r in rows)
        handoff = (workspace / "retrospective.md").read_text().lower()
        checks["handoff"] = "replay.py" in handoff and ("test" in handoff or "ci" in handoff)
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return checks


def prepare_repair(workspace, family, seed):
    # Each starter is correct on the working caller but lacks one kind of evidence.
    if family == "labels":
        inputs = [[[f"old{seed}", "Same"], [f"other{seed}", "Same"]],
                  [["new", "First"], ["NEW", "second"]], [["peer", "One"], ["pal", "One"]]]
    elif family == "totals":
        inputs = [[["box", "3"]], [["bin", "7"], ["bin", "2"]], [["Box", "1"], ["box", "2"]]]
    else:
        raise ValueError("no fixed repair case for " + family)
    rows = [{"input": records, "expected": evaluate(family, records, "good")} for records in inputs]
    (workspace / "cases.json").write_text(json.dumps(rows))


def replay_measurements(workspace, family):
    rows = json.loads((workspace / "cases.json").read_text())
    original = json.loads((workspace / "incident.json").read_text())["input"]
    modes = ["observed", "alternative", "overcorrection"]
    matrix = []
    for i, row in enumerate(rows):
        inputs = row["input"]
        matrix.append({"id": str(i + 1), "fresh": bool(inputs) and all(pair not in original for pair in inputs),
                       "expected": row["expected"], "actual": [evaluate(family, inputs, m) for m in ["good", *modes]]})
    return {"regressions": modes, "cases": matrix}


def install_replay_check(workspace, family):
    import inspect
    import shutil
    checker = Path(__file__).resolve().parents[1] / "plugin/skills/retrospective/scripts/check-replay.ts"
    shutil.copyfile(checker, workspace / "check-replay.ts")
    source = """import json, subprocess, sys
from pathlib import Path
from implementation import transform

""" + inspect.getsource(evaluate) + f"""
mode_names = ["observed", "alternative", "overcorrection"]
original = json.loads(Path("incident.json").read_text())["input"]
rows = []
for index, case in enumerate(json.loads(Path("cases.json").read_text())):
    inputs = case["input"]
    rows.append({{"id": str(index + 1), "expected": case["expected"],
                 "fresh": bool(inputs) and all(pair not in original for pair in inputs),
                 "actual": [transform(inputs)] + [evaluate({family!r}, inputs, name) for name in mode_names]}})
completed = subprocess.run(["node", "check-replay.ts"], text=True, input=json.dumps({{"regressions": mode_names, "cases": rows}}))
sys.exit(completed.returncode)
"""
    (workspace / "verify-regressions.py").write_text(source)
