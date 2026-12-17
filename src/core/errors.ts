export type SpecErrorCode =
  | 'EMPTY_SPEC'
  | 'INVALID_SYNTAX'
  | 'INVALID_ROOT'
  | 'UNSUPPORTED_VERSION'
  | 'VALIDATION'
  | 'UNSUPPORTED_REF'
  | 'DANGLING_REF'
  | 'CYCLIC_ALIAS';

export class SpecError extends Error {
  readonly code: SpecErrorCode;
  readonly line?: number;
  readonly column?: number;

  constructor(
    code: SpecErrorCode,
    message: string,
    location?: { line?: number; column?: number },
  ) {
    super(message);
    this.name = 'SpecError';
    this.code = code;
    this.line = location?.line;
    this.column = location?.column;
  }
}
