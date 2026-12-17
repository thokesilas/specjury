import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  FlaskConical,
  LoaderCircle,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ReviewSummary, VerdictLevel } from '../../core/types';
import { VerdictPill } from '../components/Badges';
import { FilterChip } from '../components/FilterChip';
import { countLabel, formatDate } from '../lib/files';
import { VERDICT_LEVELS, VERDICT_WORD } from '../lib/labels';
import { listReviews } from '../lib/api';
import { Link } from '../lib/router';

type Filter = 'all' | VerdictLevel;

const FILTERS: readonly Filter[] = ['all', ...VERDICT_LEVELS];

function countSummary(review: ReviewSummary): string {
  if (review.counts.total === 0) return 'No findings';
  const parts: string[] = [];
  if (review.counts.breaking > 0) parts.push(`${review.counts.breaking} breaking`);
  if (review.counts.risky > 0) parts.push(`${review.counts.risky} to review`);
  if (review.counts.compatible > 0) parts.push(`${review.counts.compatible} compatible`);
  if (review.counts.docs > 0) parts.push(`${review.counts.docs} docs`);
  return parts.join(' · ');
}

export function ReviewsPage() {
  const [reviews, setReviews] = useState<ReviewSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    let active = true;
    setReviews(null);
    setError(null);
    listReviews()
      .then((data) => {
        if (active) setReviews(data);
      })
      .catch((caught: unknown) => {
        if (active) {
          setError(caught instanceof Error ? caught.message : 'Could not load review history.');
        }
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const filterCounts = useMemo(() => {
    const counts: Record<Filter, number> = { all: reviews?.length ?? 0, major: 0, minor: 0, patch: 0, none: 0 };
    for (const review of reviews ?? []) counts[review.verdict] += 1;
    return counts;
  }, [reviews]);

  const filtered = useMemo(() => {
    if (!reviews) return [];
    return filter === 'all' ? reviews : reviews.filter((review) => review.verdict === filter);
  }, [reviews, filter]);

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <h1>Review history</h1>
          <p>Every verdict saved by this local SpecJury instance, newest first. Stored in SQLite on this machine.</p>
        </div>
        <Link to="/studio" className="btn btn--primary page-head__action">
          <Plus size={17} strokeWidth={2.5} aria-hidden />
          New review
        </Link>
      </div>

      {reviews === null && !error ? (
        <div aria-busy="true">
          <p className="loading-label" role="status">
            <LoaderCircle size={17} strokeWidth={2.3} aria-hidden className="spin" />
            Loading review history…
          </p>
          <div className="review-list" aria-hidden="true">
            {[0, 1, 2].map((item) => (
              <div key={item} className="review-row review-row--skeleton">
                <span className="skeleton skeleton--pill" />
                <div className="review-row__main">
                  <span className="skeleton skeleton--title" />
                  <span className="skeleton skeleton--line" />
                </div>
                <span className="skeleton skeleton--short" />
                <span className="skeleton skeleton--short" />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="panel panel--error" role="alert">
          <span className="panel__icon" aria-hidden="true">
            <AlertTriangle size={22} strokeWidth={2.1} />
          </span>
          <h2>Could not load review history</h2>
          <p>{error}</p>
          <button type="button" className="btn btn--ghost" onClick={() => setReloadKey((value) => value + 1)}>
            <RefreshCw size={15} strokeWidth={2.3} aria-hidden />
            Try again
          </button>
        </div>
      ) : null}

      {reviews !== null && reviews.length === 0 ? (
        <div className="panel panel--empty">
          <span className="panel__icon" aria-hidden="true">
            <FlaskConical size={23} strokeWidth={2} />
          </span>
          <h2>No reviews on the docket yet.</h2>
          <p>
            Run a contract review or load the sample case to see how a verdict reads. Each review you run is kept here
            until you delete it.
          </p>
          <div className="panel__actions">
            <Link to="/studio" className="btn btn--primary">
              Open the studio
              <ArrowRight size={17} strokeWidth={2.4} aria-hidden />
            </Link>
            <Link to="/studio?sample=1" className="btn btn--ghost">
              <FlaskConical size={15} strokeWidth={2.2} aria-hidden />
              Try the sample case
            </Link>
          </div>
        </div>
      ) : null}

      {reviews !== null && reviews.length > 0 ? (
        <>
          <div className="filter-bar" role="group" aria-label="Filter reviews by verdict">
            {FILTERS.map((item) => (
              <FilterChip
                key={item}
                label={item === 'all' ? 'All' : VERDICT_WORD[item]}
                count={filterCounts[item]}
                active={filter === item}
                onClick={() => setFilter(item)}
              />
            ))}
            <span className="filter-bar__summary">
              {countLabel(reviews.length, 'saved review')} on this machine
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="panel panel--empty panel--compact">
              <h2>No {filter === 'all' ? '' : `${VERDICT_WORD[filter].toLowerCase()} `}reviews in this view.</h2>
              <p>Choose another verdict filter to see the rest of your history.</p>
              <button type="button" className="btn btn--ghost" onClick={() => setFilter('all')}>
                Show all reviews
              </button>
            </div>
          ) : (
            <div className="review-list">
              {filtered.map((review) => (
                <Link key={review.id} to={`/reviews/${review.id}`} className="review-row">
                  <div className="review-row__verdict">
                    <VerdictPill level={review.verdict} wordOnly />
                    <span className="review-row__verdict-label">{review.verdictLabel}</span>
                  </div>
                  <div className="review-row__main">
                    <h2>{review.title}</h2>
                    <p className="review-row__files mono">
                      <span>{review.baseName}</span>
                      <ArrowRight size={13} strokeWidth={2.3} aria-hidden />
                      <span>{review.headName}</span>
                    </p>
                  </div>
                  <p className="review-row__counts">{countSummary(review)}</p>
                  <div className="review-row__meta">
                    <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
                    <span className="mono">
                      {review.verdict === 'none'
                        ? 'no bump'
                        : review.suggestedVersion
                          ? `→ ${review.suggestedVersion}`
                          : 'no SemVer suggestion'}
                    </span>
                  </div>
                  <ChevronRight size={18} strokeWidth={2.2} aria-hidden className="review-row__chevron" />
                </Link>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
