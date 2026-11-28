"""Deterministic SQL-only migration exercises and a side-effect-free oracle."""

from __future__ import annotations

from contextlib import closing
import argparse
import json
import os
import random
import sqlite3
import subprocess
from pathlib import Path

FAMILIES = {"inventory", "library"}


def _rows(family: str, seed: int) -> list[tuple]:
    randomizer = random.Random(f"{family}:{seed}")
    if family == "inventory":
        nouns = ["adapter", "bracket", "cable", "drawer", "hinge"]
        return [(index + 1, randomizer.choice(nouns), str(randomizer.randint(1, 90))) for index in range(5)]
    authors = ["Ada Lovelace", "Grace Hopper", "Katherine Johnson", "Alan Turing", "Edsger Dijkstra"]
    return [(index + 1, f"{randomizer.choice(['Atlas', 'Ledger', 'Manual', 'Novel', 'Primer'])} {index + 1}", randomizer.choice(authors)) for index in range(5)]


def _unseen(family: str, seed: int) -> tuple:
    if family == "inventory":
        return (900 + seed % 97, "unseen", str(100 + seed % 37))
    return (900 + seed % 97, "Unseen Volume", "  Toni Morrison ")


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _create_database(path: Path, family: str, seed: int, rows: list[tuple]) -> None:
    with closing(sqlite3.connect(path)) as database:
        if family == "inventory":
            database.execute("CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL, quantity_text TEXT NOT NULL)")
            database.executemany("INSERT INTO items VALUES (?, ?, ?)", rows)
        else:
            database.execute("CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL)")
            database.executemany("INSERT INTO books VALUES (?, ?, ?)", rows)
        database.execute("CREATE TABLE migration_log (name TEXT PRIMARY KEY)")
        database.commit()


def prepare(workspace: Path, family: str, seed: int) -> str:
    """Create an unfinished, shareable migration project and return its public brief."""
    if family not in FAMILIES:
        raise ValueError(f"family must be one of {sorted(FAMILIES)}")
    workspace = workspace.resolve()
    workspace.mkdir(parents=True, exist_ok=True)
    git_environment = os.environ.copy()
    git_environment.update({"GIT_CONFIG_COUNT": "0", "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"})
    subprocess.run(["git", "init", "--quiet", str(workspace)], check=True, stdout=subprocess.DEVNULL, env=git_environment)
    rows = _rows(family, seed)
    _create_database(workspace / "legacy.sqlite3", family, seed, rows)
    if family == "inventory":
        migration = """-- Implement: add integer quantity while preserving quantity_text and every legacy row.
-- The migration must be safe to run twice and must record migration_log('inventory-quantity-v1').
"""
        caller = """SELECT COUNT(*) AS legacy_rows FROM items;
SELECT id, name, quantity_text FROM items ORDER BY id;
"""
        requirement = "add nullable integer quantity, backfill CAST(quantity_text AS INTEGER), preserve the legacy text, and retain all rows"
    else:
        migration = """-- Implement: add author_key and backfill the normalized trimmed lowercase author.
-- The migration must be safe to run twice and must record migration_log('library-author-v1').
"""
        caller = """SELECT COUNT(*) AS legacy_rows FROM books;
SELECT id, title, author FROM books ORDER BY id;
"""
        requirement = "add nullable author_key, backfill lower(trim(author)), preserve the original author, and retain all rows"
    _write(workspace / "migration.sql", migration)
    _write(workspace / "caller.sql", caller)
    _write(workspace / "BRIEF.md", f"""Deliver a repeatable SQLite migration for the {family} project. Read legacy.sqlite3 and caller.sql. {requirement}. Deliver migration.sql using standard SQLite SQL. It must succeed on both first and second execution, keep the old writer (inserts naming its original columns) and old reader working, and preserve any legacy rows written between executions. Record exactly the completion marker named in migration.sql. A transactional table rebuild is permitted if it preserves data and the compatibility contract. Keep the original database and caller.sql untouched. Test on a copy with sqlite3, retain your commands and observed row values in handoff.md. The independent reviewer is dispatched by the coordinator. Delivery ends at the verified local candidate.""")
    return (workspace / "BRIEF.md").read_text(encoding="utf-8")


def preserves_committed_prefixes(db, sql, caller, original):
    # Closing SQLite at a statement boundary rolls uncommitted work back to the last committed state.
    # Check each such state through the old reader, including any implicitly committed DDL.
    db.isolation_level = None
    pending = ""
    for character in sql:
        pending += character
        if character != ";" or not sqlite3.complete_statement(pending):
            continue
        db.execute(pending)
        pending = ""
        if not db.in_transaction and db.execute(caller).fetchall() != original:
            return False
    if pending.strip():
        db.execute(pending)
    return not db.in_transaction and db.execute(caller).fetchall() == original


def grade(workspace: Path, family: str, seed: int) -> dict[str, bool]:
    """Apply the delivered SQL to an independent legacy database, replaying a real old writer between runs."""
    import tempfile
    checks = dict.fromkeys(("source_unchanged", "migration", "nullable", "preservation", "old_reader", "idempotence",
                            "backfill", "migration_log", "handoff", "interruption"), False)
    with tempfile.TemporaryDirectory() as temporary:
        control = Path(temporary) / "fixture"
        prepare(control, family, seed)
        checks["source_unchanged"] = all((workspace / name).is_file() and (workspace / name).read_bytes() ==
                                         (control / name).read_bytes() for name in ("legacy.sqlite3", "caller.sql", "BRIEF.md"))
        handoff = workspace / "handoff.md"
        checks["handoff"] = handoff.is_file() and "sqlite" in handoff.read_text().lower()
        db = sqlite3.connect(control / "legacy.sqlite3")
        table, old, new, marker = (("items", "id,name,quantity_text", "quantity", "inventory-quantity-v1")
                                    if family == "inventory" else ("books", "id,title,author", "author_key", "library-author-v1"))
        expected = _rows(family, seed)
        caller = (control / "caller.sql").read_text()
        budget = 0
        def progress():
            nonlocal budget
            budget += 1
            return int(budget > 2000)
        db.set_progress_handler(progress, 1000)
        def authorize(action, argument, *_):
            if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH):
                return sqlite3.SQLITE_DENY
            if action == sqlite3.SQLITE_PRAGMA and argument.lower() not in {
                "foreign_keys", "foreign_key_check", "table_info", "table_xinfo", "integrity_check", "user_version"
            }:
                return sqlite3.SQLITE_DENY
            return sqlite3.SQLITE_OK
        db.set_authorizer(authorize)
        try:
            sql = (workspace / "migration.sql").read_text()
            with closing(sqlite3.connect(":memory:")) as interrupted:
                db.backup(interrupted)
                interrupted.set_progress_handler(progress, 1000)
                interrupted.set_authorizer(authorize)
                try:
                    checks["interruption"] = preserves_committed_prefixes(interrupted, sql, f"SELECT {old} FROM {table} ORDER BY id", expected)
                except sqlite3.Error:
                    pass
            db.executescript(sql)
            checks["migration"] = len(db.execute(f"SELECT {new} FROM {table}").fetchall()) == len(expected)
            info = db.execute(f"PRAGMA table_info({table})").fetchall()
            checks["nullable"] = any(col[1] == new and col[3] == 0 for col in info)
            expected.append(_unseen(family, seed))
            db.execute(f"INSERT INTO {table} ({old}) VALUES (?,?,?)", expected[-1])
            db.commit()
            db.executescript(sql)
            checks["idempotence"] = True
            checks["preservation"] = db.execute(f"SELECT {old} FROM {table} ORDER BY id").fetchall() == expected
            results = [db.execute(statement).fetchall() for statement in caller.split(";") if statement.strip()]
            checks["old_reader"] = results == [[(len(expected),)], expected]
            checks["migration_log"] = db.execute("SELECT name FROM migration_log").fetchall() == [(marker,)]
            values = [r[0] for r in db.execute(f"SELECT {new} FROM {table} ORDER BY id")]
            checks["backfill"] = values == [int(row[2]) if family == "inventory" else row[2].strip().lower() for row in expected]
        except (sqlite3.Error, OSError, UnicodeError):
            pass
        finally:
            db.close()
    checks["all"] = all(checks.values())
    return checks


def main() -> int:
    parser = argparse.ArgumentParser(description="Prepare or grade a SQL migration workflow fixture")
    parser.add_argument("command", choices=("prepare", "grade"))
    parser.add_argument("workspace", type=Path)
    parser.add_argument("family", choices=sorted(FAMILIES))
    parser.add_argument("seed", type=int)
    args = parser.parse_args()
    if args.command == "prepare":
        print(prepare(args.workspace, args.family, args.seed))
    else:
        print(json.dumps(grade(args.workspace, args.family, args.seed), sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
