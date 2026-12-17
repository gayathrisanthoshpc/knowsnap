import sqlite3

from sqlalchemy import create_engine, inspect

from database import run_migrations

LEGACY_ITEMS_SQL = """
CREATE TABLE items (
    id INTEGER NOT NULL,
    filename VARCHAR,
    extracted_text TEXT,
    type VARCHAR,
    title VARCHAR,
    summary TEXT,
    actions TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
)
"""


def _legacy_db(path):
    conn = sqlite3.connect(path)
    conn.execute(LEGACY_ITEMS_SQL)
    conn.execute(
        "INSERT INTO items (filename, extracted_text, type, title, summary, actions, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (
            "old.png",
            "Old extracted text",
            "TASK",
            "Old task",
            "Old summary",
            '["Mark as complete"]',
            "2026-01-02 03:04:05",
        ),
    )
    conn.commit()
    conn.close()


def test_migration_adds_columns_and_timeline_without_losing_data(tmp_path):
    db_path = tmp_path / "legacy.db"
    _legacy_db(db_path)
    engine = create_engine(f"sqlite:///{db_path.as_posix()}")

    result = run_migrations(engine)

    assert set(result["added_columns"]) == {"completed", "due_date", "updated_at"}
    assert result["backup"] is not None

    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    assert "timeline_entries" in tables
    columns = {col["name"] for col in inspector.get_columns("items")}
    assert {"completed", "due_date", "updated_at"}.issubset(columns)

    with engine.connect() as conn:
        row = conn.exec_driver_sql(
            "SELECT filename, extracted_text, title, completed, updated_at FROM items"
        ).one()
    assert row[0] == "old.png"
    assert row[1] == "Old extracted text"
    assert row[2] == "Old task"
    assert bool(row[3]) is False
    assert row[4] is not None


def test_migration_is_repeatable(tmp_path):
    db_path = tmp_path / "legacy.db"
    _legacy_db(db_path)
    engine = create_engine(f"sqlite:///{db_path.as_posix()}")

    first = run_migrations(engine)
    second = run_migrations(engine)

    assert first["needs_changes"] is True
    assert second["needs_changes"] is False
    assert second["added_columns"] == []
    assert second["backup"] is None

    with engine.connect() as conn:
        count = conn.exec_driver_sql("SELECT COUNT(*) FROM items").scalar()
    assert count == 1


def test_migration_creates_schema_on_new_database(tmp_path):
    db_path = tmp_path / "fresh.db"
    engine = create_engine(f"sqlite:///{db_path.as_posix()}")

    run_migrations(engine)
    run_migrations(engine)

    inspector = inspect(engine)
    assert {"items", "timeline_entries"}.issubset(set(inspector.get_table_names()))
    item_columns = {col["name"] for col in inspector.get_columns("items")}
    assert {"completed", "due_date", "updated_at"}.issubset(item_columns)
def test_migration_repairs_missing_cascade_and_preserves_timeline(tmp_path):
    db_path = tmp_path / "old_cascade.db"
    conn = sqlite3.connect(db_path)

    conn.execute("""
        CREATE TABLE items (
            id INTEGER PRIMARY KEY,
            filename VARCHAR,
            extracted_text TEXT,
            type VARCHAR,
            title VARCHAR,
            summary TEXT,
            actions TEXT,
            completed BOOLEAN NOT NULL DEFAULT 0,
            due_date DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME
        )
    """)

    conn.execute("""
        CREATE TABLE timeline_entries (
            id INTEGER PRIMARY KEY,
            item_id INTEGER NOT NULL,
            action VARCHAR NOT NULL,
            old_value TEXT,
            new_value TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (item_id) REFERENCES items(id)
        )
    """)

    conn.execute(
        "INSERT INTO items (id, filename, title) VALUES (1, 'old.png', 'Old task')"
    )
    conn.execute(
        "INSERT INTO timeline_entries (id, item_id, action) VALUES (1, 1, 'UPLOAD')"
    )
    conn.commit()
    conn.close()

    engine = create_engine(f"sqlite:///{db_path.as_posix()}")

    result = run_migrations(engine)

    assert result["needs_changes"] is True
    assert result["backup"] is not None

    with engine.connect() as conn:
        foreign_keys = conn.exec_driver_sql(
            "PRAGMA foreign_key_list(timeline_entries)"
        ).fetchall()

        timeline_count = conn.exec_driver_sql(
            "SELECT COUNT(*) FROM timeline_entries"
        ).scalar()

    assert any(row[6].upper() == "CASCADE" for row in foreign_keys)
    assert timeline_count == 1