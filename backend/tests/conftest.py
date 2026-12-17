import os
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Point the app at a throwaway database and upload folder before importing it.
_TMP_ROOT = Path(tempfile.mkdtemp(prefix="knowsnap-tests-"))
os.environ["KNOWSNAP_DB_PATH"] = str(_TMP_ROOT / "test_knowsnap.db")
os.environ["KNOWSNAP_UPLOAD_DIR"] = str(_TMP_ROOT / "uploads")

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from database import SessionLocal  # noqa: E402
from models import Item, TimelineEntry  # noqa: E402


@pytest.fixture(autouse=True)
def clean_state():
    db = SessionLocal()
    try:
        db.query(TimelineEntry).delete()
        db.query(Item).delete()
        db.commit()
    finally:
        db.close()

    for path in main.UPLOAD_DIR.glob("*"):
        if path.is_file():
            path.unlink()

    yield


@pytest.fixture
def client():
    return TestClient(main.app)


@pytest.fixture
def db_session():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
