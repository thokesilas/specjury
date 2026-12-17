import { describe, expect, it } from 'vitest';
import {
  assertUploadSize,
  byteLength,
  countLabel,
  formatBytes,
  formatDate,
  UploadValidationError,
} from '../../src/web/lib/files';

describe('upload size validation', () => {
  it('accepts files within the limit', () => {
    expect(() => assertUploadSize(1, 'base.yaml', 1024)).not.toThrow();
    expect(() => assertUploadSize(1024, 'base.yaml', 1024)).not.toThrow();
  });

  it('rejects empty files with a clear message', () => {
    let caught: unknown;
    try {
      assertUploadSize(0, 'empty.yaml', 1024);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(UploadValidationError);
    expect((caught as UploadValidationError).code).toBe('EMPTY_FILE');
    expect((caught as Error).message).toMatch(/empty\.yaml.*empty/i);
  });

  it('rejects oversized files and names the limit', () => {
    let caught: unknown;
    try {
      assertUploadSize(2048, 'huge.yaml', 1024);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(UploadValidationError);
    expect((caught as UploadValidationError).code).toBe('FILE_TOO_LARGE');
    expect((caught as Error).message).toContain('huge.yaml');
    expect((caught as Error).message).toContain('2.0 KB');
    expect((caught as Error).message).toContain('1.0 KB');
  });
});

describe('formatting helpers', () => {
  it('formats byte sizes compactly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
  });

  it('counts UTF-8 bytes accurately', () => {
    expect(byteLength('hello')).toBe(5);
    expect(byteLength('café')).toBe(5);
    expect(byteLength('⚖️')).toBeGreaterThan(3);
  });

  it('formats dates and marks invalid input', () => {
    const formatted = formatDate('2026-12-17T10:05:00.000Z', 'en-US', 'UTC');
    expect(formatted).toContain('Dec 17, 2026');
    expect(formatted).toContain('10:05');
    expect(formatDate('not-a-date')).toBe('Unknown date');
  });

  it('pluralizes counts', () => {
    expect(countLabel(1, 'breaking change')).toBe('1 breaking change');
    expect(countLabel(3, 'breaking change')).toBe('3 breaking changes');
    expect(countLabel(0, 'finding')).toBe('0 findings');
  });
});
