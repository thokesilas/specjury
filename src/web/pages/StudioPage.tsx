import { AlertCircle, Eraser, FlaskConical, Gavel, History, LoaderCircle, Lock, X } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from 'react';
import { DEMO_BASE_SPEC, DEMO_FILES, DEMO_HEAD_SPEC } from '../../core/demo';
import { SpecPanel, type SpecDraft } from '../components/SpecPanel';
import { ApiError, createReview } from '../lib/api';
import { assertUploadSize, byteLength, MAX_CLIENT_SPEC_BYTES, UploadValidationError } from '../lib/files';
import { Link, navigate, useAppLocation } from '../lib/router';

const PLACEHOLDER = `openapi: 3.0.3
info:
  title: Your API
  version: 1.0.0
paths:
  /things:
    get:
      responses:
        '200':
          description: OK`;

const EMPTY_BASE: SpecDraft = { name: 'base.yaml', content: '' };
const EMPTY_HEAD: SpecDraft = { name: 'head.yaml', content: '' };

type Side = 'base' | 'head';

function errorForSide(error: ApiError, side: Side): string | null {
  const messages = error.issues
    .filter((issue) => issue.path === side || issue.path.startsWith(`${side}.`))
    .map((issue) => issue.message);
  return messages.length > 0 ? messages.join(' ') : null;
}

export function StudioPage() {
  const location = useAppLocation();
  const [base, setBase] = useState<SpecDraft>(EMPTY_BASE);
  const [head, setHead] = useState<SpecDraft>(EMPTY_HEAD);
  const [baseError, setBaseError] = useState<string | null>(null);
  const [headError, setHeadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dragging, setDragging] = useState<Side | null>(null);
  const [sampleLoaded, setSampleLoaded] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const baseFileRef = useRef<HTMLInputElement>(null);
  const headFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sample = new URLSearchParams(location.search).get('sample');
    if (sample === '1') {
      setBase({ name: DEMO_FILES.baseName, content: DEMO_BASE_SPEC });
      setHead({ name: DEMO_FILES.headName, content: DEMO_HEAD_SPEC });
      setBaseError(null);
      setHeadError(null);
      setFormError(null);
      setSampleLoaded(true);
    }
  }, [location.search]);

  const clearErrors = (): void => {
    setFormError(null);
  };

  const setSideError = (side: Side, message: string | null): void => {
    if (side === 'base') setBaseError(message);
    else setHeadError(message);
  };

  const loadSample = (): void => {
    setBase({ name: DEMO_FILES.baseName, content: DEMO_BASE_SPEC });
    setHead({ name: DEMO_FILES.headName, content: DEMO_HEAD_SPEC });
    setBaseError(null);
    setHeadError(null);
    setFormError(null);
    setSampleLoaded(true);
  };

  const clearAll = (): void => {
    setBase(EMPTY_BASE);
    setHead(EMPTY_HEAD);
    setBaseError(null);
    setHeadError(null);
    setFormError(null);
    setSampleLoaded(false);
  };

  const updateSide = (side: Side, patch: Partial<SpecDraft>): void => {
    if (side === 'base') setBase((current) => ({ ...current, ...patch }));
    else setHead((current) => ({ ...current, ...patch }));
    setSideError(side, null);
    setFormError(null);
    setSampleLoaded(false);
  };

  const handleFile = async (side: Side, file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      assertUploadSize(file.size, file.name);
      const content = await file.text();
      if (content.trim() === '') {
        throw new UploadValidationError(
          'EMPTY_FILE',
          `'${file.name}' contains no spec text. Choose a non-empty YAML or JSON file.`,
        );
      }
      const safeName = file.name.trim().slice(0, 160) || (side === 'base' ? 'base.yaml' : 'head.yaml');
      updateSide(side, { name: safeName, content });
    } catch (error) {
      const message =
        error instanceof UploadValidationError
          ? error.message
          : `Could not read '${file.name}'. Choose a UTF-8 YAML or JSON file.`;
      setSideError(side, message);
    }
  };

  const dragHandlers = (side: Side) => ({
    onDragOver: (event: DragEvent<HTMLDivElement>): void => {
      if (Array.from(event.dataTransfer.types).includes('Files')) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setDragging(side);
      }
    },
    onDragLeave: (event: DragEvent<HTMLDivElement>): void => {
      const next = event.relatedTarget;
      if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
        setDragging((current) => (current === side ? null : current));
      }
    },
    onDrop: (event: DragEvent<HTMLDivElement>): void => {
      event.preventDefault();
      setDragging(null);
      void handleFile(side, event.dataTransfer.files?.[0]);
    },
  });

  const validate = (): boolean => {
    let valid = true;
    for (const side of ['base', 'head'] as const) {
      const draft = side === 'base' ? base : head;
      const label = side === 'base' ? 'base' : 'head';
      if (draft.name.trim() === '') {
        setSideError(side, `Give the ${label} spec a file name, such as ${label}.yaml.`);
        valid = false;
      } else if (draft.content.trim() === '') {
        setSideError(side, `Add the ${label} spec first: paste YAML or JSON, or choose a file.`);
        valid = false;
      } else {
        try {
          assertUploadSize(byteLength(draft.content), draft.name);
        } catch (error) {
          setSideError(
            side,
            error instanceof UploadValidationError ? error.message : `The ${label} spec is too large.`,
          );
          valid = false;
        }
      }
    }
    return valid;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      const review = await createReview({
        base: { name: base.name.trim(), content: base.content },
        head: { name: head.name.trim(), content: head.content },
      });
      navigate(`/reviews/${review.id}`);
    } catch (error) {
      if (error instanceof ApiError) {
        const nextBaseError = errorForSide(error, 'base');
        const nextHeadError = errorForSide(error, 'head');
        if (nextBaseError) setBaseError(nextBaseError);
        if (nextHeadError) setHeadError(nextHeadError);
        if (!nextBaseError && !nextHeadError) setFormError(error.message);
        else if (error.code === 'INVALID_SPEC') setFormError(error.message);
      } else {
        setFormError('Something unexpected went wrong while running the review. Try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormKeyDown = (event: KeyboardEvent<HTMLFormElement>): void => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  };

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <h1>Contract studio</h1>
          <p>
            Load two versions of an OpenAPI contract. SpecJury cross-examines the change, returns a verdict, and saves
            the review to your local history.
          </p>
        </div>
        <Link to="/reviews" className="btn btn--ghost btn--small page-head__action">
          <History size={15} strokeWidth={2.2} aria-hidden />
          Review history
        </Link>
      </div>

      {sampleLoaded ? (
        <div className="notice notice--sample" role="status">
          <FlaskConical size={18} strokeWidth={2.2} aria-hidden className="notice__icon" />
          <p>
            <strong>Sample case loaded.</strong> Ledgerline API 1.4.2 → proposed 1.5.0. Run the review to see a major
            verdict and every finding behind it.
          </p>
          <button
            type="button"
            className="icon-button"
            aria-label="Dismiss sample notice"
            onClick={() => setSampleLoaded(false)}
          >
            <X size={16} strokeWidth={2.3} aria-hidden />
          </button>
        </div>
      ) : null}

      {formError ? (
        <div className="error-banner" role="alert">
          <AlertCircle size={18} strokeWidth={2.3} aria-hidden />
          <p>{formError}</p>
        </div>
      ) : null}

      <form
        ref={formRef}
        className="studio-form"
        onSubmit={(event) => void handleSubmit(event)}
        onKeyDown={handleFormKeyDown}
        aria-busy={submitting}
        noValidate
      >
        <div className="studio-grid">
          <SpecPanel
            side="base"
            title="Base spec"
            caption="What consumers build against today"
            value={base}
            error={baseError}
            disabled={submitting}
            dragging={dragging === 'base'}
            placeholder={PLACEHOLDER}
            fileInputRef={baseFileRef}
            onNameChange={(name) => updateSide('base', { name })}
            onContentChange={(content) => updateSide('base', { content })}
            onFile={(file) => void handleFile('base', file)}
            {...dragHandlers('base')}
          />
          <SpecPanel
            side="head"
            title="Head spec"
            caption="What you propose to ship next"
            value={head}
            error={headError}
            disabled={submitting}
            dragging={dragging === 'head'}
            placeholder={PLACEHOLDER}
            fileInputRef={headFileRef}
            onNameChange={(name) => updateSide('head', { name })}
            onContentChange={(content) => updateSide('head', { content })}
            onFile={(file) => void handleFile('head', file)}
            {...dragHandlers('head')}
          />
        </div>

        <div className="studio-actions">
          <div className="studio-actions__tools">
            <button type="button" className="btn btn--ghost btn--small" onClick={loadSample} disabled={submitting}>
              <FlaskConical size={15} strokeWidth={2.2} aria-hidden />
              Load sample case
            </button>
            <button type="button" className="btn btn--quiet btn--small" onClick={clearAll} disabled={submitting}>
              <Eraser size={15} strokeWidth={2.2} aria-hidden />
              Clear
            </button>
          </div>
          <div className="studio-actions__submit">
            <span className="studio-actions__hint">
              <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd>
            </span>
            <button type="submit" className="btn btn--primary btn--lg" disabled={submitting}>
              {submitting ? (
                <LoaderCircle size={18} strokeWidth={2.4} aria-hidden className="spin" />
              ) : (
                <Gavel size={18} strokeWidth={2.3} aria-hidden />
              )}
              {submitting ? 'Cross-examining…' : 'Cross-examine specs'}
            </button>
          </div>
        </div>
      </form>

      <p className="studio-footnote">
        <Lock size={14} strokeWidth={2.2} aria-hidden />
        Reviews are saved to this local SpecJury instance only. Nothing is uploaded to a third party.
      </p>
    </div>
  );
}
