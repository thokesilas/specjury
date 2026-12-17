import { describe, expect, it } from 'vitest';
import { suggestNextVersion } from '../../src/core/version';

describe('suggestNextVersion', () => {
  it('bumps major, minor, and patch for plain SemVer versions', () => {
    expect(suggestNextVersion('1.4.2', 'major')).toBe('2.0.0');
    expect(suggestNextVersion('1.4.2', 'minor')).toBe('1.5.0');
    expect(suggestNextVersion('1.4.2', 'patch')).toBe('1.4.3');
  });

  it('normalizes a leading v and drops prerelease metadata on major/minor', () => {
    expect(suggestNextVersion('v2.0.0-beta.1', 'major')).toBe('3.0.0');
    expect(suggestNextVersion('v2.0.0-beta.1', 'minor')).toBe('2.1.0');
    expect(suggestNextVersion('2.0.0-beta.1+build.7', 'patch')).toBe('2.0.1');
  });

  it('returns null for none and for non-SemVer versions', () => {
    expect(suggestNextVersion('1.4.2', 'none')).toBeNull();
    expect(suggestNextVersion('2026-01', 'major')).toBeNull();
    expect(suggestNextVersion('1.4', 'major')).toBeNull();
    expect(suggestNextVersion('latest', 'patch')).toBeNull();
  });
});
