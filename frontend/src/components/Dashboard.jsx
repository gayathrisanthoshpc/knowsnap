import { Search, Upload, RefreshCw, CheckCircle, Calendar, BookOpen, Code } from 'lucide-react';
import ResultCard from './ResultCard';
import WelcomeScreen from './WelcomeScreen';
import { TYPE_LABELS, TYPE_PLURAL_LABELS } from '../lib/format';

const emptyIcons = {
  TASK: CheckCircle,
  REMINDER: Calendar,
  NOTE: BookOpen,
  CODE: Code,
};

const SkeletonGrid = () => (
  <div
    className="grid gap-4 md:grid-cols-2 min-[1680px]:grid-cols-3"
    aria-label="Loading items"
    aria-busy="true"
  >
    {[0, 1, 2, 3].map((index) => (
      <div key={index} className="card p-[18px]">
        <div className="flex items-center justify-between">
          <div className="skeleton h-6 w-20" />
          <div className="skeleton h-7 w-16" />
        </div>
        <div className="skeleton mt-4 h-5 w-3/4" />
        <div className="skeleton mt-2.5 h-4 w-full" />
        <div className="skeleton mt-2 h-4 w-2/3" />
        <div className="skeleton mt-4 h-3.5 w-40" />
        <div className="mt-5 border-t border-line pt-3.5">
          <div className="skeleton h-4 w-32" />
        </div>
      </div>
    ))}
  </div>
);

const EmptyState = ({ icon: Icon, title, description, children }) => (
  <div className="card flex flex-col items-center px-6 py-12 text-center">
    <span className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-line bg-surface-2 text-muted">
      <Icon className="h-5 w-5" aria-hidden="true" />
    </span>
    <h2 className="mt-4 font-display text-xl font-semibold text-ink">{title}</h2>
    <p className="mt-2 max-w-[46ch] text-sm leading-relaxed text-muted">{description}</p>
    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{children}</div>
  </div>
);

const Dashboard = ({
  items,
  totalItems,
  activeFilter,
  searchQuery,
  loading,
  fetchError,
  onRetry,
  onUpload,
  onUploadClick,
  onUpdated,
  onDelete,
  onClearFilters,
  onClearSearch,
  highlightId,
  loadingUpload,
  onOpenTour,
  uploadProgress,
}) => {
  if (loading && totalItems === 0) {
    return <SkeletonGrid />;
  }

  if (fetchError && totalItems === 0) {
    return (
      <EmptyState
        icon={RefreshCw}
        title="Could not load your items"
        description={fetchError}
      >
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Try again
        </button>
      </EmptyState>
    );
  }

  if (totalItems === 0) {
    return (
      <WelcomeScreen
        onUpload={onUpload}
        loading={loadingUpload}
        uploadProgress={uploadProgress}
        onOpenTour={onOpenTour}
      />
    );
  }

  if (items.length === 0) {
    const query = searchQuery.trim();
    if (query) {
      return (
        <EmptyState
          icon={Search}
          title={`No matches for “${query}”`}
          description="Try a shorter word, check the spelling, or search for text inside the screenshot. Search looks at titles, summaries and extracted text."
        >
          <button type="button" className="btn btn-primary" onClick={onClearSearch}>
            Clear search
          </button>
          {activeFilter !== 'All' && (
            <button type="button" className="btn btn-secondary" onClick={onClearFilters}>
              Show all items
            </button>
          )}
        </EmptyState>
      );
    }

    if (activeFilter !== 'All') {
      const Icon = emptyIcons[activeFilter] || BookOpen;
      const singular = TYPE_LABELS[activeFilter] || 'item';
      const plural = TYPE_PLURAL_LABELS[activeFilter] || 'items';
      return (
        <EmptyState
          icon={Icon}
          title={`No ${plural} yet`}
          description={`Screenshots that look like ${plural} will appear here. You can also change an item's category with the edit button on its card.`}
        >
          <button type="button" className="btn btn-primary" onClick={onUploadClick}>
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Upload a screenshot
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClearFilters}>
            Show all items
          </button>
          <span className="sr-only">Category: {singular}</span>
        </EmptyState>
      );
    }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 min-[1680px]:grid-cols-3">
      {items.map((item) => (
        <ResultCard
          key={item.id}
          item={item}
          onDelete={onDelete}
          onUpdated={onUpdated}
          highlighted={highlightId === item.id}
        />
      ))}
    </div>
  );
};

export default Dashboard;
