import { useEffect, useRef, useState } from 'react';
import {
  Trash2,
  Eye,
  EyeOff,
  CheckCircle,
  Calendar,
  BookOpen,
  Code,
  Clock,
  Edit3,
  Copy,
  CheckSquare,
  Square,
  Loader2,
  Save,
} from 'lucide-react';
import axios from 'axios';
import {
  TYPE_LABELS,
  toDateInputValue,
  formatDateTime,
  formatDueDate,
  dueDateState,
} from '../lib/format';

const API_BASE_URL = 'http://localhost:8000';

const typeIcons = {
  TASK: CheckCircle,
  REMINDER: Calendar,
  NOTE: BookOpen,
  CODE: Code,
};

const ResultCard = ({ item, onDelete, onUpdated, highlighted = false }) => {
  const [showText, setShowText] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editedText, setEditedText] = useState(item.extracted_text || '');
  const [selectedType, setSelectedType] = useState(item.type || 'NOTE');
  const [dueDate, setDueDate] = useState(toDateInputValue(item.due_date));
  const [isCompleted, setIsCompleted] = useState(Boolean(item.completed));
  const [isUpdating, setIsUpdating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState(null);
  const timersRef = useRef([]);

  const TypeIcon = typeIcons[item.type] || BookOpen;
  const typeLabel = TYPE_LABELS[item.type] || 'Note';
  const title = item.title?.trim() || 'Untitled item';
  const dueState = dueDateState(item.due_date);
  const dueLabel = formatDueDate(item.due_date);
  const isOverdue = dueState.overdue && !item.completed && !isCompleted;

  useEffect(() => {
    setEditedText(item.extracted_text || '');
    setSelectedType(item.type || 'NOTE');
    setDueDate(toDateInputValue(item.due_date));
    setIsCompleted(Boolean(item.completed));
  }, [item]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, []);

  const setTemporary = (setter, value, delay) => {
    const timer = setTimeout(() => setter(value === true ? false : null), delay);
    timersRef.current.push(timer);
  };

  const notifyUpdated = () => {
    if (onUpdated) onUpdated();
    window.dispatchEvent(new Event('knowsnap:timeline-updated'));
  };

  const startEditing = () => {
    setEditedText(item.extracted_text || '');
    setSelectedType(item.type || 'NOTE');
    setDueDate(toDateInputValue(item.due_date));
    setIsCompleted(Boolean(item.completed));
    setActionError(null);
    setIsEditing(true);
  };

  const handleSave = async () => {
    setIsUpdating(true);
    setActionError(null);
    try {
      const updateData = {
        extracted_text: editedText,
        type: selectedType,
        completed: isCompleted,
        due_date: dueDate || null,
      };
      const response = await axios.put(`${API_BASE_URL}/items/${item.id}`, updateData);
      setDueDate(toDateInputValue(response.data.due_date));
      setIsEditing(false);
      notifyUpdated();
    } catch (error) {
      console.error('Failed to update item:', error);
      setActionError('Changes were not saved. Check that the backend is running and try again.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCancel = () => {
    setEditedText(item.extracted_text || '');
    setSelectedType(item.type || 'NOTE');
    setDueDate(toDateInputValue(item.due_date));
    setIsCompleted(Boolean(item.completed));
    setActionError(null);
    setIsEditing(false);
  };

  const toggleCompleted = async () => {
    const next = !isCompleted;
    setIsCompleted(next);
    setActionError(null);
    try {
      await axios.put(`${API_BASE_URL}/items/${item.id}`, { completed: next });
      notifyUpdated();
    } catch (error) {
      console.error('Failed to update completion status:', error);
      setIsCompleted(!next);
      setActionError('Could not change the task status.');
      setTemporary(setActionError, null, 4000);
    }
  };

  const handleDelete = () => {
    if (window.confirm(`Delete “${title}”? This cannot be undone.`)) {
      onDelete(item.id);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(item.extracted_text || '');
      setCopied(true);
      setTemporary(setCopied, false, 2000);
    } catch (error) {
      console.error('Copy failed:', error);
      setActionError('Copy failed. Your browser blocked clipboard access.');
      setTemporary(setActionError, null, 4000);
    }
  };

  const highlightText = (text) => {
    if (!text) return '';
    const escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    return escaped.replace(
      /\*\*HIGHLIGHT\*\*(.*?)\*\*ENDHIGHLIGHT\*\*/g,
      '<mark class="ocr-mark">$1</mark>'
    );
  };

  return (
    <article
      id={`item-${item.id}`}
      className={`card result-card h-full ${isCompleted ? 'is-completed' : ''} ${
        highlighted ? 'is-flash' : ''
      }`}
      aria-label={`${typeLabel}: ${title}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="type-chip" data-type={item.type}>
            <TypeIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {typeLabel}
          </span>

          {item.type === 'TASK' && !isEditing && (
            <button
              type="button"
              className={`complete-toggle ${isCompleted ? 'is-done' : ''}`}
              onClick={toggleCompleted}
              disabled={isUpdating}
              aria-pressed={isCompleted}
              aria-label={isCompleted ? 'Mark task as open' : 'Mark task as complete'}
              title={isCompleted ? 'Mark as open' : 'Mark as complete'}
            >
              {isCompleted ? (
                <CheckSquare className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Square className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {!isEditing && (
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              className="btn-icon"
              onClick={startEditing}
              aria-label={`Edit ${title}`}
              title="Edit item"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn-icon btn-icon-danger"
              onClick={handleDelete}
              aria-label={`Delete ${title}`}
              title="Delete item"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {isEditing ? (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field">
              <span className="field-label">Category</span>
              <select
                className="input"
                value={selectedType}
                onChange={(event) => setSelectedType(event.target.value)}
              >
                <option value="TASK">Task</option>
                <option value="REMINDER">Reminder</option>
                <option value="NOTE">Note</option>
                <option value="CODE">Code</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Due date (optional)</span>
              <input
                type="date"
                className="input"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </label>
          </div>

          <label className="field">
            <span className="field-label">Extracted text</span>
            <textarea
              className="input font-mono text-[12.5px]"
              rows={7}
              value={editedText}
              onChange={(event) => setEditedText(event.target.value)}
              placeholder="Extracted text"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleSave}
              disabled={isUpdating}
            >
              {isUpdating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Save changes
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCancel}
              disabled={isUpdating}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <h3 className="card-title mt-3 line-clamp-2">{title}</h3>

          {item.summary && (
            <p className="card-summary mt-1.5 line-clamp-3">{item.summary}</p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted">
            <span
              className="inline-flex items-center gap-1.5"
              title="Upload time (Asia/Kolkata)"
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {formatDateTime(item.created_at)}
            </span>

            {dueLabel && (
              <span className={`due-badge ${isOverdue ? 'is-overdue' : ''}`}>
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                {isOverdue ? 'Overdue · ' : 'Due '}
                {dueLabel}
              </span>
            )}
          </div>

          {Array.isArray(item.actions) && item.actions.length > 0 && (
            <div className="mt-4 border-t border-line pt-3.5">
              <p className="eyebrow !text-[10px]">Action items</p>
              <ul className="mt-2 space-y-1.5">
                {item.actions.map((action, index) => (
                  <li
                    key={index}
                    className="flex items-start gap-2 text-[13px] leading-relaxed text-ink-2"
                  >
                    <span
                      className="mt-[7px] h-1 w-1 flex-shrink-0 rounded-full bg-accent"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">{action}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-auto pt-4">
            {showText && (
              <div className="extracted-text mb-3 animate-fade-in">
                <p dangerouslySetInnerHTML={{ __html: highlightText(item.extracted_text) }} />
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-line pt-3.5">
              <button
                type="button"
                className="btn-text"
                onClick={() => setShowText((value) => !value)}
                aria-expanded={showText}
              >
                {showText ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {showText ? 'Hide extracted text' : 'Show extracted text'}
              </button>

              <button type="button" className="btn-text" onClick={handleCopy}>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {copied ? 'Copied' : 'Copy text'}
              </button>
            </div>
          </div>
        </>
      )}

      {actionError && (
        <p role="alert" className="mt-3 text-xs leading-relaxed text-danger">
          {actionError}
        </p>
      )}
    </article>
  );
};

export default ResultCard;
