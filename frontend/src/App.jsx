import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
  Search,
  X,
  Menu,
  Copy,
  Trash2,
  Upload,
  Play,
  AlertCircle,
  CheckCircle,
} from 'lucide-react';
import Dashboard from './components/Dashboard';
import Sidebar from './components/Sidebar';
import Timeline from './components/Timeline';
import Upcoming from './components/Upcoming';
import Tour from './components/Tour';
import { TYPE_LABELS, TYPE_PLURAL_LABELS, dueDateState } from './lib/format';

const API_BASE_URL = 'http://localhost:8000';
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const validateFile = (file) => {
  const name = (file.name || '').toLowerCase();
  const extensionOk = /\.(png|jpe?g|webp)$/.test(name);
  const typeOk = !file.type || ALLOWED_MIME_TYPES.includes(file.type);
  if (!extensionOk || !typeOk) {
    return 'Use a PNG, JPG or WebP image.';
  }
  if (file.size > MAX_FILE_SIZE) {
    return 'The file is larger than 10 MB. Choose a smaller screenshot.';
  }
  if (file.size === 0) {
    return 'The file is empty.';
  }
  return null;
};

const App = () => {
  const [items, setItems] = useState([]);
  const [fetchingItems, setFetchingItems] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [notice, setNotice] = useState(null);
  const [activeFilter, setActiveFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [highlightId, setHighlightId] = useState(null);

  const requestIdRef = useRef(0);
  const loadingRef = useRef(false);
  const dragDepthRef = useRef(0);
  const noticeTimerRef = useRef(null);
  const highlightTimerRef = useRef(null);
  const fileInputRef = useRef(null);

  const showNotice = useCallback((nextNotice, timeout = 5000) => {
    setNotice(nextNotice);
    clearTimeout(noticeTimerRef.current);
    if (timeout) {
      noticeTimerRef.current = setTimeout(() => setNotice(null), timeout);
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(noticeTimerRef.current);
      clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const fetchItems = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setFetchingItems(true);
    setFetchError(null);
    try {
      const response = await axios.get(`${API_BASE_URL}/items`);
      if (requestId !== requestIdRef.current) return;
      setItems(response.data);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      console.error('Failed to fetch items:', error);
      setFetchError(
        'The backend did not answer. Check that the API is running on http://localhost:8000, then try again.'
      );
    } finally {
      if (requestId === requestIdRef.current) {
        setFetchingItems(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const clearHighlightTimer = () => {
    clearTimeout(highlightTimerRef.current);
  };

  const handleUpload = useCallback(
    async (file) => {
      if (loadingRef.current) return;

      const problem = validateFile(file);
      if (problem) {
        showNotice({ kind: 'error', text: problem });
        return;
      }

      loadingRef.current = true;
      setLoading(true);
      setUploadProgress(0);
      setIsDragging(false);
      dragDepthRef.current = 0;
      setNotice(null);

      try {
        const formData = new FormData();
        formData.append('file', file);

        const response = await axios.post(`${API_BASE_URL}/upload`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (event) => {
            if (!event.total) return;
            const percent = Math.round((event.loaded / event.total) * 100);
            setUploadProgress(Math.min(99, percent));
          },
        });

        setUploadProgress(100);
        const created = response.data;

        setActiveFilter('All');
        setSearchQuery('');
        setHighlightId(created.id);
        clearHighlightTimer();
        highlightTimerRef.current = setTimeout(() => setHighlightId(null), 5000);

        await fetchItems();
        window.dispatchEvent(new Event('knowsnap:timeline-updated'));

        const label = TYPE_LABELS[created.type] || created.type;
        showNotice(
          {
            kind: 'success',
            text: `Saved “${created.title}” as a ${label}.`,
            actionLabel: 'View item',
            onAction: () => {
              document
                .getElementById(`item-${created.id}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            },
          },
          8000
        );
      } catch (error) {
        console.error('Upload failed:', error);
        const detail = error.response?.data?.detail;
        showNotice({
          kind: 'error',
          text:
            typeof detail === 'string'
              ? detail
              : 'Upload failed. Check that the backend is running and try again.',
        });
      } finally {
        loadingRef.current = false;
        setLoading(false);
        setUploadProgress(0);
      }
    },
    [fetchItems, showNotice]
  );

  const handleDelete = useCallback(
    async (id) => {
      try {
        await axios.delete(`${API_BASE_URL}/items/${id}`);
        await fetchItems();
        window.dispatchEvent(new Event('knowsnap:timeline-updated'));
        showNotice({ kind: 'success', text: 'Item deleted.' }, 4000);
      } catch (error) {
        console.error('Delete failed:', error);
        showNotice({ kind: 'error', text: 'Could not delete the item. Try again.' });
      }
    },
    [fetchItems, showNotice]
  );

  const handleDeleteAll = async () => {
    if (items.length === 0) return;
    if (!window.confirm(`Delete all ${items.length} items? This cannot be undone.`)) return;

    setBulkActionLoading(true);
    try {
      for (const item of items) {
        await axios.delete(`${API_BASE_URL}/items/${item.id}`);
      }
      await fetchItems();
      window.dispatchEvent(new Event('knowsnap:timeline-updated'));
      showNotice({ kind: 'success', text: 'All items deleted.' }, 4000);
    } catch (error) {
      console.error('Delete all failed:', error);
      showNotice({ kind: 'error', text: 'Some items could not be deleted. Reload and try again.' });
      await fetchItems();
    } finally {
      setBulkActionLoading(false);
    }
  };

  const handleCopyAll = async () => {
    const allText = filteredItems
      .map((item) => `${item.title}\n${item.extracted_text}`)
      .join('\n\n-----\n\n');
    try {
      await navigator.clipboard.writeText(allText);
      showNotice({ kind: 'success', text: 'Copied the extracted text of the shown items.' }, 4000);
    } catch (error) {
      console.error('Copy all failed:', error);
      showNotice({
        kind: 'error',
        text: 'Copy failed. Your browser blocked clipboard access.',
      });
    }
  };

  const openFilePicker = () => {
    if (loadingRef.current) return;
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (event) => {
    const file = event.target.files?.[0];
    if (file) handleUpload(file);
    event.target.value = '';
  };

  const isFileDrag = (event) =>
    Array.from(event.dataTransfer?.types || []).includes('Files');

  const handleDragEnter = (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    if (!loadingRef.current) setIsDragging(true);
  };

  const handleDragOver = (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (event) => {
    if (!isFileDrag(event)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDrop = (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (loadingRef.current) return;
    const file = event.dataTransfer.files?.[0];
    if (file) handleUpload(file);
  };

  const counts = useMemo(() => {
    const next = { All: items.length, TASK: 0, REMINDER: 0, NOTE: 0, CODE: 0 };
    for (const item of items) {
      if (item.type in next && item.type !== 'All') next[item.type] += 1;
    }
    return next;
  }, [items]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeFilter !== 'All' && item.type !== activeFilter) return false;
      if (!query) return true;
      return [item.title, item.summary, item.extracted_text].some((value) =>
        (value || '').toLowerCase().includes(query)
      );
    });
  }, [items, activeFilter, searchQuery]);

  const summaryLine = useMemo(() => {
    if (items.length === 0) return 'Upload a screenshot to start your library.';
    const parts = [`${items.length} ${items.length === 1 ? 'item' : 'items'}`];
    const openTasks = items.filter((item) => item.type === 'TASK' && !item.completed).length;
    if (openTasks > 0) {
      parts.push(`${openTasks} open ${openTasks === 1 ? 'task' : 'tasks'}`);
    }
    const dueItems = items.filter((item) => item.due_date && !item.completed);
    const overdue = dueItems.filter((item) => dueDateState(item.due_date).overdue).length;
    const dueSoon = dueItems.filter((item) => dueDateState(item.due_date).soon).length;
    if (overdue > 0) parts.push(`${overdue} overdue`);
    if (dueSoon > 0) parts.push(`${dueSoon} due in 7 days`);
    return parts.join(' · ');
  }, [items]);

  const pageTitle =
    activeFilter === 'All'
      ? 'Your knowledge base'
      : `${TYPE_LABELS[activeFilter] || 'Item'}s`;

  const showRail = items.length > 0 || fetchingItems;

  return (
    <div
      className="min-h-screen bg-paper text-ink"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <input
        ref={fileInputRef}
        id="file-input"
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        onChange={handleFileInputChange}
        className="sr-only"
        aria-label="Choose a screenshot to upload"
        tabIndex={-1}
      />

      <Sidebar
        counts={counts}
        activeFilter={activeFilter}
        onFilter={setActiveFilter}
        onPickFile={() => {
          setMobileNavOpen(false);
          openFilePicker();
        }}
        loading={loading}
        uploadProgress={uploadProgress}
        mobileOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
      />

      {isDragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-box">
            <Upload className="mx-auto h-6 w-6 text-accent" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-ink">Drop the screenshot to upload</p>
            <p className="mt-1 text-xs text-muted">PNG, JPG or WebP · up to 10 MB</p>
          </div>
        </div>
      )}

      <div className="flex min-h-screen min-w-0 flex-col lg:pl-[272px]">
        <header className="app-header sticky top-0 z-20 border-b border-line">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-2.5 px-4 py-3 md:px-7">
            <button
              type="button"
              className="btn-icon lg:hidden"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search titles and extracted text…"
                aria-label="Search items"
                className="input !pl-9 !pr-9"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted hover:bg-surface-3 hover:text-ink"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {filteredItems.length > 0 && (
                <button type="button" className="btn btn-secondary" onClick={handleCopyAll}>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Copy text</span>
                  <span className="sr-only sm:hidden">Copy extracted text</span>
                </button>
              )}
              {items.length > 0 && (
                <button
                  type="button"
                  className="btn btn-quiet-danger"
                  onClick={handleDeleteAll}
                  disabled={bulkActionLoading}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {bulkActionLoading ? 'Deleting…' : 'Delete all'}
                  </span>
                  <span className="sr-only sm:hidden">Delete all items</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <main
          id="main-content"
          className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-7 md:py-8"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">
                {activeFilter === 'All' ? 'Library' : 'Category'}
              </p>
              <h1 className="mt-1 font-display text-[26px] font-semibold leading-tight tracking-[-0.01em] text-ink sm:text-[30px]">
                {pageTitle}
              </h1>
              <p className="mt-1.5 text-sm text-muted">{summaryLine}</p>
            </div>

            <div className="flex items-center gap-2">
              {activeFilter !== 'All' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setActiveFilter('All')}
                >
                  Show all
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setTourOpen(true)}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                How it works
              </button>
            </div>
          </div>

          {notice && (
            <div
              role={notice.kind === 'error' ? 'alert' : 'status'}
              className={`alert mb-5 animate-fade-in ${
                notice.kind === 'error' ? 'alert-error' : 'alert-success'
              }`}
            >
              {notice.kind === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1 break-words">{notice.text}</span>
              {notice.onAction && (
                <button
                  type="button"
                  className="flex-shrink-0 font-medium underline underline-offset-2"
                  onClick={() => {
                    notice.onAction();
                    setNotice(null);
                  }}
                >
                  {notice.actionLabel}
                </button>
              )}
              <button
                type="button"
                className="-mr-1 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-[6px] opacity-70 hover:bg-[rgba(27,26,24,0.06)] hover:opacity-100"
                onClick={() => setNotice(null)}
                aria-label="Dismiss message"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div
            className={`grid items-start gap-7 ${
              showRail ? 'xl:grid-cols-[minmax(0,1fr)_296px]' : ''
            }`}
          >
            <section aria-label="Saved items" className="min-w-0">
              <Dashboard
                items={filteredItems}
                totalItems={items.length}
                activeFilter={activeFilter}
                searchQuery={searchQuery}
                loading={fetchingItems}
                fetchError={fetchError}
                onRetry={fetchItems}
                onUpload={handleUpload}
                onUploadClick={openFilePicker}
                onUpdated={fetchItems}
                onDelete={handleDelete}
                onClearFilters={() => {
                  setActiveFilter('All');
                  setSearchQuery('');
                }}
                onClearSearch={() => setSearchQuery('')}
                highlightId={highlightId}
                loadingUpload={loading}
                onOpenTour={() => setTourOpen(true)}
                uploadProgress={uploadProgress}
              />
            </section>

            {showRail && (
              <aside
                className="min-w-0 space-y-4 xl:sticky xl:top-[80px]"
                aria-label="Overview"
              >
                <Upcoming items={items} />
                <Timeline />
              </aside>
            )}
          </div>

          {items.length > 0 && activeFilter !== 'All' && (
            <p className="mt-5 text-xs text-faint">
              Showing {TYPE_PLURAL_LABELS[activeFilter] || 'items'} only.
            </p>
          )}
        </main>
      </div>

      <Tour open={tourOpen} onClose={() => setTourOpen(false)} />
    </div>
  );
};

export default App;
