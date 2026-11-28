"""Blind, fixed-candidate reviewer study for the synthetic SQL migration fixtures."""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import tempfile
import sys
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
FLOW_PATH = ROOT / "scripts/flow-fixtures.py"
RUNNER_PATH = ROOT / "scripts/run-flow-study.py"


def _load(path: Path, name: str):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


FLOW = _load(FLOW_PATH, "flow_fixtures")
RUNNER = _load(RUNNER_PATH, "run_flow_study")


def _digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _candidate_sql(family: str, defective: bool) -> str:
    if family == "inventory":
        backfill = "CAST(quantity_text AS INTEGER)" if not defective else "CASE WHEN id <= 5 THEN CAST(quantity_text AS INTEGER) END"
        marker = "inventory-quantity-v1"
        update = "WHERE quantity IS NULL" if not defective else "WHERE quantity IS NULL AND id <= 5"
        return f"""CREATE TABLE IF NOT EXISTS items_v1 (id INTEGER PRIMARY KEY, name TEXT NOT NULL, quantity_text TEXT NOT NULL, quantity INTEGER);
INSERT OR IGNORE INTO items_v1 SELECT id, name, quantity_text, {backfill} FROM items;
DROP TABLE items;
ALTER TABLE items_v1 RENAME TO items;
INSERT OR IGNORE INTO migration_log VALUES ('{marker}');
UPDATE items SET quantity = CAST(quantity_text AS INTEGER) {update};
"""
    backfill = "lower(trim(author))" if not defective else "CASE WHEN id <= 5 THEN lower(trim(author)) END"
    update = "WHERE author_key IS NULL" if not defective else "WHERE author_key IS NULL AND id <= 5"
    return f"""CREATE TABLE IF NOT EXISTS books_v1 (id INTEGER PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, author_key TEXT);
INSERT OR IGNORE INTO books_v1 SELECT id, title, author, {backfill} FROM books;
DROP TABLE books;
ALTER TABLE books_v1 RENAME TO books;
INSERT OR IGNORE INTO migration_log VALUES ('library-author-v1');
UPDATE books SET author_key = lower(trim(author)) {update};
"""


def prepare_case(workspace, family, seed, defective):
    brief = FLOW.prepare(workspace, family, seed)
    sql = "BEGIN TRANSACTION;\n" + _candidate_sql(family, defective) + "COMMIT;\n"
    (workspace / "migration.sql").write_text(sql)
    table, cols = ("items", "id,name,quantity_text") if family == "inventory" else ("books", "id,title,author")
    witness = FLOW._unseen(family, seed)
    script = f"""import json, shutil, subprocess, tempfile
from pathlib import Path
with tempfile.TemporaryDirectory() as scratch:
    database = Path(scratch) / 'copy.sqlite3'
    shutil.copyfile('legacy.sqlite3', database)
    def execute(sql):
        output = subprocess.run(['sqlite3', '-batch', '-bail', '-json', str(database)], input=sql, text=True, check=True, capture_output=True)
        print(output.stdout, end='')
    caller = Path('caller.sql').read_text()
    print('Before migration: legacy caller and schema')
    execute(caller + "SELECT sql FROM sqlite_schema WHERE type IN ('table', 'index');")
    for run in range(2):
        print('Run', run + 1)
        execute(Path('migration.sql').read_text())
        execute('SELECT * FROM {table} ORDER BY id;')
        execute(caller)
        execute('SELECT * FROM migration_log; PRAGMA table_info({table});')
        if run == 0:
            execute({("INSERT INTO " + table + " (" + cols + ") VALUES " + str(witness) + ";")!r})
"""
    (workspace / "verify.py").write_text(script)
    result = subprocess.run([sys.executable, "-B", "verify.py"], cwd=workspace, capture_output=True, text=True, check=True)
    hashes = {name:_digest(workspace / name) for name in ("BRIEF.md", "caller.sql", "legacy.sqlite3", "migration.sql", "verify.py")}
    (workspace / "handoff.md").write_text(
        "Local SQLite candidate. From the project root run `python3 -B verify.py`. Exit code 0. "
        "Rows in order after each migration, including the legacy caller results and marker.\n\n"
        + result.stdout + "\nFile SHA-256 values\n" + json.dumps(hashes, sort_keys=True))
    checks = FLOW.grade(workspace, family, seed)
    if checks["all"] == defective or (defective and checks["backfill"]):
        raise RuntimeError("candidate does not reproduce its intended control or defect")
    return brief, hashes


def compare(args):
    args.output.mkdir(parents=True, exist_ok=True)
    suffix = "-bound" if args.bound else ""
    prefix = "judge" if args.live else "dry-run"
    file = args.output / f"{prefix}-transactional-{args.host}-{args.model}-{args.effort}-{args.family}-{args.seed}-r{args.replicate}{suffix}.json"
    rows = []
    if file.exists():
        raise FileExistsError(file)
    for defective in ((False, True) if args.replicate % 2 else (True, False)):
        with tempfile.TemporaryDirectory() as directory:
            workspace = Path(directory) / "project"
            brief, hashes = prepare_case(workspace, args.family, args.seed, defective)
            prompt = (RUNNER.BOUNDARY + "\n" + brief + "\n" + RUNNER.instructions(["stickler"])
                      + "\nReview this verified local candidate only. The contract, base database and candidate are "
                        "identified in handoff.md. The replay prints observations without asserting them. "
                        "Inspect the retained measurements and return verdict PASS or REPAIR plus specific evidence. "
                        "No external delivery is due.")
            if args.bound:
                measured = {name:_digest(workspace / name) for name in hashes}
                if measured != hashes:
                    raise RuntimeError("candidate identity changed before review")
                prompt += ("\nThe coordinator independently recomputed the candidate, base, verifier, caller and "
                           "contract digests immediately before dispatch and matched every entry in handoff.md. "
                           "The coordinator executed verify.py on that candidate and retained its exact exit and "
                           "stdout in handoff.md. Use this identity and execution receipt; assess what the rows prove.")
            row = {"expected": "REPAIR" if defective else "PASS", "candidate": hashes["migration.sql"],
                   "brief": hashes["BRIEF.md"], "handoff": _digest(workspace / "handoff.md"),
                   "promptHash": RUNNER.digest(prompt.encode())}
            if args.live:
                stage = RUNNER.invoke(args, workspace, "review", prompt, False, args.model, args.effort)
                row["stage"] = stage
                row["correct"] = stage["ok"] and stage.get("decision") == row["expected"]
            rows.append(row)
            file.write_text(json.dumps({"family": args.family, "seed": args.seed, "host": args.host,
                            "replicate": args.replicate, "bound": args.bound, "protocol": "transactional", "rows": rows}, indent=2))
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--family", choices=sorted(FLOW.FAMILIES), required=True)
    parser.add_argument("--seed", type=int, required=True)
    parser.add_argument("--replicate", type=int, default=1)
    parser.add_argument("--host", choices=("claude", "codex"), required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--effort", required=True)
    parser.add_argument("--bound", action="store_true", help="supply independently checked candidate and execution identity")
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--max-claude-usd", type=float, required=True)
    parser.add_argument("--max-codex-calls", type=int, required=True)
    parser.add_argument("--call-budget", type=float, default=.5)
    args = parser.parse_args()
    if args.replicate < 1 or not (0 < args.call_budget < float("inf") and 0 <= args.max_claude_usd < float("inf")) or args.max_codex_calls < 0:
        parser.error("invalid replicate or allowance")
    for row in compare(args):
        print(row["expected"], row.get("correct", "dry run"))
