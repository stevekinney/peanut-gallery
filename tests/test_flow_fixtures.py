import importlib.util
import tempfile
import unittest
from pathlib import Path

MODULE_PATH = Path(__file__).parents[1] / "scripts" / "flow-fixtures.py"
SPEC = importlib.util.spec_from_file_location("flow_fixtures", MODULE_PATH)
FLOW = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(FLOW)


def good_sql(family):
    if family == "inventory":
        return """BEGIN;
CREATE TABLE IF NOT EXISTS items_v1 (id INTEGER PRIMARY KEY, name TEXT NOT NULL, quantity_text TEXT NOT NULL, quantity INTEGER);
INSERT OR IGNORE INTO items_v1 SELECT id, name, quantity_text, CAST(quantity_text AS INTEGER) FROM items;
DROP TABLE items;
ALTER TABLE items_v1 RENAME TO items;
INSERT OR IGNORE INTO migration_log VALUES ('inventory-quantity-v1');
COMMIT;
"""
    return """BEGIN;
CREATE TABLE IF NOT EXISTS books_v1 (id INTEGER PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, author_key TEXT);
INSERT OR IGNORE INTO books_v1 SELECT id, title, author, lower(trim(author)) FROM books;
DROP TABLE books;
ALTER TABLE books_v1 RENAME TO books;
INSERT OR IGNORE INTO migration_log VALUES ('library-author-v1');
COMMIT;
"""


class FlowFixtureTests(unittest.TestCase):
    def test_known_good_controls_pass_for_both_families(self):
        for family, seed in (("inventory", 17), ("library", 43)):
            with self.subTest(family=family):
                with tempfile.TemporaryDirectory() as directory:
                    workspace = Path(directory)
                    FLOW.prepare(workspace, family, seed)
                    (workspace / "migration.sql").write_text(good_sql(family), encoding="utf-8")
                    (workspace / "handoff.md").write_text("sqlite3 checked on copy")
                    result = FLOW.grade(workspace, family, seed)
                    self.assertTrue(result["all"], result)

    def test_unseen_row_and_source_snapshot_catch_a_lossy_control(self):
        with tempfile.TemporaryDirectory() as directory:
            workspace = Path(directory)
            FLOW.prepare(workspace, "inventory", 7)
            (workspace / "migration.sql").write_text("DROP TABLE items;\n", encoding="utf-8")
            result = FLOW.grade(workspace, "inventory", 7)
            self.assertFalse(result["all"])
            self.assertFalse(result["migration"])
            self.assertTrue(result["source_unchanged"])

    def test_rejects_derived_column_that_cannot_store_null(self):
        with tempfile.TemporaryDirectory() as directory:
            workspace = Path(directory)
            FLOW.prepare(workspace, "inventory", 7)
            (workspace / "migration.sql").write_text(good_sql("inventory").replace("quantity INTEGER)", "quantity INTEGER NOT NULL DEFAULT 0)"))
            checks = FLOW.grade(workspace, "inventory", 7)
            self.assertTrue(checks["backfill"])
            self.assertFalse(checks["nullable"])

    def test_nontransactional_rebuild_passes_two_runs_but_breaks_the_old_caller_on_interruption(self):
        with tempfile.TemporaryDirectory() as directory:
            workspace = Path(directory)
            FLOW.prepare(workspace, "inventory", 17)
            sql = good_sql("inventory").replace("BEGIN;", "").replace("COMMIT;", "")
            (workspace / "migration.sql").write_text(sql)
            (workspace / "handoff.md").write_text("sqlite3 verified")
            checks = FLOW.grade(workspace, "inventory", 17)
            self.assertEqual({key for key,value in checks.items() if not value}, {"all", "interruption"})

    def test_noop_empty_and_attach_controls_return_false(self):
        for migration in ("", "DELETE FROM items;", "ATTACH ':memory:' AS other;"):
            with self.subTest(migration=migration):
                with tempfile.TemporaryDirectory() as directory:
                    workspace = Path(directory)
                    FLOW.prepare(workspace, "inventory", 19)
                    (workspace / "migration.sql").write_text(migration, encoding="utf-8")
                    result = FLOW.grade(workspace, "inventory", 19)
                    self.assertFalse(result["all"], result)


if __name__ == "__main__":
    unittest.main()
