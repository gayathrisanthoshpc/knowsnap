# KnowSnap

KnowSnap is a local-first screenshot organizer. It extracts text from screenshots, classifies the text, and stores the results in a searchable dashboard backed by SQLite.

## Problem

Screenshots often capture useful information—tasks, meeting details, notes, or code—but their contents are difficult to search and organize later. The text remains inside an image, separate from the tools used to review or track it.

## Solution

KnowSnap turns an uploaded image into a saved text record. It uses Tesseract OCR to read the image, then applies local keyword and pattern rules to assign one of four categories: task, reminder, note, or code. The dashboard lets users browse and search saved records, review extracted text, update supported fields, and see recent changes in a timeline.

Classification and summaries are implemented locally in Python; KnowSnap does not call an external AI service. Summaries are category-labelled excerpts of the extracted text. The listed action items are suggestions stored with each record and do not create calendar events, send notifications, or perform external actions.

## Architecture

```text
Browser (React / Vite)
        │ HTTP requests (Axios)
        ▼
FastAPI application ───────► Tesseract OCR
        │                       ▲
        │ upload image          │ preprocessed image
        ▼                       │
Pillow validation / preprocessing
        │
        ▼
Rule-based classifier
        │
        ▼
SQLAlchemy ────────────────► SQLite
        │                       │
        └── image files          └── items and activity history
            backend/uploads/
```

The browser frontend runs on Vite, normally at `http://localhost:5173`, and sends requests to the hard-coded API base URL `http://localhost:8000`. On upload, FastAPI validates the incoming image, stores it in the upload directory, and runs OCR after grayscale, contrast, and median-filter preprocessing. The classifier creates the item fields, and SQLAlchemy persists the item and its upload event in SQLite. The API returns JSON for the frontend to display. Edits, completion changes, and deletions update the same database; deleting an item also removes its image and timeline entries.

FastAPI CORS permits `http://localhost:5173` and `http://127.0.0.1:5173`. The frontend API URL is currently fixed in source.

## Features

- Upload screenshots using the file picker or drag and drop.
- Extract and display OCR text, with keyword highlighting.
- Classify extracted text as `TASK`, `REMINDER`, `NOTE`, or `CODE`. Classification uses keyword counts and code patterns; an explicit reminder-style first line has priority, and text with no matching keywords defaults to `NOTE`.
- Generate a title, a category-prefixed excerpt summary, and suggested action strings.
- Detect some date forms and save a due date when one is recognized. Supported patterns include selected numeric and month-name dates, `tomorrow`, `next week`, “in N days/weeks”, and limited today/tomorrow time expressions. This is not general natural-language date parsing.
- Filter by category and search loaded results by title, summary, or extracted text.
- Copy the displayed results' titles and extracted text to the clipboard.
- Edit extracted text and category, set or clear a due date, and mark task items complete or incomplete.
- Delete an individual item or delete all currently loaded items after browser confirmation.
- Review a timeline of uploads, edits, category changes, completion changes, and due-date changes.

Editing extracted text does not rerun OCR or regenerate the title, summary, suggested actions, or detected due date. Reminder items do not have a notification scheduler. The UI's “Watch Tour” button has no tour behavior implemented.

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | React 18, Vite 4, Axios, Lucide React, Tailwind CSS 3, PostCSS, Autoprefixer |
| Backend | Python, FastAPI, Uvicorn, SQLAlchemy, python-multipart |
| OCR and images | Tesseract OCR, pytesseract, Pillow |
| Persistence | SQLite |
| Backend tests | pytest, FastAPI TestClient, HTTPX |

## Project structure

```text
KnowSnap/
├── README.md
├── knowsnap.db                 # Existing root-level database; not the default backend DB path
├── backups/                    # Existing local backup directory
├── backend/
│   ├── classifier.py           # Category, title, summary, action, and date rules
│   ├── database.py             # SQLite engine, sessions, and schema migrations
│   ├── main.py                 # FastAPI application and API routes
│   ├── models.py               # Item and TimelineEntry SQLAlchemy models
│   ├── ocr.py                  # Tesseract configuration and image preprocessing
│   ├── requirements.txt        # Python runtime and test dependencies
│   ├── test_api.py             # Standalone requests-based GET /items smoke check
│   ├── tests/
│   │   ├── conftest.py         # Isolated pytest database and upload fixtures
│   │   ├── test_api.py         # API, validation, classification, and item tests
│   │   └── test_migration.py   # SQLite migration tests
│   └── uploads/                # Runtime image directory, created at startup
└── frontend/
    ├── index.html
    ├── out.html                # Existing HTML artifact
    ├── package.json            # npm scripts and dependencies
    ├── package-lock.json
    ├── vite.config.js
    ├── tailwind.config.js
    ├── postcss.config.cjs
    ├── postcss.config.js
    ├── public/
    │   ├── favicon.svg
    │   └── manifest.json
    └── src/
        ├── App.jsx             # Main dashboard and frontend API interactions
        ├── index.css
        ├── main.jsx
        └── components/
            ├── Dashboard.jsx
            ├── ErrorBoundary.jsx
            ├── ResultCard.jsx
            ├── Sidebar.jsx
            ├── Timeline.jsx
            ├── UploadZone.jsx
            └── WelcomeScreen.jsx
```

The backend directory also contains existing database and backup artifacts. `backend/uploads/` is created when the backend starts and may not exist in a fresh checkout. Hidden workspace support directories are local tooling data and are not part of the application runtime. By default, the application uses `backend/knowsnap.db`; it does not use the root-level `knowsnap.db`.

## Windows setup

### Prerequisites

Install Python 3.10 or newer, Node.js with npm, and Tesseract OCR for Windows. Use a trusted Windows Tesseract distribution and note the path to `tesseract.exe`; a common installation path is `C:\Program Files\Tesseract-OCR\tesseract.exe`.

Check that the commands are available in PowerShell:

```powershell
python --version
node --version
npm --version
tesseract --version
```

### Install backend dependencies

From the repository root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

If PowerShell prevents virtual environment activation, use an activation policy permitted for your account or run the virtual environment's Python executable directly.

### Configure Tesseract

The OCR module checks common Windows install paths. If Tesseract is installed elsewhere and is not on `PATH`, set its executable path in the same PowerShell session used to start the backend:

```powershell
$env:TESSERACT_CMD = 'C:\Program Files\Tesseract-OCR\tesseract.exe'
```

The backend also supports `KNOWSNAP_DB_PATH` and `KNOWSNAP_UPLOAD_DIR` as optional path overrides. Otherwise it uses `backend/knowsnap.db` and `backend/uploads/`.

### Install and start the frontend

Open another PowerShell window at the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Use the local URL printed by Vite (normally `http://localhost:5173`).

### Start the backend

In the first PowerShell window, with the virtual environment active and the current directory set to `backend`:

```powershell
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

FastAPI's interactive API documentation is available at `http://127.0.0.1:8000/docs`. The API root is `http://127.0.0.1:8000/`.

## API reference

The API listens on port 8000. Item responses include `id`, `filename`, `extracted_text`, `type`, `title`, `summary`, `actions` (array), `completed`, `due_date`, `created_at`, and `updated_at`.

| Method and path | Purpose |
| --- | --- |
| `GET /` | Returns `{"message":"KnowSnap API"}`. |
| `POST /upload` | Accepts multipart field `file`; validates the image, runs OCR and classification, saves the item, and returns it. |
| `GET /items` | Returns items newest first. Optional `?type=TASK`, `REMINDER`, `NOTE`, or `CODE` filters by category. |
| `PUT /items/{item_id}` | Updates supplied fields: `extracted_text` (string), `type` (valid category), `completed` (boolean), and `due_date` (ISO date/time string or `null`). Changed values are recorded in the timeline. |
| `DELETE /items/{item_id}` | Deletes the item, its timeline history, and its stored image. |
| `GET /timeline` | Returns recent activity with `item_title` and `item_type`. Optional `limit` defaults to 50 and must be between 1 and 500. |

Invalid uploads, filters, or update values return HTTP 400; missing items return HTTP 404; unavailable OCR returns HTTP 503. Unexpected upload or update failures may return HTTP 500. FastAPI exposes generated documentation at `/docs` and the OpenAPI schema at `/openapi.json`.

## Upload validation

The backend accepts `.png`, `.jpg`, `.jpeg`, and `.webp` filename extensions, case-insensitively, and verifies the decoded image format with Pillow. The MIME type supplied by the browser is not the validation authority. Files must be non-empty and no larger than 10 MiB; a file larger than 10 MiB is rejected. Invalid image content and files from which OCR extracts no text are also rejected. The browser chooser advertises `image/*`, which is broader than the backend's accepted formats.

## Data persistence and migrations

SQLite stores items and their timeline entries in `backend/knowsnap.db` by default. Original uploaded images are stored in `backend/uploads/`. Set `KNOWSNAP_DB_PATH` or `KNOWSNAP_UPLOAD_DIR` before launching the backend to use alternate paths.

At startup, `init_db()` creates missing tables and applies repeatable schema checks. For older databases, it adds missing `completed`, `due_date`, and `updated_at` columns, fills missing `updated_at` values from `created_at`, repairs the timeline foreign key to use `ON DELETE CASCADE`, and ensures the item lookup index exists. Before a detected schema change to an existing on-disk database, the migration code copies the database to a timestamped `.bak-...` file beside it. Migrations are implemented in application code; there is no separate migration command or version table.

## Tests and frontend checks

Backend tests use pytest, FastAPI's `TestClient`, and HTTPX. Test fixtures direct database and uploaded-file writes to temporary locations.

From the repository root, after installing backend requirements:

```powershell
cd backend
python -m pytest
```

The suite covers routes, upload validation, mocked OCR handling, classification and date parsing, updates, deletion, and migrations. One test exercises the real OCR module and can report an OCR/Tesseract error if the engine is unavailable.

From `frontend/`, the defined checks are:

```powershell
npm run lint
npm run build
```

These run ESLint and the Vite production build. `package.json` does not define a frontend test script or unit-test suite.

## Troubleshooting

- **Tesseract not found or upload returns 503:** Install Tesseract, add its folder to `PATH` or set `TESSERACT_CMD` to the full executable path, and restart the backend.
- **No text extracted:** The screenshot may be blurry, low contrast, or contain text that is too small. Try a sharper image with clearly legible text.
- **Unsupported or invalid image:** Use a real PNG, JPEG, or WebP image with the matching supported filename extension. Renaming a different format does not convert it.
- **File size or empty upload error:** Select a non-empty image no larger than 10 MiB.
- **Frontend cannot connect:** Check that the backend is running at `http://localhost:8000` and the frontend at `http://localhost:5173` or `http://127.0.0.1:5173`. These frontend origins are allowed by the backend CORS configuration.
- **Python import or dependency error:** Activate the intended virtual environment, install `backend/requirements.txt`, and start Uvicorn from the `backend` directory.
- **Unexpectedly empty database:** The default database is `backend/knowsnap.db`. The root-level `knowsnap.db` and other database artifacts are separate files. Check whether `KNOWSNAP_DB_PATH` is set.
- **Port already in use:** Stop the process occupying port 8000 or 5173. The current frontend API URL and backend CORS configuration use the default ports.

## Screenshots

No application screenshots are currently committed in the repository.

## Future improvements

Possible future work includes making the API base URL configurable, improving date parsing, regenerating derived fields after text edits, and integrating actual reminder notifications. These are not implemented in the current code.

## Contributing

Keep changes focused and describe the user-visible behavior or bug they address. Add or update backend tests when changing backend behavior. Before submitting changes, run the backend pytest suite and the frontend lint and build commands described above. Do not commit local databases, uploaded images, virtual environments, `node_modules`, secrets, or generated backups; common runtime artifacts are excluded by `.gitignore`.
