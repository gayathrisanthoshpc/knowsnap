import { useRef, useState } from 'react';
import { Upload, Image as ImageIcon, Loader2, X, FileText } from 'lucide-react';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const validateFile = (file) => {
  const name = (file.name || '').toLowerCase();
  const extensionOk = /\.(png|jpe?g|webp)$/.test(name);
  const typeOk = !file.type || ALLOWED_TYPES.includes(file.type);
  if (!extensionOk || !typeOk) {
    return 'Use a PNG, JPG or WebP image.';
  }
  if (file.size > MAX_FILE_SIZE) {
    return 'The file is larger than 10 MB.';
  }
  if (file.size === 0) {
    return 'The file is empty.';
  }
  return null;
};

const UploadZone = ({ onUpload, loading = false, uploadProgress = 0 }) => {
  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [localError, setLocalError] = useState(null);
  const [isOver, setIsOver] = useState(false);
  const inputRef = useRef(null);

  const chooseFile = (file) => {
    setLocalError(null);
    if (!file) return;
    const problem = validateFile(file);
    if (problem) {
      setLocalError(problem);
      return;
    }
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (event) => setPreview(event.target.result);
    reader.readAsDataURL(file);
  };

  const clearFile = () => {
    setSelectedFile(null);
    setPreview(null);
    setLocalError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleDrop = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsOver(false);
    if (loading) return;
    const file = event.dataTransfer.files?.[0];
    if (file) chooseFile(file);
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!loading) setIsOver(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    setIsOver(false);
  };

  const openPicker = () => {
    if (!loading) inputRef.current?.click();
  };

  const handleInputChange = (event) => {
    const file = event.target.files?.[0];
    chooseFile(file);
    event.target.value = '';
  };

  const handleStart = () => {
    if (selectedFile && !loading) {
      setLocalError(null);
      onUpload(selectedFile);
    }
  };

  return (
    <div>
      {!selectedFile ? (
        <div
          className={`dropzone ${isOver ? 'is-over' : ''}`}
          onClick={openPicker}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              openPicker();
            }
          }}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          role="button"
          tabIndex={0}
          aria-label="Upload a screenshot. Click to choose a file, or drop an image here."
        >
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-[10px] border border-line bg-surface text-accent">
            <Upload className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-medium text-ink">Drop a screenshot here</p>
          <p className="mt-1 text-[13px] text-muted">or click to choose a file</p>
          <p className="mt-3 text-xs text-faint">PNG, JPG or WebP · up to 10 MB</p>
          {localError && (
            <p role="alert" className="mt-3 text-xs font-medium text-danger">
              {localError}
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-[12px] border border-line bg-surface-2 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-[8px] border border-line bg-surface">
              {preview ? (
                <img
                  src={preview}
                  alt="Selected screenshot preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <ImageIcon className="h-5 w-5 text-muted" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate text-sm font-medium text-ink">
                <FileText className="h-3.5 w-3.5 flex-shrink-0 text-muted" aria-hidden="true" />
                <span className="truncate">{selectedFile.name}</span>
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
              </p>
              {!loading && (
                <button
                  type="button"
                  className="btn-text mt-2"
                  onClick={clearFile}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove file
                </button>
              )}
            </div>
          </div>

          {loading && (
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="inline-flex items-center gap-1.5 font-medium text-accent">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  {uploadProgress >= 100 ? 'Reading text with OCR…' : 'Uploading screenshot…'}
                </span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="mt-2 progress-track">
                <div
                  className="progress-bar"
                  style={{ width: `${Math.max(6, uploadProgress)}%` }}
                />
              </div>
            </div>
          )}

          {localError && (
            <p role="alert" className="mt-3 text-xs font-medium text-danger">
              {localError}
            </p>
          )}

          {!loading && (
            <button
              type="button"
              className="btn btn-primary mt-4 w-full"
              onClick={handleStart}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Process screenshot
            </button>
          )}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        onChange={handleInputChange}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />
    </div>
  );
};

export default UploadZone;
