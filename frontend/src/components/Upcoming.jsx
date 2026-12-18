import { Calendar } from 'lucide-react';
import { TYPE_LABELS, dueDateState, formatDueDate } from '../lib/format';

const Upcoming = ({ items }) => {
  const upcoming = items
    .filter((item) => item.due_date && !item.completed)
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
    .slice(0, 4);

  return (
    <section className="card p-4" aria-label="Upcoming deadlines">
      <div className="flex items-center gap-2">
        <Calendar className="h-4 w-4 text-muted" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-ink">Deadlines</h2>
      </div>

      {upcoming.length === 0 ? (
        <p className="mt-2.5 text-[13px] leading-relaxed text-muted">
          No deadlines saved. Add a due date when you edit an item, or upload a
          screenshot that shows a date.
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {upcoming.map((item) => {
            const state = dueDateState(item.due_date);
            const dateText = formatDueDate(item.due_date);
            return (
              <li key={item.id} className="min-w-0">
                <p
                  className="line-clamp-2 break-words text-[13px] font-medium leading-snug text-ink"
                  title={item.title}
                >
                  {item.title || 'Untitled item'}
                </p>
                <p
                  className={`mt-1 flex flex-wrap items-center gap-x-1.5 text-xs ${
                    state.overdue ? 'text-danger' : state.soon ? 'text-warning' : 'text-muted'
                  }`}
                >
                  <span>{dateText}</span>
                  {state.overdue && <span className="font-medium">· Overdue</span>}
                  {!state.overdue && state.soon && state.label && (
                    <span className="font-medium">· {state.label}</span>
                  )}
                  <span className="text-faint">
                    · {TYPE_LABELS[item.type] || item.type}
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default Upcoming;
