"""Export shareable measurements without prompts, source files, local paths or host transcripts."""
import argparse
from collections import Counter
import hashlib
import importlib.util
import shutil
import subprocess
import tempfile
import json
import re
from pathlib import Path


def stage_metrics(stage, host):
    usage = stage.get("usage") or {}
    cached = usage.get("cache_read_input_tokens" if host == "claude" else "cached_input_tokens")
    inputs = usage.get("input_tokens")
    if host == "claude":
        uncached = inputs
        written = usage.get("cache_creation_input_tokens")
    else:
        uncached = inputs - cached if inputs is not None and cached is not None else None
        written = usage.get("cache_write_input_tokens")
    return {"stage": stage["stage"], "host": host, "model": stage["model"], "effort": stage["effort"],
            "resolved": stage.get("resolved"), "promptHash": stage["promptHash"], "ok": stage["ok"],
            "status": stage.get("status"), "decision": stage.get("decision"), "seconds": stage["seconds"],
            "dollars": stage.get("dollars"), "uncachedInput": uncached, "cachedInput": cached,
            "cacheWritten": written, "outputTokens": usage.get("output_tokens"),
            "tools": dict(Counter(stage.get("tools", [])))}


def recheck(project, family, seed):
    filename = ("interface-flow-fixtures.py" if family in ("dev", "fresh-confirmation")
                else "prevention-flow-fixture.py" if family in ("dispatch", "labels", "totals")
                else "flow-fixtures.py")
    script = Path(__file__).with_name(filename)
    spec = importlib.util.spec_from_file_location("fixture", script)
    fixture = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fixture)
    with tempfile.TemporaryDirectory() as scratch:
        copy = Path(scratch) / "project"
        shutil.copytree(project, copy, symlinks=True)
        grade = fixture.grade(copy, family, seed)
        gate = None
        if hasattr(fixture, "replay_measurements"):
            try:
                matrix = fixture.replay_measurements(copy, family)
                source = json.loads((copy / "cases.json").read_text())
                matrix["cases"] = [r for r, case in zip(matrix["cases"], source) if case["input"]]
                checker = Path(__file__).resolve().parents[1] / "plugin/skills/retrospective/scripts/check-replay.ts"
                run = subprocess.run(["node", str(checker)], input=json.dumps(matrix), text=True, capture_output=True)
                if run.returncode not in (0, 1, 2):
                    raise RuntimeError(run.stderr)
                gate = json.loads(run.stdout)
            except (ValueError, KeyError, TypeError, FileNotFoundError):
                gate = {"passed": False, "error": "missing or malformed case measurements"}
        return grade, hashlib.sha256(script.read_bytes()).hexdigest(), gate


def export(folder, regrade=False):
    for path in sorted(folder.glob("*/receipt.json")):
        raw = json.loads(path.read_text())
        if "grades" not in raw:
            raise ValueError("Incomplete trial: " + path.parent.name)
        corrected = path.parent / "artifact-recheck.json"
        grades = json.loads(corrected.read_text()) if corrected.exists() else raw["grades"]
        row = {k:raw.get(k) for k in ("id","revision","runnerHash","fixtureHash","briefHash","host","hostVersion",
                                       "family","seed","arm","replicate","initialCases","initialCheck","elapsedSeconds","beforeReview","reviewVerdict")}
        row["grades"] = grades
        if regrade and not raw["family"].startswith("setup-"):
            row["grades"], row["recheckFixtureHash"], row["replayCheck"] = recheck(path.parent / "project", raw["family"], raw["seed"])
            if "checkerPreserved" in raw["grades"]:
                row["grades"]["checkerPreserved"] = raw["grades"]["checkerPreserved"]
            grades = row["grades"]
        if grades != raw["grades"]:
            row["originalGrades"] = raw["grades"]
        if row["reviewVerdict"] not in (None, "PASS", "REPAIR"):
            row["reviewVerdict"] = "unavailable"
        row["artifactAccepted"] = all(grades.values())
        row["stages"] = [stage_metrics(s,s.get("host",raw["host"])) for s in raw["stages"]]
        # Early trials predated structured verdicts. Keep their raw handoff decision out of the new comparison.
        row["handoffAccepted"] = (row["artifactAccepted"] and all(s["ok"] for s in row["stages"])
                                  and (raw.get("reviewVerdict") == "PASS" or raw["arm"] == "native"))
        if raw["arm"] in ("repair-control", "repair-feedback", "repair-loop"):
            row["handoffAccepted"] = None  # This isolated worker comparison ends before independent review.
        row["receiptHash"] = hashlib.sha256(path.read_bytes()).hexdigest()
        yield row


def export_reviews(folder):
    for path in sorted(folder.glob("judge-*.json")):
        raw = json.loads(path.read_text())
        if raw.get("protocol") == "transactional" and len(raw["rows"]) != 2:
            raise ValueError("Incomplete fixed review: " + path.name)
        for entry in raw["rows"]:
            metrics = stage_metrics(entry["stage"], raw["host"])
            reason = entry["stage"].get("answer", "")
            cutoff = re.search(r"\bid\s*(?:<=|≤|>|&lt;=)\s*5\b|(?:first|original) (?:five|5) (?:rows|ids)", reason, re.I)
            unseen = str(900 + raw["seed"] % 97)
            row_null = re.search(r"\b" + unseen + r"\b.{0,140}?\bnull\b", reason, re.I | re.S)
            grounded = bool(metrics["decision"] == "REPAIR" and (cutoff or row_null))
            yield {"study": path.stem, "family": raw["family"], "replicate": raw["replicate"], "seed":raw["seed"],
                   "groundedDefect": grounded if entry["expected"] == "REPAIR" else None,
                   "protocol": raw.get("protocol", "retired-control"), "bound": raw.get("bound", False), "expected": entry["expected"], "correct": entry["correct"] if raw.get("protocol") == "transactional" else None,
                   "candidate": entry["candidate"], "brief":entry["brief"], "handoff":entry["handoff"], "stage":metrics}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--regrade", action="store_true", help="replay retained artifacts with current independent graders")
    parser.add_argument("--reviews", action="store_true", help="export fixed-candidate review decisions")
    args = parser.parse_args()
    entries = export_reviews(args.directory) if args.reviews else export(args.directory, args.regrade)
    for entry in entries:
        print(json.dumps(entry, separators=(",", ":"), sort_keys=True))
