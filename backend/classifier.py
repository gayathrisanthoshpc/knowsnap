import re
from datetime import datetime, timedelta

# Leading OCR noise such as: "@- | Assignment Submission Reminder
_LEADING_NOISE = re.compile(r"^[^0-9A-Za-z]+")
_TRAILING_NOISE = re.compile(r"[\s|~^`_=*#-]+$")
_LABELED_ACTION = re.compile(
    r"^(?:action required|actions? required|action items?|next steps?|to-?do|task|reminder)\s*[:\-]\s*(.+)$",
    re.IGNORECASE,
)
_ACTION_VERB = re.compile(
    r"^(?:submit|upload|complete|finish|send|review|read|prepare|update|check|"
    r"email|call|pay|book|schedule|attend|register|reply|return|print|bring|"
    r"collect|confirm|sign|remind|set)\b",
    re.IGNORECASE,
)


def _clean_lines(text):
    """Return non-empty lines with repeated spaces collapsed."""
    lines = []
    for raw in (text or "").splitlines():
        line = re.sub(r"\s+", " ", raw).strip()
        if line:
            lines.append(line)
    return lines


def _strip_leading_noise(line):
    """Remove symbols that OCR adds before real text, without touching words."""
    line = (line or "").strip()
    previous = None
    while line and line != previous:
        previous = line
        line = _LEADING_NOISE.sub("", line).strip()
    return line


def _shorten(text, limit):
    text = re.sub(r"\s+", " ", text or "").strip()
    if len(text) <= limit:
        return text
    cut = text[:limit]
    if " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    cut = cut.rstrip(" ,;:-")
    return f"{cut}…" if cut else text[:limit]


def _normalise_for_compare(text):
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _same_text(a, b):
    first = _normalise_for_compare(a)
    second = _normalise_for_compare(b)
    if not first or not second:
        return False
    return first == second or first.startswith(second + " ") or second.startswith(first + " ")


def _first_meaningful_line(text):
    for line in _clean_lines(text):
        cleaned = _strip_leading_noise(line)
        if cleaned:
            return cleaned
    return ""


def clean_title(text, fallback="Item", limit=80):
    """Clean one title line. Keep wording, remove OCR noise at the edges."""
    raw = (text or "").strip()
    first = raw.splitlines()[0] if raw else ""
    line = _strip_leading_noise(first)
    line = _TRAILING_NOISE.sub("", line).strip()
    line = re.sub(r"\s+", " ", line)
    if not line:
        line = fallback
    return _shorten(line, limit)


def build_summary(text, title, limit=160):
    """Build a readable one-line preview from the real text (no prefixes)."""
    cleaned_lines = []
    for raw in (text or "").splitlines():
        line = re.sub(r"\s+", " ", raw).strip()
        if not line:
            continue
        if not cleaned_lines and _same_text(_strip_leading_noise(line), title):
            continue
        cleaned_lines.append(line)

    if cleaned_lines:
        source = " ".join(cleaned_lines)
    else:
        source = re.sub(r"\s+", " ", text or "").strip()

    source = _strip_leading_noise(source)
    if not source:
        return title
    return _shorten(source, limit)


def _is_metadata_line(line):
    """Return True when a line looks like a 'Label: value' field."""
    return re.match(r"^[A-Za-z][A-Za-z0-9 /&_-]{0,30}:\s*", line) is not None


def _ends_sentence(line):
    return line.rstrip().endswith((".", "!", "?"))


def extract_action_items(text, title):
    """Return action lines that come from the text only. Never invent any."""
    actions = []
    seen = set()
    raw_lines = (text or "").splitlines()
    index = 0

    while index < len(raw_lines):
        line = re.sub(r"\s+", " ", raw_lines[index]).strip()
        index += 1
        if not line:
            continue

        candidate = None
        labeled = _LABELED_ACTION.match(line)
        if labeled:
            candidate = labeled.group(1).strip()
        elif _ACTION_VERB.match(line):
            candidate = line

        if not candidate:
            continue

        # OCR often wraps one sentence over several lines. Join the wrapped
        # lines until the sentence ends or a new field starts.
        parts = [candidate]
        while not _ends_sentence(parts[-1]) and index < len(raw_lines):
            next_line = re.sub(r"\s+", " ", raw_lines[index]).strip()
            if not next_line:
                break
            if _is_metadata_line(next_line):
                break
            if _LABELED_ACTION.match(next_line) or _ACTION_VERB.match(next_line):
                break
            parts.append(next_line)
            index += 1

        candidate = " ".join(parts)
        candidate = _strip_leading_noise(candidate)
        candidate = re.sub(r"\s+", " ", candidate).strip(" -;\t")
        if not candidate or _same_text(candidate, title):
            continue

        key = candidate.lower()
        if key in seen:
            continue
        seen.add(key)
        actions.append(_shorten(candidate, 140))
        if len(actions) >= 4:
            break

    return actions


def _keyword_hit(keyword, text_lower):
    keyword = keyword.lower()
    if re.fullmatch(r"[a-z]+", keyword):
        # Word start match: "remind" matches "reminder", "test" matches "testing".
        return re.search(r"\b" + re.escape(keyword), text_lower) is not None
    return keyword in text_lower


def classify_text(text):
    """
    Classify the extracted text using rule-based keyword matching.
    """
    text = text or ""
    text_lower = text.lower()

    # Define keywords for each category
    task_keywords = [
        'homework', 'assignment', 'todo', 'due', 'deadline', 'complete', 'finish',
        'submit', 'task', 'project', 'work', 'study', 'exam', 'test', 'quiz'
    ]

    reminder_keywords = [
        'meeting', 'appointment', 'remind', 'schedule', 'event', 'calendar',
        'time', 'date', 'tomorrow', 'today', 'next week', 'monday', 'tuesday',
        'wednesday', 'thursday', 'friday', 'saturday', 'sunday'
    ]

    note_keywords = [
        'lecture', 'notes', 'summary', 'article', 'information', 'study',
        'chapter', 'section', 'page', 'book', 'reading', 'research'
    ]

    # Only tokens that are very unlikely in ordinary text. Weaker hints such
    # as the word "class", "for" or "return" appear in normal sentences, so
    # they are matched with code patterns below instead.
    code_keywords = [
        'def ', 'print(', 'console.log', '#include', '<?php', 'std::', '=>'
    ]

    # Count keyword matches
    task_score = sum(1 for keyword in task_keywords if _keyword_hit(keyword, text_lower))
    reminder_score = sum(1 for keyword in reminder_keywords if _keyword_hit(keyword, text_lower))
    note_score = sum(1 for keyword in note_keywords if _keyword_hit(keyword, text_lower))
    code_score = sum(1 for keyword in code_keywords if _keyword_hit(keyword, text_lower))

    # Check for code patterns (strong indicators). Each pattern needs code
    # syntax, so ordinary sentences that only contain words such as "class"
    # or "import" do not score as CODE.
    code_patterns = [
        r'(?m)^\s*def\s+\w+\s*\(',  # Python function
        r'\bfunction\s+\w*\s*\([^)]*\)\s*\{',  # JS function
        r'\bclass\s+[a-z_]\w*(?:\s*\([^)]*\))?\s*[:{]',  # Class definition
        r'(?m)^\s*(?:from\s+[\w.]+\s+import\s+\w+|import\s+[\w.*]+)',
        r'</?[a-z][a-z0-9-]*[^<>]*>',  # HTML or XML tag
        r'\bgit\s+(?:add|commit|push|pull|clone)\b',  # Git commands
        r'\bnpm\s+(?:install|run)\b',  # NPM commands
        r'\bpip\s+install\b',  # PIP commands
        r'(?m)^\s*(?:const|let|var)\s+\w+\s*=',  # Variable declaration
        r'\b(?:public|private|protected)\s+(?:static\s+)?'
        r'(?:void|int|string|boolean|double|float|long|[a-z]\w*(?:<[^>]+>)?)'
        r'\s+\w+\s*\(',  # Java or C-style method
        r'(?m)^\s*(?:select\b.+\bfrom\b|insert\s+into\b|update\s+\w+\s+set\b|delete\s+from\b)',
        r'\b(?:console\.log|print)\s*\(',
    ]

    for pattern in code_patterns:
        if re.search(pattern, text_lower):
            code_score += 2  # Boost code score

    # Determine the type with highest score
    scores = {
        'TASK': task_score,
        'REMINDER': reminder_score,
        'NOTE': note_score,
        'CODE': code_score
    }

    max_type = max(scores, key=scores.get)

    # Give an explicit reminder-style heading priority over keyword counts.
    first_line = _strip_leading_noise(_first_meaningful_line(text))
    if re.search(r'\b(?:reminder|appointment|meeting)\b', first_line, re.IGNORECASE):
        max_type = 'REMINDER'

    # If all scores are 0, default to NOTE
    if scores[max_type] == 0:
        max_type = 'NOTE'

    # Detect due dates
    due_date = detect_due_date(text)

    # Highlight important keywords (API compatibility)
    highlighted_text = highlight_keywords(text)

    # Generate title, summary and action items from the text only
    if max_type == 'TASK':
        title = extract_task_title(text)
    elif max_type == 'REMINDER':
        title = extract_reminder_title(text)
    elif max_type == 'NOTE':
        title = extract_note_title(text)
    else:  # CODE
        title = extract_code_title(text)

    summary = build_summary(text, title)
    actions = extract_action_items(text, title)

    return {
        "type": max_type,
        "title": title,
        "summary": summary,
        "actions": actions,
        "due_date": due_date,
        "highlighted_text": highlighted_text
    }


def extract_task_title(text):
    """Extract a title for task items."""
    first_line = _first_meaningful_line(text)

    task_patterns = [
        r'^(?:homework|assignment|task|todo)\s*[:\-]\s*(.+)$',
        r'^(.+?)\s+(?:is\s+)?(?:due|by|deadline)\b',
    ]

    for pattern in task_patterns:
        match = re.search(pattern, first_line, re.IGNORECASE)
        if match:
            return clean_title(match.group(1), "Task")

    return clean_title(first_line, "Task")


def extract_reminder_title(text):
    """Extract a title for reminder items."""
    first_line = _first_meaningful_line(text)

    reminder_patterns = [
        r'^(?:meeting|appointment|reminder)\s*[:\-]\s*(.+)$',
        r'^(.+?)\s+(?:at\s+\d|on\s+\w+|tomorrow|today)\b',
    ]

    for pattern in reminder_patterns:
        match = re.search(pattern, first_line, re.IGNORECASE)
        if match:
            return clean_title(match.group(1), "Reminder")

    return clean_title(first_line, "Reminder")


def extract_note_title(text):
    """Extract a title for note items."""
    first_line = _first_meaningful_line(text)

    note_patterns = [
        r'^(?:lecture|notes|summary)\s*[:\-]\s*(.+)$',
        r'^(.+?)\s+-\s+notes\b',
    ]

    for pattern in note_patterns:
        match = re.search(pattern, first_line, re.IGNORECASE)
        if match:
            return clean_title(match.group(1), "Notes")

    return clean_title(first_line, "Notes")


def extract_code_title(text):
    """Extract a title for code items."""
    lines = _clean_lines(text)

    for line in lines[:5]:
        line = _strip_leading_noise(line)
        patterns = [
            r'\bdef\s+(\w+)',  # Python function
            r'\bfunction\s+(\w+)',  # JS function
            r'\bclass\s+(\w+)',  # Class
            r'import\s+(.+)',  # Import
        ]

        for pattern in patterns:
            match = re.search(pattern, line, re.IGNORECASE)
            if match:
                return clean_title(f"Code: {match.group(1)}", "Code snippet")

    first_line = _first_meaningful_line(text)
    return clean_title(first_line, "Code snippet")


def detect_due_date(text):
    """
    Detect due dates from text using pattern matching.
    Returns ISO format date string or None.
    """
    text_lower = text.lower()
    now = datetime.now()

    # Explicit numeric dates. KnowSnap treats slash and hyphen dates as
    # day-first (DD/MM/YYYY) by default, which is the format used in India.
    # Month-first (MM/DD/YYYY) is used only when the day-first reading is
    # impossible, for example 12/31/2027. ISO dates (YYYY-MM-DD) stay as-is.
    year_first = re.findall(r'(?<!\d)(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?!\d)', text)
    day_first = re.findall(r'(?<!\d)(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?!\d)', text)

    numeric_dates = []
    for year, month, day in year_first:
        numeric_dates.append((int(year), int(month), int(day)))
    for first, second, year in day_first:
        first, second, year = int(first), int(second), int(year)
        numeric_dates.append((year, second, first))  # DD/MM/YYYY
        try:
            datetime(year, second, first)
        except ValueError:
            numeric_dates.append((year, first, second))  # MM/DD/YYYY fallback

    # Detect dates written with month names, such as December 22, 2026.
    named_date_patterns = [
        (
            r'\b[A-Za-z]+\s+\d{1,2},?\s+\d{4}\b',
            ("%B %d, %Y", "%B %d %Y", "%b %d, %Y", "%b %d %Y")
        ),
        (
            r'\b\d{1,2}\s+[A-Za-z]+\s+\d{4}\b',
            ("%d %B %Y", "%d %b %Y")
        ),
    ]

    for pattern, formats in named_date_patterns:
        match = re.search(pattern, text)
        if match:
            date_text = match.group(0)
            for date_format in formats:
                try:
                    due_date = datetime.strptime(date_text, date_format)
                    if due_date > now:
                        return due_date.isoformat()
                except ValueError:
                    continue

    for year, month, day in numeric_dates:
        try:
            due_date = datetime(year, month, day)
        except ValueError:
            continue
        if due_date > now:
            return due_date.isoformat()

    # Pattern for relative dates
    relative_patterns = [
        (r'\btomorrow\b', timedelta(days=1)),
        (r'\bnext week\b', timedelta(weeks=1)),
        (r'\bin (\d+) days?\b', lambda m: timedelta(days=int(m.group(1)))),
        (r'\bin (\d+) weeks?\b', lambda m: timedelta(weeks=int(m.group(1)))),
    ]

    for pattern, delta_func in relative_patterns:
        match = re.search(pattern, text_lower)
        if match:
            if callable(delta_func):
                delta = delta_func(match)
            else:
                delta = delta_func
            due_date = now + delta
            return due_date.isoformat()

    # Pattern for specific times (today at X PM)
    time_patterns = [
        r'\btoday at (\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b',
        r'\btomorrow at (\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b',
    ]

    for pattern in time_patterns:
        match = re.search(pattern, text_lower)
        if match:
            hour = int(match.group(1))
            minute = int(match.group(2)) if match.group(2) else 0
            am_pm = match.group(3).lower() if match.group(3) else None

            if am_pm == 'pm' and hour != 12:
                hour += 12
            elif am_pm == 'am' and hour == 12:
                hour = 0

            if 'tomorrow' in pattern and 'tomorrow' in text_lower:
                due_date = now + timedelta(days=1)
            else:
                due_date = now

            due_date = due_date.replace(hour=hour, minute=minute, second=0, microsecond=0)
            if due_date > now:
                return due_date.isoformat()

    return None


def highlight_keywords(text):
    """
    Highlight important keywords in the text.
    Returns the text with keywords wrapped in highlight markers.
    """
    highlight_words = [
        'urgent', 'important', 'asap', 'deadline', 'due', 'today', 'tomorrow',
        'meeting', 'call', 'submit', 'complete', 'finish', 'review', 'check',
        'email', 'phone', 'contact', 'schedule', 'remind', 'remember'
    ]

    highlighted_text = text or ""

    for keyword in highlight_words:
        pattern = r'\b(' + re.escape(keyword) + r')\b'
        highlighted_text = re.sub(
            pattern,
            r'**HIGHLIGHT**\1**ENDHIGHLIGHT**',
            highlighted_text,
            flags=re.IGNORECASE
        )

    return highlighted_text
