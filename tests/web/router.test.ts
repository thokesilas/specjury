import { describe, expect, it } from 'vitest';
import { decodeHashTarget, matchRoute } from '../../src/web/lib/router';

describe('decodeHashTarget', () => {
  it('returns null when there is no hash target', () => {
    expect(decodeHashTarget('')).toBeNull();
    expect(decodeHashTarget('#')).toBeNull();
  });

  it('decodes valid percent-encoded targets', () => {
    expect(decodeHashTarget('#coverage')).toBe('coverage');
    expect(decodeHashTarget('#security%20notes')).toBe('security notes');
  });

  it('falls back to the raw hash instead of throwing on malformed encoding', () => {
    expect(() => decodeHashTarget('#100%')).not.toThrow();
    expect(decodeHashTarget('#100%')).toBe('100%');
    expect(decodeHashTarget('#%E0%A4%A')).toBe('%E0%A4%A');
  });
});

describe('matchRoute', () => {
  it('matches known routes and one review id segment', () => {
    expect(matchRoute('/')).toEqual({ name: 'home' });
    expect(matchRoute('/studio/')).toEqual({ name: 'studio' });
    expect(matchRoute('/reviews')).toEqual({ name: 'reviews' });
    expect(matchRoute('/reviews/abc-123')).toEqual({ name: 'review', id: 'abc-123' });
    expect(matchRoute('/reviews/a%20b')).toEqual({ name: 'review', id: 'a b' });
    expect(matchRoute('/docs')).toEqual({ name: 'docs' });
    expect(matchRoute('/reviews/a/extra')).toEqual({ name: 'not-found' });
    expect(matchRoute('/reviews/%E0%A4%A')).toEqual({ name: 'not-found' });
  });
});
