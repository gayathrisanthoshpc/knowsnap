
import os
import shutil
from datetime import datetime
from pathlib import Path

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker


BASE_DIR = Path(__file__).resolve().parent


def get_database_path() -> Path:
    """Return the canonical SQLite path, independent of the launch folder."""
    override = os.getenv("KNOWSNAP_DB_PATH")
    if override:
        return Path(override).expanduser().resolve()
    return BASE_DIR / "knowsnap.db"


DATABASE_PATH = get_database_path()
DATABASE_URL = f"sqlite:///{DATABASE_PATH.as_posix()}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)

Base = declarative_base()


@event.listens_for(engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, connection_record):
    """Enable SQLite foreign-key enforcement for application connections."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _has_cascade_foreign_key(engine_) -> bool:
    """Check whether timeline_entries references items with ON DELETE CASCADE."""
    inspector = inspect(engine_)

    if "timeline_entries" not in inspector.get_table_names():
        return False

    with engine_.connect() as conn:
        foreign_keys = conn.exec_driver_sql(
            "PRAGMA foreign_key_list(timeline_entries)"
        ).fetchall()

    return any(
        row[2] == "items"
        and row[3] == "item_id"
        and row[6].upper() == "CASCADE"
        for row in foreign_keys
    )


def _has_changes(engine_) -> bool:
    """Check whether the existing schema needs a migration."""
    inspector = inspect(engine_)
    tables = set(inspector.get_table_names())

    if "items" not in tables or "timeline_entries" not in tables:
        return True

    item_columns = {
        col["name"] for col in inspector.get_columns("items")
    }

    required = {"completed", "due_date", "updated_at"}

    if not required.issubset(item_columns):
        return True

    return not _has_cascade_foreign_key(engine_)


def _backup_database(database_file: Path) -> Path | None:
    """Copy the SQLite file before a destructive schema change."""
    if not database_file.exists():
        return None

    backup_path = database_file.with_name(
        f"{database_file.name}.bak-{datetime.now().strftime('%Y%m%d-%H%M%S')}"
    )

    shutil.copy2(database_file, backup_path)
    return backup_path


def _repair_timeline_cascade(engine_):
    """
    Rebuild timeline_entries with ON DELETE CASCADE.

    Existing timeline records, indexes and triggers are preserved.
    """
    if _has_cascade_foreign_key(engine_):
        return

    with engine_.connect() as conn:
        # Preserve existing custom indexes and triggers.
        schema_objects = conn.exec_driver_sql(
            """
            SELECT type, sql
            FROM sqlite_master
            WHERE tbl_name = 'timeline_entries'
              AND type IN ('index', 'trigger')
              AND sql IS NOT NULL
            """
        ).fetchall()

        # SQLite requires foreign-key enforcement to be disabled
        # outside a transaction before rebuilding the table.
        conn.exec_driver_sql("PRAGMA foreign_keys=OFF")
        conn.commit()

        try:
            with conn.begin():
                conn.exec_driver_sql(
                    """
                    CREATE TABLE timeline_entries_new (
                        id INTEGER NOT NULL PRIMARY KEY,
                        item_id INTEGER NOT NULL,
                        action VARCHAR NOT NULL,
                        old_value TEXT,
                        new_value TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                        FOREIGN KEY (item_id)
                            REFERENCES items(id)
                            ON DELETE CASCADE
                    )
                    """
                )

                conn.exec_driver_sql(
                    """
                    INSERT INTO timeline_entries_new
                        (id, item_id, action, old_value, new_value, created_at)
                    SELECT
                        id, item_id, action, old_value, new_value, created_at
                    FROM timeline_entries
                    """
                )

                conn.exec_driver_sql("DROP TABLE timeline_entries")

                conn.exec_driver_sql(
                    """
                    ALTER TABLE timeline_entries_new
                    RENAME TO timeline_entries
                    """
                )

                # Restore the original indexes and triggers.
                for _, sql in schema_objects:
                    conn.exec_driver_sql(sql)

                # Ensure the expected item lookup index exists.
                conn.exec_driver_sql(
                    """
                    CREATE INDEX IF NOT EXISTS
                    ix_timeline_entries_item_id
                    ON timeline_entries (item_id)
                    """
                )

        finally:
            conn.exec_driver_sql("PRAGMA foreign_keys=ON")
            conn.commit()

        violations = conn.exec_driver_sql(
            "PRAGMA foreign_key_check"
        ).fetchall()

        if violations:
            raise RuntimeError(
                f"Foreign-key violations after timeline migration: {violations}"
            )


def run_migrations(engine_=None) -> dict:
    """Create missing tables and safely migrate existing SQLite databases."""
    target_engine = engine_ or engine
    db_file = target_engine.url.database

    needs_changes = _has_changes(target_engine)
    backup_path = None

    # Import models so their tables are registered on Base.metadata.
    try:
        from . import models  # noqa: F401
    except ImportError:
        import models  # noqa: F401

    # Back up the database before schema changes.
    if needs_changes and db_file and db_file != ":memory:":
        database_file = Path(db_file)
        if database_file.exists():
            backup_path = _backup_database(database_file)

    # Create any missing tables.
    Base.metadata.create_all(bind=target_engine)

    inspector = inspect(target_engine)
    item_columns = {
        col["name"] for col in inspector.get_columns("items")
    }

    added_columns = []

    with target_engine.begin() as conn:
        if "completed" not in item_columns:
            conn.execute(
                text(
                    "ALTER TABLE items "
                    "ADD COLUMN completed BOOLEAN NOT NULL DEFAULT 0"
                )
            )
            added_columns.append("completed")

        if "due_date" not in item_columns:
            conn.execute(
                text("ALTER TABLE items ADD COLUMN due_date DATETIME")
            )
            added_columns.append("due_date")

        if "updated_at" not in item_columns:
            conn.execute(
                text("ALTER TABLE items ADD COLUMN updated_at DATETIME")
            )
            conn.execute(
                text(
                    "UPDATE items "
                    "SET updated_at = created_at "
                    "WHERE updated_at IS NULL"
                )
            )
            added_columns.append("updated_at")

    # Repair the foreign key if an older database lacks cascade deletion.
    _repair_timeline_cascade(target_engine)

    # Ensure the timeline lookup index exists.
    with target_engine.begin() as conn:
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS "
                "ix_timeline_entries_item_id "
                "ON timeline_entries (item_id)"
            )
        )

    return {
        "database": str(db_file),
        "needs_changes": needs_changes,
        "backup": str(backup_path) if backup_path else None,
        "added_columns": added_columns,
    }


def init_db():
    """Run repeatable migrations and return the migration result."""
    return run_migrations(engine)
