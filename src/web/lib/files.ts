export const MAX_CLIENT_SPEC_BYTES = 1024 * 1024;

export type UploadValidationCode = 'EMPTY_FILE' | 'FILE_TOO_LARGE';

export class UploadValidationError extends Error {
  readonly code: UploadValidationCode;

  constructor(code: UploadValidationCode, message: string) {
    super(message);
    this.name = 'UploadValidationError';
    this.code = code;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

export function assertUploadSize(
  bytes: number,
  name: string,
  maxBytes: number = MAX_CLIENT_SPEC_BYTES,
): void {
  const label = name.trim() || 'file';
  if (bytes <= 0) {
    throw new UploadValidationError('EMPTY_FILE', `'${label}' is empty. Choose a file that contains an OpenAPI spec.`);
  }
  if (bytes > maxBytes) {
    throw new UploadValidationError(
      'FILE_TOO_LARGE',
      `'${label}' is ${formatBytes(bytes)} (${bytes.toLocaleString('en-US')} bytes). Each spec must be ${formatBytes(maxBytes)} (${maxBytes.toLocaleString('en-US')} bytes) or smaller.`,
    );
  }
}

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function formatDate(iso: string, locale?: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    }).format(date);
  } catch {
    return 'Unknown date';
  }
}

export function countLabel(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}
