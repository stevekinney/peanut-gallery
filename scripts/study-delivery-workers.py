"""Exercise a dependency handoff using two fresh native sessions per host on a public fixture."""
from concurrent.futures import ThreadPoolExecutor
import argparse
import hashlib
import json
from pathlib import Path
import runpy
import subprocess
import tempfile
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
FLOW = runpy.run_path(str(ROOT / "scripts/run-flow-study.py"))
ISSUES = [
    ("stamp.py", "Implement stamp(value) for a string: strip surrounding whitespace; return the result, or the literal 'untitled' for empty/whitespace-only input. Preserve letter case.",
     "from stamp import stamp; assert [stamp(v) for v in (' aB ', '', '  ', '0')] == ['aB','untitled','untitled','0']"),
    ("display.py", "Implement display(value) for a string: call the existing public stamp.stamp function, wrap its result in square brackets, and preserve interior punctuation and case.",
     "import stamp; stamp.stamp=lambda value:'MiX!'; from display import display; assert display(' probe ')=='[MiX!]'"),
]


def check(workspace, command):
    return subprocess.run(["python3", "-B", "-c", command], cwd=workspace, capture_output=True).returncode


def execute(host, root):
    work = root / host
    work.mkdir()
    for path, *_ in ISSUES:
        work.joinpath(path).write_text("def " + path[:-3] + "(value):\n    return value\n")
    args = SimpleNamespace(host=host, output=root, call_budget=.5, max_claude_usd=1, max_codex_calls=2)
    results = []
    for i, (file, contract, oracle) in enumerate(ISSUES):
        previous = {p.name: p.read_bytes() for p in work.glob("*.py")}
        before = check(work, oracle)
        assert before != 0
        brief = (FLOW["BOUNDARY"] + "\nYou are a fresh worker on exactly one issue. "
                 + f"Only edit {file}. {contract} Verify the result and return a short handoff.")
        if i:
            brief += "\nThe coordinator independently verified the prerequisite stamp.py, sha256 " + results[0]["sha256"]
        row = FLOW["invoke"](args, work, "implement", brief, True, "haiku" if host == "claude" else "gpt-6-luna", "low")
        replay = [check(work, item[2]) for item in ISSUES[:i+1]]
        scoped = all(work.joinpath(p).exists() and work.joinpath(p).read_bytes() == old for p, old in previous.items() if p != file)
        extra = [str(p.relative_to(work)) for p in work.rglob('*') if p.is_file() and
                 p.relative_to(work).parts[0] != '__pycache__' and str(p.relative_to(work)) not in previous]
        accepted = row["ok"] and not any(replay) and scoped and not extra
        results.append({**{k:v for k,v in row.items() if k not in ('answer','toolErrors')}, "issue":file,
                        "host":host, "baselineExit":before, "criterionExits":replay, "scopePassed":scoped and not extra,
                        "sha256":hashlib.sha256(work.joinpath(file).read_bytes()).hexdigest(), "accepted":accepted})
        if not accepted:
            break
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New JSON results file")
    output = parser.parse_args().output
    with output.open("x") as receipt, tempfile.TemporaryDirectory() as root, ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda host: execute(host, Path(root)), ["claude", "codex"]))
        json.dump(results, receipt, indent=2)
        receipt.write("\n")
    print([[r["accepted"] for r in host] for host in results])
