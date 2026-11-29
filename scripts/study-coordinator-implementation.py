"""Compare a strong coordinator plus cheap worker with cheap-only and strong-only delivery.

The fixture is intentionally small and executable. Offline mode never starts a model
and is the default; --live is required for host calls and reserves the supplied budget.
"""

import argparse
import hashlib
import json
import runpy
import shutil
import subprocess
import tempfile
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FLOW = runpy.run_path(str(ROOT / "scripts" / "run-flow-study.py"))
ARMS = ("coordinated", "cheap-plan", "cheap-only", "strong-only")
FAMILIES = ("identifier", "migration")


CONTRACT = """Implement two public functions without changing their signatures:

* `normalize_identifier(value)` trims surrounding whitespace, converts runs of
  non-alphanumeric characters to one hyphen, lowercases ASCII letters, and returns
  `untitled` for empty input.
* `render_summary(title, count)` calls `normalize_identifier(title)` and returns
  `f"{normalized}:{count}"`. It must preserve a signed integer count and must not
  duplicate normalization logic.

The supplied verification command is the delivery gate. Keep the public modules and
their import paths. Do not edit verify.py or CONTRACT.md.
"""


def prepare(workspace: Path, family: str) -> str:
    if family == "migration":
        fixture = runpy.run_path(str(ROOT / "scripts" / "flow-fixtures.py"))
        brief = fixture["prepare"](workspace, "library", 41)
        (workspace / "verify.py").write_text("""import shutil, sqlite3, tempfile
with tempfile.TemporaryDirectory() as d:
    database = d + '/copy.sqlite3'; shutil.copyfile('legacy.sqlite3', database)
    connection = sqlite3.connect(database)
    sql = open('migration.sql').read(); connection.executescript(sql); connection.commit(); connection.executescript(sql)
    rows = connection.execute('SELECT id, title, author, author_key FROM books ORDER BY id').fetchall()
    assert len(rows) == 5 and all(row[3] == row[2].strip().lower() for row in rows)
    assert connection.execute("SELECT name FROM migration_log").fetchall() == [('library-author-v1',)]
""")
        return brief
    workspace.mkdir(parents=True)
    (workspace / "identifier.py").write_text(
        "def normalize_identifier(value):\n    return value\n\n"
        "def render_summary(title, count):\n    return f'{title}:{count}'\n"
    )
    (workspace / "CONTRACT.md").write_text(CONTRACT)
    (workspace / "verify.py").write_text("""from identifier import normalize_identifier, render_summary
assert normalize_identifier('  Hello, world!  ') == 'hello-world'
assert normalize_identifier('A/B  C') == 'a-b-c'
assert normalize_identifier('') == 'untitled'
assert render_summary('  A/B  C ', -3) == 'a-b-c:-3'
""")
    return CONTRACT


def verify(workspace: Path, family: str, trusted: Path) -> dict:
    if family == "migration":
        fixture = runpy.run_path(str(ROOT / "scripts" / "flow-fixtures.py"))
        checks = fixture["grade"](workspace, "library", 41)
        return {"exit": 0 if all(checks.values()) else 1, "passed": all(checks.values()), "checks": checks}
    result = subprocess.run(["python3", "-B", str(trusted / "grade-identifier.py"), str(workspace)], capture_output=True, text=True)
    return {"exit": result.returncode, "passed": result.returncode == 0,
            "stdout": result.stdout[-1000:], "stderr": result.stderr[-1000:]}


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def offline_worker(workspace: Path, family: str) -> None:
    if family == "migration":
        (workspace / "migration.sql").write_text("BEGIN;\nCREATE TABLE IF NOT EXISTS books_v1 (id INTEGER PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, author_key TEXT);\nINSERT OR IGNORE INTO books_v1 SELECT id, title, author, lower(trim(author)) FROM books;\nDROP TABLE books;\nALTER TABLE books_v1 RENAME TO books;\nINSERT OR IGNORE INTO migration_log VALUES ('library-author-v1');\nCOMMIT;\n")
        (workspace / "handoff.md").write_text("Verified with sqlite migration and interruption checks.\n")
        return
    (workspace / "identifier.py").write_text(
        "import re\n\n"
        "def normalize_identifier(value):\n"
        "    normalized = re.sub(r'[^A-Za-z0-9]+', '-', value.strip()).strip('-')\n"
        "    return normalized.lower() or 'untitled'\n\n"
        "def render_summary(title, count):\n"
        "    return f'{normalize_identifier(title)}:{count}'\n"
    )


def run(args: argparse.Namespace) -> dict:
    folder = args.output / f"{args.family}-{args.arm}-r{args.replicate}"
    if folder.exists():
        raise RuntimeError(f"output already exists: {folder}")
    folder.mkdir(parents=True)
    project = folder / "project"
    trusted = folder / "trusted"
    trusted.mkdir()
    (trusted / "grade-identifier.py").write_text("""import importlib.util, sys
root = sys.argv[1]
spec = importlib.util.spec_from_file_location('identifier', root + '/identifier.py')
module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
assert [module.normalize_identifier(v) for v in ('  Hello, world!  ', 'A/B  C', '', '  ')] == ['hello-world', 'a-b-c', 'untitled', 'untitled']
module.normalize_identifier = lambda value: 'SUBSTITUTED'
assert module.render_summary('ignored', -3) == 'SUBSTITUTED:-3'
""")
    brief = prepare(project, args.family)
    receipt = {
        "id": folder.name, "host": args.host, "family": args.family, "arm": args.arm, "mode": "live" if args.live else "offline",
        "revision": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT,
                                              env={"GIT_CONFIG_COUNT": "0"}, text=True).strip(),
        "runnerHash": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "fixtureHash": hashlib.sha256((project / ("verify.py" if args.family == "identifier" else "BRIEF.md")).read_bytes()).hexdigest(),
        "stages": [], "verification": None,
    }

    def stage(name: str, prompt: str, model: str, effort: str, writing: bool) -> None:
        if not args.live:
            receipt["stages"].append({"stage": name, "model": model, "effort": effort,
                                      "mode": "offline", "ok": True, "tools": [],
                                      "answer": "offline deterministic fixture path"})
            return
        invocation = argparse.Namespace(host=args.host, output=args.output, call_budget=args.call_budget,
                                        max_claude_usd=args.max_claude_usd, max_codex_calls=args.max_codex_calls)
        public_gate = "python3 -B verify.py"
        row = FLOW["invoke"](invocation, project, name, FLOW["BOUNDARY"] + "\n\n" + brief +
                              "\n\nThe public executable check is `" + public_gate + "`. Run it after editing and report its exit code.\n" + prompt, writing, model, effort)
        receipt["stages"].append(row)

    if args.arm in ("coordinated", "cheap-plan"):
        coordinator_model = args.strong_model if args.arm == "coordinated" else args.cheap_model
        coordinator_effort = args.strong_effort if args.arm == "coordinated" else args.cheap_effort
        stage("coordinate", "Read the contract and source. Produce a bounded implementation plan naming the exact executable gate and a likely wrong implementation it must reject.", coordinator_model, coordinator_effort, False)
        if receipt["stages"][-1].get("ok"):
            coordinator_note = receipt["stages"][-1].get("answer", "")
            stage("implement", "Implement the contract. The coordinator supplied this plan; treat it as advice and independently inspect the files:\n" + coordinator_note, args.cheap_model, args.cheap_effort, True)
    elif args.arm == "cheap-only":
        stage("implement", "Implement the contract and run verify.py before returning the handoff.", args.cheap_model, args.cheap_effort, True)
    else:
        stage("implement", "Implement the contract and run verify.py before returning the handoff.", args.strong_model, args.strong_effort, True)

    if not args.live:
        offline_worker(project, args.family)
    receipt["verification"] = verify(project, args.family, trusted)
    receipt["artifactHash"] = digest(project / ("identifier.py" if args.family == "identifier" else "migration.sql"))
    receipt["accepted"] = receipt["verification"]["passed"] and all(s["ok"] for s in receipt["stages"])
    receipt["elapsedSeconds"] = round(time.monotonic() - args.started, 2)
    (folder / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
    return receipt


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--arm", choices=ARMS, required=True)
    parser.add_argument("--family", choices=FAMILIES, default="identifier")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--replicate", type=int, default=1)
    parser.add_argument("--host", choices=("claude", "codex"), default="codex")
    parser.add_argument("--cheap-model", default="gpt-6-luna")
    parser.add_argument("--cheap-effort", default="low")
    parser.add_argument("--strong-model", default="gpt-6.2-sol")
    parser.add_argument("--strong-effort", default="high")
    parser.add_argument("--call-budget", type=float, default=.5)
    parser.add_argument("--max-claude-usd", type=float, default=0)
    parser.add_argument("--max-codex-calls", type=int, default=0)
    parser.add_argument("--live", action="store_true", help="start host calls; otherwise use the offline executable path")
    args = parser.parse_args()
    if args.replicate < 1 or args.max_codex_calls < 0 or args.max_claude_usd < 0:
        parser.error("replicate and budget limits must be nonnegative; replicate must be positive")
    args.output = args.output.resolve()
    args.output.mkdir(parents=True, exist_ok=True)
    args.started = time.monotonic()
    try:
        receipt = run(args)
    except Exception as error:
        parser.exit(1, f"study failed: {error}\n")
    print(json.dumps({"id": receipt["id"], "arm": receipt["arm"], "mode": receipt["mode"],
                      "accepted": receipt["accepted"], "verification": receipt["verification"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
