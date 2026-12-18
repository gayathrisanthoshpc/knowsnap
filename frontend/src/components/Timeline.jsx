import { useCallback, useEffect, useState } from 'react';
import { Clock, Upload, Edit3, Tag, CheckSquare, Calendar, RefreshCw } from 'lucide-react';
import axios from 'axios';
import { formatDateTime, formatDueDate } from '../lib/format';

const API_BASE_URL = 'http://localhost:8000';

const actionIcons = {
  UPLOAD: Upload,
  EDIT: Edit3,
  CATEGORY_CHANGE: Tag,
  COMPLETED: CheckSquare,
  UNCOMPLETED: CheckSquare,
  DUE_DATE_SET: Calendar,
};

const actionColors = {
  UPLOAD: 'text-task',
  EDIT: 'text-accent',
  CATEGORY_CHANGE: 'text-note',
  COMPLETED: 'text-accent',
  UNCOMPLETED: 'text-warning',
  DUE_DATE_SET: 'text-reminder',
};

const formatAction = (entry) => {
  const { action, old_value: oldValue, new_value: newValue, item_title: itemTitle, item_type: itemType } = entry;
  const title = itemTitle || 'Untitled item';

  switch (action) {
    case 'UPLOAD':
      return `Uploaded ${(itemType || 'item').toLowerCase()}: “${title}”`;
    case 'EDIT':
      return `Edited text in “${title}”`;
    case 'CATEGORY_CHANGE':
      return `Changed category from ${oldValue} to ${newValue} for “${title}”`;
    case 'COMPLETED':
      return `Marked “${title}” as complete`;
    case 'UNCOMPLETED':
      return `Marked “${title}” as open`;
    case 'DUE_DATE_SET': {
      const dateText = newValue ? formatDueDate(newValue) || newValue : 'cleared';
      return `Set due date to ${dateText} for “${title}”`;
    }
    default:
      return `${action} on “${title}”`;
  }
};

const Timeline = () => {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchTimeline = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await axios.get(`${API_BASE_URL}/timeline`);
      setEntries(response.data);
    } catch (err) {
      console.error('Failed to fetch timeline:', err);
      setError('Could not load activity.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTimeline();
    const refresh = () => fetchTimeline();
    window.addEventListener('knowsnap:timeline-updated', refresh);
    return () => {
      window.removeEventListener('knowsnap:timeline-updated', refresh);
    };
  }, [fetchTimeline]);

  return (
    <section className="card p-4" aria-label="Recent activity">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-muted" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">Recent activity</h2>
        </div>
        <button
          type="button"
          className="btn-icon"
          onClick={fetchTimeline}
          aria-label="Refresh activity"
          title="Refresh activity"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {loading && entries.length === 0 ? (
        <div className="mt-3 space-y-3" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex gap-2.5">
              <div className="skeleton mt-0.5 h-4 w-4 flex-shrink-0" />
              <div className="flex-1">
                <div className="skeleton h-3.5 w-full" />
                <div className="skeleton mt-1.5 h-3 w-24" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="mt-3">
          <p className="text-[13px] text-muted">{error}</p>
          <button type="button" className="btn-text mt-1 !text-accent" onClick={fetchTimeline}>
            Try again
          </button>
        </div>
      ) : entries.length === 0 ? (
        <p className="mt-2.5 text-[13px] leading-relaxed text-muted">
          No activity yet. Uploads, edits and completions will appear here.
        </p>
      ) : (
        <ul className="mt-3 max-h-[340px] space-y-3 overflow-y-auto pr-1">
          {entries.map((entry) => {
            const Icon = actionIcons[entry.action] || Clock;
            const colorClass = actionColors[entry.action] || 'text-muted';
            return (
              <li key={entry.id} className="flex items-start gap-2.5">
                <Icon
                  className={`mt-0.5 h-3.5 w-3.5 flex-shrink-0 ${colorClass}`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="break-words text-[13px] leading-snug text-ink-2">
                    {formatAction(entry)}
                  </p>
                  <p className="mt-1 text-[11px] text-faint">
                    {formatDateTime(entry.created_at)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default Timeline;
