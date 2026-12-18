import {
  Upload,
  X,
  CheckCircle,
  Calendar,
  BookOpen,
  Code,
  Loader2,
  List,
} from 'lucide-react';

const filters = [
  { key: 'All', label: 'All items', icon: List },
  { key: 'TASK', label: 'Tasks', icon: CheckCircle },
  { key: 'REMINDER', label: 'Reminders', icon: Calendar },
  { key: 'NOTE', label: 'Notes', icon: BookOpen },
  { key: 'CODE', label: 'Code', icon: Code },
];

const Sidebar = ({
  counts,
  activeFilter,
  onFilter,
  onPickFile,
  loading,
  uploadProgress,
  mobileOpen,
  onClose,
}) => {
  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[rgba(27,26,24,0.4)] lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[272px] flex-col border-r border-line bg-surface lg:flex ${
          mobileOpen ? 'flex animate-fade-in' : 'hidden'
        }`}
        aria-label="Main navigation"
      >
        <div className="flex h-16 items-center justify-between border-b border-line px-5">
          <button
            type="button"
            className="flex items-center gap-2.5 text-left"
            onClick={() => {
              onFilter('All');
              onClose();
            }}
            aria-label="KnowSnap home"
          >
            <span className="brand-mark" aria-hidden="true">
              K
            </span>
            <span>
              <span className="block font-display text-[17px] font-semibold leading-none tracking-[-0.01em] text-ink">
                KnowSnap
              </span>
              <span className="mt-1 block text-[11px] leading-none text-muted">
                Screenshot library
              </span>
            </span>
          </button>

          <button
            type="button"
            className="btn-icon lg:hidden"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-line p-4">
          <button
            type="button"
            onClick={onPickFile}
            disabled={loading}
            className="upload-panel"
            aria-label="Upload a screenshot"
          >
            {loading ? (
              <span className="block">
                <span className="flex items-center justify-center gap-2 text-sm font-medium text-accent">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {uploadProgress >= 100 ? 'Reading text…' : 'Uploading…'}
                </span>
                <span className="mt-3 block progress-track">
                  <span
                    className="block progress-bar"
                    style={{ width: `${Math.max(8, uploadProgress)}%` }}
                  />
                </span>
              </span>
            ) : (
              <span className="flex items-center gap-3">
                <span className="upload-icon">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-medium text-ink">Add screenshot</span>
                  <span className="mt-0.5 block text-xs text-muted">
                    PNG, JPG or WebP · 10 MB max
                  </span>
                </span>
              </span>
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3" aria-label="Categories">
          <p className="px-3 pb-2 pt-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">
            Categories
          </p>
          <ul className="space-y-0.5">
            {filters.map(({ key, label, icon: Icon }) => {
              const active = activeFilter === key;
              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => {
                      onFilter(key);
                      onClose();
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`nav-item ${active ? 'is-active' : ''}`}
                  >
                    <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                    <span className="flex-1 text-left">{label}</span>
                    <span className="nav-count">{counts[key] ?? 0}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-line px-5 py-4">
          <p className="text-[11px] leading-relaxed text-faint">
            Local-first. Your screenshots and text stay on this computer.
          </p>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
