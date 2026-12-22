# KnowSnap

KnowSnap turns screenshots into a searchable local library. It extracts text with Tesseract OCR, classifies each image using Python rules, and lets you review and organize the results in a React dashboard.

## Demo

[Watch the KnowSnap demo on Google Drive](https://drive.google.com/file/d/1IyWCaU97coxVhfdoZsv9dRapWBWywTr5/view?usp=sharing)

The demo opens in Google Drive's video player. A [local preview](docs/demo.webm) is also available as a silent, reduced resolution edit of the recording.

## Screenshots

### Welcome and upload

![KnowSnap welcome screen with screenshot upload area](docs/images/welcome.png)

### Dashboard and OCR result

![Saved reminder with extracted content, deadline and recent activity](docs/images/dashboard-ocr.png)

### Editing an item

![Item editor showing category, due date and extracted text](docs/images/edit-item.png)

### Activity and task status

![Completed task and recent activity history](docs/images/activity.png)

## Problem

Useful information often stays trapped in screenshots. A deadline, a lecture note or a code example can be hard to find again when the original image has no searchable text.

## Solution

KnowSnap reads the text in an uploaded screenshot and saves a structured item that can be searched, categorized and edited. The application runs locally with a FastAPI backend and SQLite storage.

## Key features

- Upload PNG, JPEG and WebP screenshots using the file picker or drag and drop.
- Extract text with Tesseract and classify it as a task, reminder, note or code snippet using keyword and pattern rules.
- Generate a title and short preview from the text. Action items are extracted from recognizable lines in the text when available.
- Search titles, previews and extracted text, and filter the library by category.
- Review and copy extracted text, change the category, edit text and set or clear a due date.
- Mark tasks complete, view deadlines and review recent activity.
- Delete individual items or all loaded items.

## How KnowSnap works

1. The browser sends an image to the FastAPI upload endpoint.
2. The backend checks the file size, extension and decoded image format.
3. Pillow converts the image to grayscale and adjusts contrast. Tesseract reads the text.
4. The classifier applies local rules to determine the category, title, preview, action lines and any recognized due date.
5. SQLAlchemy saves the item and its upload activity in SQLite. The original image stays in the local uploads directory.
6. The dashboard retrieves the saved items and timeline. Edits and deletions are sent to the backend.

## Architecture

```text
React / Vite dashboard
        │ HTTP via Axios
        ▼
FastAPI
   ├── Upload validation ──► Local image files
   ├── Pillow ──► Tesseract OCR ──► Rule-based classifier
   └── SQLAlchemy ──► SQLite
                       ├── Items
                       └── Timeline entries
```

### OCR pipeline

1. Uploaded bytes are validated: extension, decoded image format and size, with a 10 MiB limit.
2. Pillow opens the image and converts it to grayscale. Contrast is increased slightly (factor 1.35).
3. `pytesseract` sends the prepared image to the local Tesseract executable and returns plain text.
4. The backend strips surrounding whitespace. If Tesseract is missing, the API returns a clear 503 error. If no text is found, the upload is rejected and the temporary file is removed.

The image is not sent to any external service. Tesseract is an OCR engine only; it does not classify content.

### Rule-based classification

The classifier is a deterministic set of Python rules in `backend/classifier.py`. It does not use a machine-learning model.

- **Category scoring:** TASK, REMINDER, NOTE and CODE each receive points for keyword matches. Strong code syntax patterns add extra points to CODE.
- **Code detection:** CODE requires real code syntax such as a function definition, class definition with a colon or brace, import statement, HTML tag, variable declaration, SQL statement or a command such as `git add`. Common English words such as "class" or "import" do not score on their own.
- **Dates:** numeric dates use day-first format (DD/MM/YYYY) by default, because that is the common format in India. Month-first (MM/DD/YYYY) is used only when the day-first reading is invalid, such as `12/31/2027`. ISO dates (YYYY-MM-DD), month names and relative phrases such as "tomorrow" are also supported. Past dates are ignored.
- **Derived fields:** the title, one-line summary and up to four action items are built from the extracted text. Action items come only from lines that start with a recognized action verb or a label such as "Action Required:". Wrapped lines are joined until the sentence ends or a new field starts. Nothing is invented.

### Database design

SQLite stores two tables through SQLAlchemy:

- **items** — `id`, `filename`, `extracted_text`, `type`, `title`, `summary`, `actions` (JSON text), `completed`, `due_date`, `created_at` and `updated_at`.
- **timeline_entries** — `id`, `item_id` (foreign key to `items.id` with `ON DELETE CASCADE`), `action`, `old_value`, `new_value` and `created_at`.

The original image stays in `backend/uploads/`. The database stores only its filename. Deleting an item removes its timeline rows and its image file. On startup, `database.py` applies repeatable migrations, rebuilds older timeline tables that lack cascade deletion, and creates a timestamped backup before changing an existing database.

### Engineering decisions

- **Local-first, single user:** SQLite and local files keep setup simple and keep personal screenshots on the user's computer. The tradeoff is that KnowSnap has no accounts, sharing or sync.
- **Rules instead of a machine-learning model:** the classifier has no training data or model file to maintain, runs quickly on a normal CPU, works offline and gives predictable results that are easy to debug. The tradeoff is that unseen wording can be misclassified, so the interface allows the user to change the category and edit extracted text.
- **Tesseract instead of a vision model:** OCR solves the text-extraction step without API keys, network calls or per-image cost. The tradeoff is that OCR quality depends on the screenshot.
- **Minimal image preprocessing:** grayscale and a small contrast lift improve Tesseract results without distorting text.
- **Tests use temporary paths:** pytest fixtures create a temporary database and upload folder, so tests never touch the user's local data.

## Technology stack

| Component | Technology |
| --- | --- |
| Frontend | React, Vite, Axios, Tailwind CSS, Lucide React |
| Backend | Python, FastAPI, Uvicorn, SQLAlchemy |
| OCR | Tesseract, pytesseract, Pillow |
| Database | SQLite |
| Testing | pytest, FastAPI TestClient, HTTPX |

## Project structure

```text
KnowSnap/
├── README.md
├── docs/
│   ├── demo.webm
│   └── images/
│       ├── welcome.png
│       ├── dashboard-ocr.png
│       ├── edit-item.png
│       └── activity.png
├── backend/
│   ├── main.py              # API routes and upload handling
│   ├── models.py            # Item and timeline models
│   ├── database.py          # SQLite sessions and schema migrations
│   ├── ocr.py               # Image preprocessing and Tesseract
│   ├── classifier.py        # Category, title, action and date rules
│   ├── requirements.txt
│   └── tests/               # API and migration tests
└── frontend/
    ├── package.json
    ├── package-lock.json
    ├── vite.config.js
    ├── public/
    └── src/
        ├── App.jsx
        ├── main.jsx
        ├── index.css
        ├── lib/format.js
        └── components/      # Dashboard, cards, navigation, tour and activity
```

The backend creates `backend/uploads/` and uses `backend/knowsnap.db` by default. These runtime files are kept locally.

## Windows setup

### Prerequisites

- Python 3.10 or newer
- Node.js with npm
- Tesseract OCR for Windows

### Install the backend

From the repository root in PowerShell

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

If activation is blocked by your PowerShell policy, run `.\.venv\Scripts\python.exe` directly in the commands below.

### Configure Tesseract

Install Tesseract for Windows and check that `tesseract --version` works. The backend checks common Windows installation paths. If necessary, set the executable path in the PowerShell session that runs the backend

```powershell
$env:TESSERACT_CMD = 'C:\Program Files\Tesseract-OCR\tesseract.exe'
```

Use the actual location of `tesseract.exe` on your computer.

### Start the backend

From `backend/` with the virtual environment active

```powershell
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

The API is available at [http://localhost:8000](http://localhost:8000). Interactive API documentation is available at [http://localhost:8000/docs](http://localhost:8000/docs).

### Start the frontend

Open a second PowerShell window at the repository root

```powershell
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The frontend currently calls the API at `http://localhost:8000`.

### Local data

The backend initializes the SQLite schema at startup and applies its in-code migrations. When it detects schema changes to an existing database file, it creates a timestamped backup beside that file.

Optional environment variables `KNOWSNAP_DB_PATH` and `KNOWSNAP_UPLOAD_DIR` override the default database and image paths. Set them before starting the backend.

## API endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | Returns the API identification message |
| POST | `/upload` | Accepts a multipart `file`, runs OCR and classification, and returns the saved item |
| GET | `/items` | Lists items newest first, with an optional `type` filter |
| PUT | `/items/{item_id}` | Updates `extracted_text`, `type`, `completed` or `due_date` |
| DELETE | `/items/{item_id}` | Deletes an item, its timeline entries and its local image |
| GET | `/timeline` | Lists recent activity, with an optional `limit` from 1 to 500 |

Valid categories are `TASK`, `REMINDER`, `NOTE` and `CODE`. Uploads must contain a valid supported image and must not exceed 10 MiB. Images without extractable text are rejected.

## Testing

From `backend/` with the virtual environment active

```powershell
python -m pytest tests
```

The pytest fixtures use temporary database and upload locations. Tests cover API behavior, classification, due-date parsing, action extraction and SQLite migrations. Regression tests cover day-first Indian dates, code versus ordinary-text classification, and wrapped multi-line action items.

From `frontend/`

```powershell
npm run lint
npm run build
```

These commands run ESLint and build the frontend with Vite.

## Current limitations

- KnowSnap uses a single local workspace. It has no authentication, user ownership or multi-user isolation.
- Classification and date detection use rules and may need manual correction. Numeric dates without a clear day or month use day-first format by default.
- Editing extracted text does not regenerate the title, preview, action items or detected due date.
- Reminders are categorized records. The application does not send notifications or create calendar events.
- The frontend API address and allowed development origins are fixed in source.
- Uploaded images are stored on the backend filesystem. The API does not provide an image download endpoint.
- The project is a local tool, not a deployed multi-user service. There is no hosted public demo. The README shows a recorded demo and screenshots.

## Future improvements

Potential improvements include configurable API addresses, optional locale and date-format settings, regeneration of derived fields after edits, and optional notification integrations. Public multi-user use would also require authentication, ownership checks and private storage.

## Contributing

Keep changes focused and describe the behavior they address. Update the relevant pytest coverage for backend changes and run the frontend checks when changing the interface. Keep local databases, uploads, backups and credentials out of commits.
