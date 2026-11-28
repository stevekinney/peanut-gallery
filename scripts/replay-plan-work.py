"""Export blind plan/work packets or score sealed predictions. Never calls a provider."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

CORPUS = Path(__file__).resolve().parents[1] / "evaluations/corpus"
ARCHIVE = Path("Archive/Research/Plan and Work Evaluation.tar.gz")
ROOT = CORPUS / "archives" / ARCHIVE.parent / "Plan and Work Evaluation"
INPUTS = ROOT / "plan-work-eval"
KEYS = ROOT / "plan-work-eval-keys"
SUITES = {
    "readiness": (12, ("passes", "open_questions")),
    "stickler": (12, ("flag", "quiet")),
    "ui": (24, ("flag", "quiet")),
    "diff": (12, ("defect", "intended", "noise")),
}


def case_ids(suite):
    return [f"case-{index:02}" for index in range(1, SUITES[suite][0] + 1)]


def expected(suite, case):
    key = json.loads((KEYS / suite / (case + ".json")).read_text())
    if key["case"] != case:
        raise ValueError(f"key mismatch for {suite}/{case}")
    if suite == "readiness":
        label = key["expected_exit"]
    elif suite == "diff":
        label = key["truth"]
    else:
        label = {"planted": "flag", "near_miss": "quiet", "clean": "quiet"}[key["kind"]]
    if label not in SUITES[suite][1]:
        raise ValueError(f"invalid answer key for {suite}/{case}")
    return label


def copy_files(source, names, destination):
    for name in names:
        shutil.copyfile(source / name, destination / name)


def fixture_snapshot(case, destination, candidate):
    # Restore only inert loose objects and two hex commit IDs. Never load archived
    # hooks, configuration, attributes drivers, alternates or repository metadata.
    revisions = {"main": None}
    if candidate:
        revisions[case] = None
    with tempfile.TemporaryDirectory(prefix="pg-fixture-") as temporary:
        store = Path(temporary) / "fixture.git"
        env = {"PATH": os.environ["PATH"], "HOME": temporary, "GIT_CONFIG_NOSYSTEM": "1",
               "GIT_CONFIG_GLOBAL": os.devnull, "GIT_ATTR_NOSYSTEM": "1", "LC_ALL": "C"}
        def git(*args):
            return subprocess.check_output(["git", "--git-dir", str(store), *args], env=env, cwd=temporary)

        git("init", "--quiet", "--bare", "--template=")
        with tarfile.open(CORPUS / ARCHIVE, "r:gz") as archive:
            for item in archive:
                if not item.isfile():
                    continue
                prefix = "plan-work-eval/fixture-repo/.git/"
                if not item.name.startswith(prefix):
                    continue
                name = item.name[len(prefix):]
                if re.fullmatch(r"objects/[0-9a-f]{2}/[0-9a-f]{38}", name):
                    output = store / name
                    output.parent.mkdir(exist_ok=True)
                    with output.open("xb") as handle:
                        shutil.copyfileobj(archive.extractfile(item), handle)
                elif name.startswith("refs/heads/") and name[11:] in revisions:
                    revision = archive.extractfile(item).read().decode("ascii").strip()
                    if not re.fullmatch("[0-9a-f]{40}", revision):
                        raise ValueError("invalid fixture revision")
                    revisions[name[11:]] = revision
        if None in revisions.values():
            raise ValueError("source archive lacks the fixture revisions")
        head = revisions[case] if candidate else revisions["main"]
        if candidate:
            patch = git("diff", "--no-ext-diff", "--no-textconv", revisions["main"], head)
            (destination / "candidate.diff").write_bytes(patch)
        for entry in git("ls-tree", "-r", "-z", head).split(b"\0"):
            if not entry:
                continue
            header, name = entry.decode().split("\t", 1)
            mode, kind, oid = header.split()
            path = Path(name)
            if (mode not in ("100644", "100755") or kind != "blob" or path.is_absolute()
                    or any(part in (".git", "..") for part in path.parts)):
                raise ValueError("unsupported fixture tree entry")
            output = destination / "fixture" / path
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_bytes(git("cat-file", "blob", oid))
            if mode == "100755":
                output.chmod(0o700)


def packet(suite, case, destination):
    if case not in case_ids(suite):
        raise ValueError(f"unknown case for {suite}")
    source = INPUTS / "cases" / suite / case
    captures = INPUTS / "captures"
    if suite == "readiness":
        copy_files(source, ("context-packet.md", "draft.md"), destination)
        fixture_snapshot(case, destination, False)
    elif suite == "stickler":
        copy_files(source, ("contract.md", "pr-description.md"), destination)
        if (source / "range.txt").read_text().strip() != "main.." + case:
            raise ValueError("unexpected candidate range")
        fixture_snapshot(case, destination, True)
    elif suite == "diff":
        copy_files(source, ("declared-change.md",), destination)
        copy_files(captures / "diff" / case, ("baseline.png", "after.png", "diff.png"), destination)
    else:
        metadata = json.loads((source / "case.json").read_text())
        screen = metadata["screen"]
        if not re.fullmatch("screen-[a-f]", screen):
            raise ValueError("unknown prototype")
        copy_files(INPUTS, ("house-rules.md",), destination)
        shutil.copyfile(INPUTS / "cases/ui/prototypes" / (screen + "-rows.md"), destination / "rows.md")
        for name, directory in [("reference", captures / "ui" / ("prototype-" + screen)),
                                ("candidate", captures / "ui" / case)]:
            for original, suffix in [("dom.json", ".json"), ("capture.png", ".png")]:
                shutil.copyfile(directory / original, destination / (name + suffix))


def score(suite, observations):
    labels = SUITES[suite][1]
    if not isinstance(observations, list) or not observations:
        raise ValueError("expected a nonempty array of predictions")
    rows = []
    seen = set()
    ids = case_ids(suite)
    for prediction in observations:
        case, result = prediction["id"], prediction["result"]
        if case not in ids or case in seen or result not in labels:
            raise ValueError("unknown case, duplicate prediction or invalid result")
        seen.add(case)
        truth = expected(suite, case)
        rows.append({"id": case, "result": result, "expected": truth, "correct": truth == result})
    return {"suite": suite, "available": len(ids), "scored": len(rows),
            "correct": sum(row["correct"] for row in rows), "rows": rows}


def benchmarks():
    """Recount the archived paired routing trial at both case and billing-call granularity."""
    trial = CORPUS / "Archive/Research/Review Signal Trial"
    groups = json.loads((trial / "jev-rubric-holdout-comparison.json").read_text())
    judgments = json.loads((trial / "jev-rubric-holdout-jev.json").read_text())
    cases = [row for group in groups for row in group["cases"]]
    if len({row["id"] for row in cases}) != len(cases):
        raise ValueError("duplicate holdout case")
    result = {"cases": len(cases), "groups": len(groups), "jev_requests": len(judgments),
              "jev_input_tokens": sum(row["tokens"] for row in judgments),
              "jev_settled": sum(group["jevSettled"] for group in groups)}
    for verdict_field, call_field in [("baseline", "baseline"), ("cascade", "fallback")]:
        calls = [g[call_field] for g in groups if g[call_field] is not None]
        result[verdict_field] = {
            "whole_sonnet_calls": len(calls),
            "misses": sum(row["expected"] != "pass" and row[verdict_field]["verdict"] == "pass" for row in cases),
            "false_alarms": sum(row["expected"] == "pass" and row[verdict_field]["verdict"] != "pass" for row in cases),
            "exact_reasons_on_defects": sum(row["expected"] != "pass" and row[verdict_field]["verdict"] == row["expected"] for row in cases),
            "sonnet_output_tokens": sum(call["usage"]["output"] for call in calls),
            "summed_sonnet_seconds": round(sum(call["elapsedMs"] for call in calls) / 1000, 1),
        }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list")
    commands.add_parser("benchmarks", help="recount the paired historical Jev versus direct review trial")
    export = commands.add_parser("packet", help="create a new private temporary directory for a reviewer")
    export.add_argument("suite", choices=SUITES)
    export.add_argument("case")
    grade = commands.add_parser("score", help="grade saved case-level predictions offline")
    grade.add_argument("suite", choices=SUITES)
    grade.add_argument("observations", type=Path)
    args = parser.parse_args()
    if args.command == "benchmarks":
        print(json.dumps(benchmarks(), indent=2))
    elif args.command == "list":
        for suite, (_, labels) in SUITES.items():
            print(suite, ", ".join(labels), " ".join(case_ids(suite)), sep=" | ")
    elif args.command == "score":
        print(json.dumps(score(args.suite, json.loads(args.observations.read_text())), indent=2))
    else:
        destination = Path(tempfile.mkdtemp(prefix="peanut-gallery-packet-"))
        try:
            packet(args.suite, args.case, destination)
        except BaseException:
            shutil.rmtree(destination)
            raise
        print(destination)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError, tarfile.TarError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
