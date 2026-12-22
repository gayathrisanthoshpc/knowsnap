import io
from datetime import datetime, timedelta

import pytest
from PIL import Image

import main
from classifier import classify_text, detect_due_date
from models import Item, TimelineEntry


def make_png_bytes(color=(255, 255, 255)):
    image = Image.new("RGB", (120, 60), color=color)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def upload(client, filename="shot.png", content=None, content_type="image/png"):
    return client.post(
        "/upload",
        files={"file": (filename, content if content is not None else make_png_bytes(), content_type)},
    )


def test_root(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"message": "KnowSnap API"}


def test_items_and_timeline_empty(client):
    assert client.get("/items").json() == []
    assert client.get("/timeline").json() == []


def test_upload_extracts_classifies_and_tracks_timeline(client, monkeypatch):
    monkeypatch.setattr(
        main,
        "extract_text_from_image",
        lambda path: "Submit homework assignment tomorrow",
    )

    response = upload(client)
    assert response.status_code == 200
    data = response.json()
    assert data["type"] == "TASK"
    assert data["title"]
    assert data["completed"] is False
    assert data["due_date"] is not None
    assert isinstance(data["actions"], list)
    assert (main.UPLOAD_DIR / data["filename"]).exists()

    items = client.get("/items").json()
    assert len(items) == 1
    assert items[0]["id"] == data["id"]

    timeline = client.get("/timeline").json()
    assert len(timeline) == 1
    assert timeline[0]["action"] == "UPLOAD"
    assert timeline[0]["item_id"] == data["id"]
    assert timeline[0]["item_title"] == data["title"]
    assert timeline[0]["item_type"] == "TASK"


def test_upload_rejects_invalid_extension(client):
    response = upload(client, filename="notes.txt", content=b"hello", content_type="text/plain")
    assert response.status_code == 400
    assert "Only image files" in response.json()["detail"]
    assert client.get("/items").json() == []


def test_upload_rejects_non_image_content(client):
    response = upload(client, filename="fake.png", content=b"not an image")
    assert response.status_code == 400
    assert "valid image" in response.json()["detail"]
    assert list(main.UPLOAD_DIR.glob("*")) == []


def test_upload_rejects_oversized_file(client, monkeypatch):
    monkeypatch.setattr(main, "extract_text_from_image", lambda path: "text")
    big = b"0" * (main.MAX_FILE_SIZE + 10)
    response = upload(client, content=big)
    assert response.status_code == 400
    assert "10MB" in response.json()["detail"]
    assert client.get("/items").json() == []


def test_upload_rejects_empty_file(client):
    response = upload(client, content=b"")
    assert response.status_code == 400
    assert client.get("/items").json() == []


def test_upload_cleans_up_when_no_text_found(client, monkeypatch):
    monkeypatch.setattr(main, "extract_text_from_image", lambda path: "")
    response = upload(client)
    assert response.status_code == 400
    assert "No text" in response.json()["detail"]
    assert list(main.UPLOAD_DIR.glob("*")) == []
    assert client.get("/items").json() == []


def test_upload_cleans_up_when_ocr_unavailable(client, monkeypatch):
    def fail(path):
        raise RuntimeError("Tesseract OCR is not installed.")

    monkeypatch.setattr(main, "extract_text_from_image", fail)
    response = upload(client)
    assert response.status_code == 503
    assert "Tesseract" in response.json()["detail"]
    assert list(main.UPLOAD_DIR.glob("*")) == []


def test_real_ocr_function_returns_text_or_runtime_error(client, monkeypatch):
    """Run the real OCR module. It either reads the image or reports missing Tesseract."""
    monkeypatch.undo()
    png = make_png_bytes()
    path = main.UPLOAD_DIR / "ocr_probe.png"
    path.write_bytes(png)
    try:
        text = main.extract_text_from_image(path)
        assert isinstance(text, str)
    except RuntimeError as exc:
        assert "OCR" in str(exc) or "Tesseract" in str(exc)
    finally:
        path.unlink(missing_ok=True)


def test_filter_items_by_type(client, monkeypatch):
    texts = iter(["Submit homework assignment", "Lecture notes chapter summary"])
    monkeypatch.setattr(main, "extract_text_from_image", lambda path: next(texts))

    first = upload(client).json()
    second = upload(client).json()
    assert first["type"] != second["type"]

    response = client.get("/items", params={"type": "TASK"})
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [first["id"]]

    bad = client.get("/items", params={"type": "UNKNOWN"})
    assert bad.status_code == 400


def test_update_item_records_timeline_entries(client, monkeypatch, db_session):
    monkeypatch.setattr(main, "extract_text_from_image", lambda path: "Submit homework assignment")
    item = upload(client).json()

    update = {
        "extracted_text": "Updated task text",
        "type": "REMINDER",
        "completed": True,
        "due_date": "2027-01-15",
    }
    response = client.put(f"/items/{item['id']}", json=update)
    assert response.status_code == 200
    updated = response.json()
    assert updated["extracted_text"] == "Updated task text"
    assert updated["type"] == "REMINDER"
    assert updated["completed"] is True
    assert updated["due_date"].startswith("2027-01-15")
    assert updated["updated_at"] is not None

    db_session.expire_all()
    stored = db_session.query(Item).filter(Item.id == item["id"]).one()
    assert stored.completed is True

    entries = (
        db_session.query(TimelineEntry)
        .filter(TimelineEntry.item_id == item["id"])
        .order_by(TimelineEntry.id.asc())
        .all()
    )
    actions = [entry.action for entry in entries]
    assert actions == ["UPLOAD", "EDIT", "CATEGORY_CHANGE", "COMPLETED", "DUE_DATE_SET"]

    # Clearing the due date records another DUE_DATE_SET entry.
    clear = client.put(f"/items/{item['id']}", json={"due_date": None})
    assert clear.status_code == 200
    assert clear.json()["due_date"] is None

    # Timeline endpoint returns newest first and respects limit.
    timeline = client.get("/timeline", params={"limit": 3}).json()
    assert len(timeline) == 3
    assert timeline[0]["action"] == "DUE_DATE_SET"
    assert timeline[0]["item_id"] == item["id"]


def test_update_item_validation_and_not_found(client, monkeypatch):
    monkeypatch.setattr(main, "extract_text_from_image", lambda path: "Submit homework assignment")
    item = upload(client).json()

    assert client.put("/items/999999", json={"completed": True}).status_code == 404
    assert client.put(f"/items/{item['id']}", json={"type": "BAD"}).status_code == 400
    assert client.put(f"/items/{item['id']}", json={"completed": "yes"}).status_code == 400
    assert client.put(f"/items/{item['id']}", json={"due_date": "not-a-date"}).status_code == 400
    assert client.put(f"/items/{item['id']}", json={"extracted_text": 123}).status_code == 400

    # No partial update may have been saved.
    unchanged = client.get("/items").json()[0]
    assert unchanged["type"] == item["type"]
    assert unchanged["completed"] is False
    assert unchanged["extracted_text"] == item["extracted_text"]


def test_delete_item_removes_file_and_timeline(client, monkeypatch, db_session):
    monkeypatch.setattr(main, "extract_text_from_image", lambda path: "Lecture notes chapter summary")
    item = upload(client).json()
    file_path = main.UPLOAD_DIR / item["filename"]
    assert file_path.exists()

    response = client.delete(f"/items/{item['id']}")
    assert response.status_code == 200
    assert not file_path.exists()
    assert client.get("/items").json() == []
    assert client.get("/timeline").json() == []
    assert db_session.query(TimelineEntry).count() == 0

    assert client.delete(f"/items/{item['id']}").status_code == 404


def test_timeline_limit_validation(client):
    assert client.get("/timeline", params={"limit": 0}).status_code == 422


@pytest.mark.parametrize(
    "text,expected_type",
    [
        ("Submit homework assignment due 12/31/2027", "TASK"),
        ("Meeting appointment tomorrow at 3 pm", "REMINDER"),
        ("Lecture notes chapter summary", "NOTE"),
        ("def hello():\n    print('hi')", "CODE"),
    ],
)
def test_classifier_types(text, expected_type):
    result = classify_text(text)
    assert result["type"] == expected_type


def test_classifier_detects_relative_due_date():
    result = classify_text("Submit homework tomorrow")
    assert result["type"] == "TASK"
    parsed = datetime.fromisoformat(result["due_date"])
    assert parsed.date() == (datetime.now() + timedelta(days=1)).date()


def test_assignment_submission_reminder_classification():
    text = """
    Assignment Submission Reminder
    Course: Database Management Systems
    Action Required: Submit the completed assignment report.
    Deadline: December 22, 2026
    Priority: High
    Status: Pending
    Reminder: Upload the final PDF to the college portal before the deadline.
    """
    result = classify_text(text)
    assert result["type"] == "REMINDER"


def test_classifier_detects_written_month_date():
    result = classify_text("Assignment submission deadline: January 15, 2027")
    assert result["due_date"] is not None
    parsed = datetime.fromisoformat(result["due_date"])
    assert parsed.date().isoformat() == "2027-01-15"


def test_classifier_cleans_ocr_noise_from_title():
    result = classify_text(
        '"@- | Assignment Submission Reminder\n'
        "Deadline: December 22, 2026\n"
        "Action Required: Submit the completed assignment report."
    )
    assert result["type"] == "REMINDER"
    assert result["title"] == "Assignment Submission Reminder"
    assert not result["title"].startswith('"')
    assert "@" not in result["title"]
    assert result["actions"] == ["Submit the completed assignment report."]


def test_classifier_does_not_invent_actions():
    result = classify_text("Lecture notes on database normalisation. Chapter 4 covers keys.")
    assert result["type"] == "NOTE"
    assert result["actions"] == []
    assert not result["summary"].startswith("Note:")


def test_classifier_summary_is_single_readable_line():
    result = classify_text("Lecture notes:   Chapter 4\n\n     Covers   normal forms")
    assert "\n" not in result["summary"]
    assert "  " not in result["summary"]


def test_classifier_summary_skips_repeated_title_on_multiline_text():
    text = (
        "Assignment Submission Reminder\n\n"
        "Course: Database Management Systems\n\n"
        "Deadline: December 22, 2026"
    )
    result = classify_text(text)
    assert result["title"] == "Assignment Submission Reminder"
    assert result["summary"].startswith("Course:")
    assert "\n" not in result["summary"]
    assert "  " not in result["summary"]


def test_upload_cleans_title_but_keeps_raw_text(client, monkeypatch):
    raw = '"@- | Assignment Submission Reminder\nDeadline: January 15, 2027'
    monkeypatch.setattr(main, "extract_text_from_image", lambda path: raw)

    item = upload(client).json()
    assert item["extracted_text"] == raw
    assert item["title"] == "Assignment Submission Reminder"
    assert item["due_date"].startswith("2027-01-15")


def test_due_date_parses_day_first_indian_dates():
    assert detect_due_date("Submit assignment 05/01/2027") == "2027-01-05T00:00:00"
    assert detect_due_date("Submit assignment 25/01/2027") == "2027-01-25T00:00:00"


def test_due_date_handles_ambiguous_dates_consistently():
    assert detect_due_date("Submit assignment 5/1/2027") == "2027-01-05T00:00:00"
    assert detect_due_date("Submit assignment 05-01-2027") == "2027-01-05T00:00:00"


def test_due_date_falls_back_to_month_first_when_day_is_impossible():
    assert detect_due_date("Submit assignment 12/31/2027") == "2027-12-31T00:00:00"


def test_due_date_keeps_iso_format():
    assert detect_due_date("Submit assignment 2027-01-25") == "2027-01-25T00:00:00"


@pytest.mark.parametrize(
    "text",
    [
        "Your class timetable for Monday",
        "Please import the data before the meeting",
        "The class starts at 10 am",
        "Return the book to the library",
    ],
)
def test_ordinary_text_is_not_classified_as_code(text):
    assert classify_text(text)["type"] != "CODE"


@pytest.mark.parametrize(
    "text",
    [
        "def hello():\n    print('hi')",
        "function greet(name) {\n  return name;\n}",
        "class User(Base):\n    pass",
        "const total = price * quantity;",
        "import React from 'react'",
        "<div class='card'>Hello</div>",
        "SELECT name FROM students WHERE id = 1",
        "public static void main(String[] args) { }",
        "git add .",
    ],
)
def test_genuine_code_snippets_are_classified_as_code(text):
    assert classify_text(text)["type"] == "CODE"


def test_wrapped_action_line_is_joined_from_the_text():
    text = (
        "Assignment Submission Reminder\n"
        "Action Required: Submit the completed\n"
        "assignment report.\n"
        "Deadline: 25/01/2027"
    )
    result = classify_text(text)
    assert result["actions"] == ["Submit the completed assignment report."]
    assert result["due_date"] == "2027-01-25T00:00:00"


def test_multiline_action_stops_before_the_next_field():
    text = (
        "Assignment Submission Reminder\n"
        "Reminder: Upload the final PDF to the college\n"
        "portal before the deadline.\n"
        "Priority: High"
    )
    result = classify_text(text)
    assert result["type"] == "REMINDER"
    assert result["actions"] == [
        "Upload the final PDF to the college portal before the deadline."
    ]


def test_wrapped_action_does_not_swallow_the_next_action():
    text = (
        "Action Required: Submit the completed\n"
        "assignment report.\n"
        "Bring your ID card"
    )
    result = classify_text(text)
    assert result["actions"] == [
        "Submit the completed assignment report.",
        "Bring your ID card",
    ]
