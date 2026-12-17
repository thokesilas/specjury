import { CircleAlert, CircleCheck, FileText, SearchCheck, type LucideIcon } from 'lucide-react';
import type { Impact, VerdictLevel } from '../../core/types';
import { IMPACT_LABEL, VERDICT_WORD } from '../lib/labels';

const IMPACT_ICON: Record<Impact, LucideIcon> = {
  breaking: CircleAlert,
  risky: SearchCheck,
  compatible: CircleCheck,
  docs: FileText,
};

export function SeverityBadge({ impact }: { impact: Impact }) {
  const Icon = IMPACT_ICON[impact];
  return (
    <span className={`badge badge--${impact}`}>
      <Icon size={12} strokeWidth={2.4} aria-hidden />
      {IMPACT_LABEL[impact]}
    </span>
  );
}

export function VerdictPill({
  level,
  label,
  wordOnly = false,
}: {
  level: VerdictLevel;
  label?: string;
  wordOnly?: boolean;
}) {
  return (
    <span className={`verdict-pill verdict-pill--${level}`}>
      {wordOnly ? VERDICT_WORD[level] : (label ?? VERDICT_WORD[level])}
    </span>
  );
}
