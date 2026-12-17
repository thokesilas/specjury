import { CornerDownRight } from 'lucide-react';
import type { Finding } from '../../core/types';
import { SeverityBadge } from './Badges';

export function FindingCard({ finding }: { finding: Finding }) {
  const hasBefore = finding.before !== undefined;
  const hasAfter = finding.after !== undefined;

  return (
    <article className={`finding-card finding-card--${finding.impact}`} aria-labelledby={`${finding.id}-title`}>
      <div className="finding-card__head">
        <div className="finding-card__meta">
          <SeverityBadge impact={finding.impact} />
          <span className="finding-card__id mono">{finding.id}</span>
          <span className="finding-card__rule mono">{finding.ruleId}</span>
        </div>
        <h3 id={`${finding.id}-title`} className="finding-card__title">
          {finding.title}
        </h3>
        <p className="finding-card__where mono">{finding.location}</p>
      </div>

      <p className="finding-card__detail">{finding.detail}</p>

      {hasBefore || hasAfter ? (
        <div className="finding-card__diff">
          {hasBefore ? (
            <div className="finding-card__value">
              <span className="finding-card__value-label">Before</span>
              <code>{finding.before}</code>
            </div>
          ) : null}
          {hasAfter ? (
            <div className="finding-card__value finding-card__value--after">
              <span className="finding-card__value-label">After</span>
              <code>{finding.after}</code>
            </div>
          ) : null}
        </div>
      ) : null}

      {finding.migration ? (
        <div className="finding-card__migration">
          <CornerDownRight size={17} strokeWidth={2.2} aria-hidden className="finding-card__migration-icon" />
          <div>
            <span className="finding-card__migration-label">Migration</span>
            <p>{finding.migration}</p>
          </div>
        </div>
      ) : null}
    </article>
  );
}
