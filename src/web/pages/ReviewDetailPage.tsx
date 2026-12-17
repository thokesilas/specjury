import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Download,
  FileText,
  LoaderCircle,
  Minus,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatReviewMarkdown } from '../../core/format';
import type { Finding, Impact, ReviewResult, SavedReview } from '../../core/types';
import { FilterChip } from '../components/FilterChip';
import { FindingCard } from '../components/FindingCard';
import { CopyButton } from '../components/CopyButton';
import { VerdictPanel } from '../components/VerdictPanel';
import { ApiError, deleteReview, getReview, reportUrl } from '../lib/api';
import { formatDate } from '../lib/files';
import { IMPACT_LABEL, IMPACT_ORDER } from '../lib/labels';
import { Link, navigate } from '../lib/router';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; notFound: boolean; message: string }
  | { status: 'ready'; review: SavedReview };

type FindingFilter = 'all' | Impact;

function caseRef(id: string): string {
  return `SJ-${id.slice(0, 8).toUpperCase()}`;
}

function statEntries(result: ReviewResult): Array<{ impact: Impact; label: string; count: number }> {
  return [
    { impact: 'breaking', label: 'Breaking', count: result.counts.breaking },
    { impact: 'risky', label: 'Need review', count: result.counts.risky },
    { impact: 'compatible', label: 'Compatible', count: result.counts.compatible },
    { impact: 'docs', label: 'Docs', count: result.counts.docs },
  ];
}

export function ReviewDetailPage({ id }: { id: string }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState<FindingFilter>('all');
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    setFilter('all');
    setConfirming(false);
    setDeleteError(null);
    document.title = 'Loading review · SpecJury';
    getReview(id)
      .then((review) => {
        if (active) setState({ status: 'ready', review });
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 404) {
          setState({
            status: 'error',
            notFound: true,
            message: 'This review does not exist in the local history. It may have been deleted.',
          });
        } else {
          setState({
            status: 'error',
            notFound: false,
            message: caught instanceof Error ? caught.message : 'Could not load this review.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [id, reloadKey]);

  useEffect(() => {
    if (state.status === 'ready') {
      document.title = `${state.review.title} — ${state.review.verdict.toUpperCase()} review · SpecJury`;
    } else if (state.status === 'error') {
      document.title = `${state.notFound ? 'Review not found' : 'Review error'} · SpecJury`;
    }
  }, [state]);

  const review = state.status === 'ready' ? state.review : null;

  const filteredFindings = useMemo<Finding[]>(() => {
    if (!review) return [];
    if (filter === 'all') return review.result.findings;
    return review.result.findings.filter((finding) => finding.impact === filter);
  }, [review, filter]);

  const filterCount = (impact: FindingFilter): number => {
    if (!review) return 0;
    return impact === 'all' ? review.result.counts.total : review.result.counts[impact];
  };

  const handleDelete = async (): Promise<void> => {
    if (!review || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteReview(review.id);
      navigate('/reviews');
    } catch (caught) {
      setDeleting(false);
      setDeleteError(
        caught instanceof Error ? caught.message : 'Could not delete the review. Nothing was removed. Try again.',
      );
    }
  };

  if (state.status === 'loading') {
    return (
      <div className="container page">
        <Link to="/reviews" className="back-link">
          <ArrowLeft size={15} strokeWidth={2.3} aria-hidden />
          All reviews
        </Link>
        <div className="panel panel--loading" role="status" aria-live="polite">
          <LoaderCircle size={24} strokeWidth={2.2} aria-hidden className="spin" />
          <h1>Pulling the case file…</h1>
          <p>Fetching review {caseRef(id)} from the local database.</p>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="container page">
        <Link to="/reviews" className="back-link">
          <ArrowLeft size={15} strokeWidth={2.3} aria-hidden />
          All reviews
        </Link>
        <div className={`panel${state.notFound ? ' panel--empty' : ' panel--error'}`} role={state.notFound ? undefined : 'alert'}>
          <span className="panel__icon" aria-hidden="true">
            {state.notFound ? <FileText size={23} strokeWidth={2} /> : <AlertTriangle size={22} strokeWidth={2.1} />}
          </span>
          <h1>{state.notFound ? 'Review not found' : 'Could not load this review'}</h1>
          <p>{state.message}</p>
          <div className="panel__actions">
            {state.notFound ? (
              <>
                <Link to="/reviews" className="btn btn--primary">
                  Back to history
                </Link>
                <Link to="/studio" className="btn btn--ghost">
                  Open the studio
                </Link>
              </>
            ) : (
              <>
                <button type="button" className="btn btn--primary" onClick={() => setReloadKey((value) => value + 1)}>
                  <RefreshCw size={15} strokeWidth={2.3} aria-hidden />
                  Try again
                </button>
                <Link to="/reviews" className="btn btn--ghost">
                  Back to history
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  const currentReview = state.review;
  const { result } = currentReview;
  const filters: readonly FindingFilter[] = ['all', ...IMPACT_ORDER];

  return (
    <div className="container page case-page">
      <nav className="case-nav" aria-label="Breadcrumb">
        <Link to="/reviews" className="back-link">
          <ArrowLeft size={15} strokeWidth={2.3} aria-hidden />
          All reviews
        </Link>
        <span className="case-nav__ref mono">Case {caseRef(currentReview.id)}</span>
      </nav>

      <header className="case-head">
        <div className="case-head__info">
          <h1>{currentReview.title}</h1>
          <p className="case-head__files mono">
            <span>{currentReview.baseName}</span>
            <ArrowRight size={14} strokeWidth={2.3} aria-hidden />
            <span>{currentReview.headName}</span>
          </p>
          <p className="case-head__meta">
            Reviewed {formatDate(currentReview.createdAt)} · Saved locally
          </p>
          <p className="case-head__summary">{result.verdict.summary}</p>

          <dl className="case-stats" aria-label="Finding counts">
            {statEntries(result).map((entry) => (
              <div key={entry.impact} className={`case-stats__item case-stats__item--${entry.impact}`}>
                <dt>{entry.label}</dt>
                <dd className="mono">{entry.count}</dd>
              </div>
            ))}
          </dl>
        </div>
        <VerdictPanel result={result} />
      </header>

      {result.findings.length > 0 ? (
        <div className="changes-strip" aria-label="Operation changes">
          <span className="changes-strip__title">Operations</span>
          <div className="changes-strip__items">
            {result.changes.operationsAdded.map((operation) => (
              <span key={`added-${operation}`} className="change-chip change-chip--added mono">
                <Plus size={13} strokeWidth={2.5} aria-hidden />
                {operation}
              </span>
            ))}
            {result.changes.operationsRemoved.map((operation) => (
              <span key={`removed-${operation}`} className="change-chip change-chip--removed mono">
                <Minus size={13} strokeWidth={2.5} aria-hidden />
                {operation}
              </span>
            ))}
            <span className="changes-strip__note">
              {result.changes.operationsAdded.length} added · {result.changes.operationsRemoved.length} removed ·{' '}
              {result.changes.operationsChanged} changed in place
            </span>
          </div>
        </div>
      ) : null}

      <div className="detail-toolbar">
        <div className="filter-bar filter-bar--detail" role="group" aria-label="Filter findings by impact">
          {filters.map((item) => (
            <FilterChip
              key={item}
              label={item === 'all' ? 'All' : IMPACT_LABEL[item]}
              count={filterCount(item)}
              active={filter === item}
              onClick={() => setFilter(item)}
            />
          ))}
        </div>

        <div className="detail-actions">
          <CopyButton
            text={() => formatReviewMarkdown(result)}
            label="Copy Markdown"
            copiedLabel="Copied Markdown"
            className="btn btn--ghost btn--small"
          />
          <a className="btn btn--ghost btn--small" href={reportUrl(currentReview.id, 'markdown')} download>
            <Download size={15} strokeWidth={2.2} aria-hidden />
            .md
          </a>
          <a className="btn btn--ghost btn--small" href={reportUrl(currentReview.id, 'json')} download>
            <Download size={15} strokeWidth={2.2} aria-hidden />
            .json
          </a>

          {confirming ? (
            <div className="delete-confirm" role="group" aria-label="Confirm deleting this review">
              <span>Delete this review?</span>
              <button
                type="button"
                className="btn btn--danger btn--small"
                onClick={() => void handleDelete()}
                disabled={deleting}
              >
                {deleting ? (
                  <LoaderCircle size={15} strokeWidth={2.3} aria-hidden className="spin" />
                ) : (
                  <Trash2 size={15} strokeWidth={2.2} aria-hidden />
                )}
                {deleting ? 'Deleting…' : 'Delete permanently'}
              </button>
              <button
                type="button"
                className="btn btn--quiet btn--small"
                onClick={() => setConfirming(false)}
                disabled={deleting}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn--danger-ghost btn--small"
              onClick={() => {
                setDeleteError(null);
                setConfirming(true);
              }}
            >
              <Trash2 size={15} strokeWidth={2.2} aria-hidden />
              Delete
            </button>
          )}
        </div>
      </div>

      {deleteError ? (
        <div className="error-banner" role="alert">
          <AlertCircle size={18} strokeWidth={2.3} aria-hidden />
          <p>{deleteError}</p>
        </div>
      ) : null}

      <section className="findings-section" aria-labelledby="findings-title">
        <div className="findings-head">
          <h2 id="findings-title">Findings</h2>
          <span className="findings-head__count mono">
            {filteredFindings.length} of {result.findings.length}
          </span>
        </div>

        {result.findings.length === 0 ? (
          <div className="panel panel--empty">
            <span className="panel__icon" aria-hidden="true">
              <FileText size={23} strokeWidth={2} />
            </span>
            <h2>Nothing to cross-examine.</h2>
            <p>
              No contract changes were detected between these two specs. The proposed version can ship without a bump.
            </p>
            <div className="panel__actions">
              <Link to="/studio" className="btn btn--primary">
                New review
                <ArrowRight size={17} strokeWidth={2.4} aria-hidden />
              </Link>
              <Link to="/reviews" className="btn btn--ghost">
                Back to history
              </Link>
            </div>
          </div>
        ) : filteredFindings.length === 0 ? (
          <div className="panel panel--empty panel--compact">
            <h2>No {filter === 'all' ? '' : `${IMPACT_LABEL[filter].toLowerCase()} `}findings in this review.</h2>
            <p>The other findings are still worth a look before you ship.</p>
            <button type="button" className="btn btn--ghost" onClick={() => setFilter('all')}>
              Show all findings
            </button>
          </div>
        ) : (
          <div className="findings-list">
            {filteredFindings.map((finding) => (
              <FindingCard key={finding.id} finding={finding} />
            ))}
          </div>
        )}
      </section>

    </div>
  );
}
