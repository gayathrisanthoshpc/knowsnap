import { Upload, Play, Loader2 } from 'lucide-react';
import UploadZone from './UploadZone';

const steps = [
  {
    title: 'Upload a screenshot',
    text: 'Drop in a PNG, JPG or WebP file, or pick one from your computer. You can also drop an image anywhere on this page.',
  },
  {
    title: 'Text is read by Tesseract OCR',
    text: 'The extracted text is saved with the item. The original image stays in the local uploads folder.',
  },
  {
    title: 'Sorted and saved on this computer',
    text: 'Keyword rules pick a category. You can change it, add a due date, mark tasks as complete and copy the text.',
  },
];

const WelcomeScreen = ({ onUpload, loading = false, uploadProgress = 0, onOpenTour }) => {
  return (
    <div>
      <section className="card overflow-hidden">
        <div className="grid gap-8 p-6 md:p-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:items-center">
          <div>
            <p className="eyebrow">Local-first screenshot organiser</p>
            <h2 className="mt-3 max-w-[16ch] font-display text-[30px] font-semibold leading-[1.14] tracking-[-0.015em] text-ink sm:text-[38px]">
              Turn screenshots into a searchable library.
            </h2>
            <p className="mt-4 max-w-[54ch] text-[15px] leading-relaxed text-ink-2">
              KnowSnap reads text from your screenshots with Tesseract OCR. It
              sorts each item into a task, reminder, note or code snippet with
              simple keyword rules. Everything stays on this computer.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => document.getElementById('file-input')?.click()}
                disabled={loading}
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-4 w-4" aria-hidden="true" />
                )}
                {loading ? 'Processing…' : 'Upload a screenshot'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={onOpenTour}>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Watch tour
              </button>
            </div>
          </div>

          <UploadZone
            onUpload={onUpload}
            loading={loading}
            uploadProgress={uploadProgress}
          />
        </div>
      </section>

      <section
        aria-label="How KnowSnap works"
        className="mt-5 grid gap-px overflow-hidden rounded-[12px] border border-line bg-line sm:grid-cols-3"
      >
        {steps.map((step, index) => (
          <div key={step.title} className="bg-surface p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-accent">
              <span className="font-mono">0{index + 1}</span>
              <span className="h-px w-4 bg-accent-line" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-ink">{step.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.text}</p>
          </div>
        ))}
      </section>
    </div>
  );
};

export default WelcomeScreen;
