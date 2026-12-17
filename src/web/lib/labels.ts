import type { Impact, VerdictLevel } from '../../core/types';

export const IMPACT_ORDER: readonly Impact[] = ['breaking', 'risky', 'compatible', 'docs'];

export const IMPACT_LABEL: Record<Impact, string> = {
  breaking: 'Breaking',
  risky: 'Needs review',
  compatible: 'Compatible',
  docs: 'Docs',
};

export const IMPACT_SECTION_LABEL: Record<Impact, string> = {
  breaking: 'Breaking changes',
  risky: 'Changes to review',
  compatible: 'Compatible changes',
  docs: 'Documentation changes',
};

export const IMPACT_PLURAL: Record<Impact, string> = {
  breaking: 'Breaking changes',
  risky: 'Need review',
  compatible: 'Compatible',
  docs: 'Docs',
};

export const VERDICT_WORD: Record<VerdictLevel, string> = {
  major: 'Major',
  minor: 'Minor',
  patch: 'Patch',
  none: 'None',
};

export const VERDICT_LONG: Record<VerdictLevel, string> = {
  major: 'Major release required',
  minor: 'Minor release recommended',
  patch: 'Patch release recommended',
  none: 'No contract changes',
};

export const VERDICT_LEVELS: readonly VerdictLevel[] = ['major', 'minor', 'patch', 'none'];
