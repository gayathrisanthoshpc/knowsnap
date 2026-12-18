import { useEffect, useRef, useState } from 'react';
import { X, Upload, Image as ImageIcon, CheckCircle, Search, Edit3 } from 'lucide-react';

const steps = [
  {
    icon: Upload,
    title: 'Upload a screenshot',
    text: 'Use the Add screenshot button in the sidebar, or drop an image anywhere on the page. KnowSnap accepts PNG, JPG and WebP files up to 10 MB.',
  },
  {
    icon: ImageIcon,
    title: 'Text is extracted with OCR',
    text: 'Tesseract OCR reads the text from the image. The extracted text is saved with the item and can be searched, copied or edited.',
  },
  {
    icon: CheckCircle,
    title: 'Items are sorted by keyword rules',
    text: 'KnowSnap uses simple keyword rules to pick a category: Task, Reminder, Note or Code. Check the category, and change it with the edit button if it is wrong.',
  },
  {
    icon: Edit3,
    title: 'Review and tune each item',
    text: 'Open a card to read the extracted text. You can edit the text, set a due date, mark tasks as complete or delete an item.',
  },
  {
    icon: Search,
    title: 'Find anything later',
    text: 'Use the search bar to search titles, summaries and extracted text. The sidebar filters items by category, and Deadlines shows approaching dates.',
  },
];

const Tour = ({ open, onClose }) => {
  const [stepIndex, setStepIndex] = useState(0);
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setStepIndex(0);
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    closeRef.current?.focus();
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const step = steps[stepIndex];
  const StepIcon = step.icon;
  const isLast = stepIndex === steps.length - 1;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-description"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="eyebrow">
            Tour · Step {stepIndex + 1} of {steps.length}
          </p>
          <button
            ref={closeRef}
            type="button"
            className="btn-icon -mr-1 -mt-1"
            onClick={onClose}
            aria-label="Close tour"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <span className="mt-4 flex h-10 w-10 items-center justify-center rounded-[10px] bg-accent-soft text-accent">
          <StepIcon className="h-5 w-5" aria-hidden="true" />
        </span>

        <h2 id="tour-title" className="mt-3 font-display text-xl font-semibold text-ink">
          {step.title}
        </h2>
        <p id="tour-description" className="mt-2 text-sm leading-relaxed text-ink-2">
          {step.text}
        </p>

        <div className="mt-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {steps.map((item, index) => (
              <span
                key={item.title}
                className={`h-1.5 rounded-full transition-colors ${
                  index === stepIndex ? 'w-5 bg-accent' : 'w-1.5 bg-line-strong'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setStepIndex((value) => value - 1)}
              >
                Back
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                if (isLast) {
                  onClose();
                } else {
                  setStepIndex((value) => value + 1);
                }
              }}
            >
              {isLast ? 'Done' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Tour;
