import { AlertCircle, Upload } from 'lucide-react';
import type { DragEvent, RefObject } from 'react';
import { byteLength, formatBytes, MAX_CLIENT_SPEC_BYTES } from '../lib/files';

export interface SpecDraft {
  name: string;
  content: string;
}

interface SpecPanelProps {
  side: 'base' | 'head';
  title: string;
  caption: string;
  value: SpecDraft;
  error: string | null;
  disabled: boolean;
  dragging: boolean;
  placeholder: string;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onNameChange: (name: string) => void;
  onContentChange: (content: string) => void;
  onFile: (file: File | undefined) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: (event: DragEvent<HTMLDivElement>) => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
}

export function SpecPanel({
  side,
  title,
  caption,
  value,
  error,
  disabled,
  dragging,
  placeholder,
  fileInputRef,
  onNameChange,
  onContentChange,
  onFile,
  onDragOver,
  onDragLeave,
  onDrop,
}: SpecPanelProps) {
  const bytes = byteLength(value.content);
  const lines = value.content === '' ? 0 : value.content.split('\n').length;
  const errorId = `${side}-spec-error`;
  const hintId = `${side}-spec-hint`;

  return (
    <div
      className={`spec-panel${dragging ? ' is-dragging' : ''}${error ? ' has-error' : ''}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="spec-panel__top">
        <div>
          <h2 className="spec-panel__title">{title}</h2>
          <p className="spec-panel__caption">{caption}</p>
        </div>
        <div className="spec-panel__file">
          <input
            id={`${side}-file-input`}
            ref={fileInputRef}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            accept=".yaml,.yml,.json,.txt,application/json,application/yaml,text/yaml,text/plain"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              onFile(file);
            }}
          />
          <button
            type="button"
            className="btn btn--small btn--ghost"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
          >
            <Upload size={15} strokeWidth={2.2} aria-hidden />
            Choose file
          </button>
        </div>
      </div>

      <div className="spec-panel__name-row">
        <label htmlFor={`${side}-name`} className="spec-panel__name-label">
          File name
        </label>
        <input
          id={`${side}-name`}
          className="spec-panel__name-input"
          type="text"
          value={value.name}
          maxLength={160}
          spellCheck={false}
          autoComplete="off"
          disabled={disabled}
          onChange={(event) => onNameChange(event.target.value)}
        />
      </div>

      {error ? (
        <div id={errorId} className="spec-panel__error" role="alert">
          <AlertCircle size={16} strokeWidth={2.3} aria-hidden />
          <span>{error}</span>
        </div>
      ) : null}

      <label htmlFor={`${side}-content`} className="sr-only">
        {title} YAML or JSON
      </label>
      <textarea
        id={`${side}-content`}
        className="spec-panel__textarea"
        value={value.content}
        placeholder={placeholder}
        spellCheck={false}
        rows={15}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${hintId}${error ? ` ${errorId}` : ''}`}
        onChange={(event) => onContentChange(event.target.value)}
      />

      <div className="spec-panel__footer" id={hintId}>
        <span>Paste or drop a spec. External $refs rejected.</span>
        <span className={`spec-panel__counter mono${bytes > MAX_CLIENT_SPEC_BYTES ? ' is-over' : ''}`}>
          {formatBytes(bytes)} / {formatBytes(MAX_CLIENT_SPEC_BYTES)} · {lines} {lines === 1 ? 'line' : 'lines'}
        </span>
      </div>

      {dragging ? (
        <div className="spec-panel__drop" aria-hidden="true">
          <Upload size={26} strokeWidth={2} />
          <span>Drop the {title.toLowerCase()} here</span>
        </div>
      ) : null}
    </div>
  );
}
