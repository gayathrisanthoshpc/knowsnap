const IST = 'Asia/Kolkata';

export const TYPE_LABELS = {
  TASK: 'Task',
  REMINDER: 'Reminder',
  NOTE: 'Note',
  CODE: 'Code',
};

export const TYPE_PLURAL_LABELS = {
  TASK: 'tasks',
  REMINDER: 'reminders',
  NOTE: 'notes',
  CODE: 'code snippets',
};

/**
 * Parse an API timestamp. Naive timestamps from SQLite are UTC.
 * Timestamps that already carry an offset or "Z" are kept as they are.
 */
export function parseApiDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const text = String(value).trim();
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text);
  const iso = hasTimezone ? text : `${text.replace(' ', 'T')}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Format an upload or activity timestamp in Asia/Kolkata, with the year. */
export function formatDateTime(value) {
  const date = parseApiDate(value);
  if (!date) return 'Time unavailable';
  return date.toLocaleString('en-IN', {
    timeZone: IST,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Due dates are calendar dates. Read the date part directly so the
 * calendar day never shifts with the viewer's timezone.
 */
function parseCalendarDate(value) {
  if (!value) return null;
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Format a due date with the year, for example: Tue, 22 Dec 2026. */
export function formatDueDate(value) {
  const date = parseCalendarDate(value);
  if (!date) return null;
  return date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Return overdue/soon state for a due date. */
export function dueDateState(value) {
  const date = parseCalendarDate(value);
  if (!date) return { overdue: false, soon: false, label: null };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((date.getTime() - today.getTime()) / 86400000);

  if (diffDays < 0) return { overdue: true, soon: false, label: 'Overdue' };
  if (diffDays === 0) return { overdue: false, soon: true, label: 'Due today' };
  if (diffDays === 1) return { overdue: false, soon: true, label: 'Due tomorrow' };
  if (diffDays <= 7) return { overdue: false, soon: true, label: `Due in ${diffDays} days` };
  return { overdue: false, soon: false, label: null };
}

/** Value for an <input type="date"> from an API due date. */
export function toDateInputValue(value) {
  if (!value) return '';
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}
