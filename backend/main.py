import io
import json
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import Body, Depends, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError
from sqlalchemy.orm import Session

# Make sibling imports work no matter which folder the process starts in.
BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from classifier import classify_text  # noqa: E402
from database import get_db, init_db  # noqa: E402
from models import Item, TimelineEntry  # noqa: E402
from ocr import extract_text_from_image  # noqa: E402

# Create missing tables and apply repeatable migrations at startup.
init_db()

app = FastAPI(title="KnowSnap", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = Path(
    os.getenv("KNOWSNAP_UPLOAD_DIR", str(BACKEND_DIR / "uploads"))
).expanduser().resolve()
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}
ALLOWED_TYPES = {"TASK", "REMINDER", "NOTE", "CODE"}
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
CHUNK_SIZE = 1024 * 1024


def _extension_of(filename: Optional[str]) -> str:
    name = Path(filename or "").name
    if "." not in name:
        return ""
    return name.rsplit(".", 1)[-1].lower()


def _read_upload(file: UploadFile) -> bytes:
    """Read the upload in chunks and enforce the size limit."""
    chunks = []
    total = 0
    while True:
        chunk = file.file.read(CHUNK_SIZE)
        if not chunk:
            break
        total += len(chunk)
        if total > MAX_FILE_SIZE:
            raise HTTPException(status_code=400, detail="File size must be less than 10MB")
        chunks.append(chunk)
    return b"".join(chunks)


def validate_file(file: UploadFile, content: bytes) -> str:
    """Validate extension, size and real image content. Return the extension."""
    extension = _extension_of(file.filename)
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Only image files (png, jpg, jpeg, webp) are allowed",
        )
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File size must be less than 10MB")

    try:
        with Image.open(io.BytesIO(content)) as image:
            image_format = (image.format or "").lower()
            image.verify()
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(status_code=400, detail="File is not a valid image")

    if image_format not in {"png", "jpeg", "webp"}:
        raise HTTPException(
            status_code=400,
            detail="Only image files (png, jpg, jpeg, webp) are allowed",
        )
    return extension


def create_timeline_entry(
    db: Session,
    item_id: int,
    action: str,
    old_value: str = None,
    new_value: str = None,
):
    """Add a timeline entry to the session. The caller commits."""
    entry = TimelineEntry(
        item_id=item_id,
        action=action,
        old_value=old_value,
        new_value=new_value,
    )
    db.add(entry)
    return entry


@app.post("/upload")
async def upload_screenshot(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Upload a screenshot, extract text, classify, and save to database."""
    file_path = None
    try:
        content = _read_upload(file)
        extension = validate_file(file, content)

        unique_filename = f"{uuid.uuid4()}.{extension}"
        file_path = UPLOAD_DIR / unique_filename
        file_path.write_bytes(content)

        try:
            extracted_text = extract_text_from_image(file_path)
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail=str(exc))

        if not extracted_text:
            raise HTTPException(status_code=400, detail="No text could be extracted from this image")

        classification = classify_text(extracted_text)

        due_date = None
        if classification.get("due_date"):
            try:
                due_date = datetime.fromisoformat(classification["due_date"])
            except ValueError:
                due_date = None

        item = Item(
            filename=unique_filename,
            extracted_text=extracted_text,
            type=classification["type"],
            title=classification["title"],
            summary=classification["summary"],
            actions=json.dumps(classification["actions"]),
            due_date=due_date,
        )
        db.add(item)
        db.flush()

        create_timeline_entry(
            db, item.id, "UPLOAD", None, f"Uploaded {item.type}: {item.title}"
        )
        db.commit()
        db.refresh(item)
        return item.to_dict()

    except HTTPException:
        db.rollback()
        if file_path is not None and file_path.exists():
            file_path.unlink(missing_ok=True)
        raise
    except Exception:
        db.rollback()
        if file_path is not None and file_path.exists():
            file_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Failed to process upload")


@app.get("/items")
def get_items(
    type_filter: Optional[str] = Query(
        None,
        alias="type",
        description="Optional type filter: TASK, REMINDER, NOTE, CODE",
    ),
    db: Session = Depends(get_db),
):
    """Get all items, optionally filtered by type."""
    query = db.query(Item)
    if type_filter:
        normalized = type_filter.upper()
        if normalized not in ALLOWED_TYPES:
            raise HTTPException(status_code=400, detail="Invalid type filter")
        query = query.filter(Item.type == normalized)

    items = query.order_by(Item.created_at.desc(), Item.id.desc()).all()
    return [item.to_dict() for item in items]


@app.delete("/items/{item_id}")
def delete_item(item_id: int, db: Session = Depends(get_db)):
    """Delete an item by ID, its file, and its timeline entries."""
    item = db.query(Item).filter(Item.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    filename = item.filename
    db.delete(item)
    db.commit()

    if filename:
        file_path = UPLOAD_DIR / Path(filename).name
        if file_path.exists():
            file_path.unlink(missing_ok=True)

    return {"message": "Item deleted successfully"}


def _parse_due_date(value):
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise HTTPException(status_code=400, detail="due_date must be an ISO date string or null")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid due_date format")
    if parsed.tzinfo is not None:
        parsed = parsed.replace(tzinfo=None)
    return parsed


@app.put("/items/{item_id}")
def update_item(item_id: int, update_data: dict = Body(...), db: Session = Depends(get_db)):
    """Update an item by ID and record timeline entries."""
    item = db.query(Item).filter(Item.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    changes = []

    if "extracted_text" in update_data:
        new_text = update_data["extracted_text"]
        if not isinstance(new_text, str):
            raise HTTPException(status_code=400, detail="extracted_text must be a string")
        if new_text != item.extracted_text:
            changes.append(("EDIT", item.extracted_text, new_text))
            item.extracted_text = new_text

    if "type" in update_data:
        new_type = update_data["type"]
        if not isinstance(new_type, str) or new_type.upper() not in ALLOWED_TYPES:
            raise HTTPException(status_code=400, detail="Invalid item type")
        new_type = new_type.upper()
        if new_type != item.type:
            changes.append(("CATEGORY_CHANGE", item.type, new_type))
            item.type = new_type

    if "completed" in update_data:
        new_completed = update_data["completed"]
        if not isinstance(new_completed, bool):
            raise HTTPException(status_code=400, detail="completed must be a boolean")
        if new_completed != bool(item.completed):
            changes.append(
                (
                    "COMPLETED" if new_completed else "UNCOMPLETED",
                    str(bool(item.completed)),
                    str(new_completed),
                )
            )
            item.completed = new_completed

    if "due_date" in update_data:
        old_due_date = item.due_date
        new_due_date = _parse_due_date(update_data["due_date"])
        old_iso = old_due_date.isoformat() if old_due_date else None
        new_iso = new_due_date.isoformat() if new_due_date else None
        if old_iso != new_iso:
            changes.append(("DUE_DATE_SET", old_iso, new_iso))
            item.due_date = new_due_date

    if changes:
        item.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)

    try:
        db.flush()
        for action, old_val, new_val in changes:
            create_timeline_entry(db, item.id, action, old_val, new_val)
        db.commit()
        db.refresh(item)
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to update item")

    return item.to_dict()


@app.get("/timeline")
def get_timeline(
    limit: int = Query(50, ge=1, le=500, description="Number of timeline entries to return"),
    db: Session = Depends(get_db),
):
    """Get recent timeline entries with basic item info."""
    rows = (
        db.query(TimelineEntry, Item)
        .join(Item, Item.id == TimelineEntry.item_id)
        .order_by(TimelineEntry.created_at.desc(), TimelineEntry.id.desc())
        .limit(limit)
        .all()
    )

    result = []
    for entry, item in rows:
        result.append(
            {
                **entry.to_dict(),
                "item_title": item.title,
                "item_type": item.type,
            }
        )
    return result


@app.get("/")
def root():
    return {"message": "KnowSnap API"}


if __name__ == "__main__":
    import uvicorn

    print("Starting KnowSnap API server...")
    uvicorn.run(app, host="127.0.0.1", port=8000)
