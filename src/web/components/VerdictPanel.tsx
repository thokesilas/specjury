import { ArrowRight } from 'lucide-react';
import type { ReviewResult } from '../../core/types';

export function VerdictPanel({ result }: { result: ReviewResult }) {
  const { verdict } = result;
  const suggested = verdict.suggestedVersion;
  const isNone = verdict.level === 'none';
  const hasSuggestion = suggested !== null && !isNone;

  return (
    <aside className={`verdict-panel verdict-panel--${verdict.level}`} aria-label="Review verdict">
      <div className="verdict-panel__top">
        <span className="verdict-panel__kicker">Verdict</span>
        <span className="verdict-panel__case mono">
          {result.base.operationCount} → {result.head.operationCount} ops
        </span>
      </div>

      <div className={`verdict-panel__level verdict-panel__level--${verdict.level}`}>
        {verdict.level.toUpperCase()}
      </div>
      <p className="verdict-panel__label">{verdict.label}</p>

      <div className="verdict-panel__bump" aria-label="Version suggestion">
        {isNone ? (
          <>
            <span className="verdict-panel__version">{verdict.baseVersion}</span>
            <span className="verdict-panel__bump-note">No bump needed</span>
          </>
        ) : hasSuggestion ? (
          <>
            <span className="verdict-panel__version">{verdict.baseVersion}</span>
            <ArrowRight size={20} strokeWidth={2.2} aria-hidden className="verdict-panel__arrow" />
            <span className="verdict-panel__version verdict-panel__version--next">{suggested}</span>
          </>
        ) : (
          <>
            <span className="verdict-panel__version">{verdict.baseVersion}</span>
            <ArrowRight size={20} strokeWidth={2.2} aria-hidden className="verdict-panel__arrow" />
            <span className="verdict-panel__version">{verdict.proposedVersion}</span>
          </>
        )}
      </div>

      <p className="verdict-panel__caption">
        {isNone
          ? `Base ${verdict.baseVersion} · head proposes ${verdict.proposedVersion}`
          : hasSuggestion
            ? `Suggested bump · head proposes ${verdict.proposedVersion}`
            : `No SemVer suggestion for '${verdict.baseVersion}' · head proposes ${verdict.proposedVersion}`}
      </p>
      <p className="verdict-panel__summary">{verdict.summary}</p>
    </aside>
  );
}
