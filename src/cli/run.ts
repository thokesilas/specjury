import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compareSpecs } from '../core/diff';
import { SpecError } from '../core/errors';
import { formatReviewJson, formatReviewMarkdown, formatReviewText } from '../core/format';
import { parseSpec } from '../core/parse';
import type { ParsedSpec, ReviewResult } from '../core/types';

export const CLI_VERSION = '1.0.0';

export interface CliIo {
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  cwd?: string;
}

type OutputFormat = 'text' | 'markdown' | 'json';
type FailOn = 'breaking' | 'never';

interface CheckOptions {
  base: string;
  head: string;
  format: OutputFormat;
  output: string | null;
  failOn: FailOn;
}

const HELP = `SpecJury — cross-examine API contract changes.

Usage:
  specjury check <base> <head> [options]
  specjury --help
  specjury --version

Commands:
  check    Compare two OpenAPI 3.0/3.1 specs and return a SemVer verdict

Check options:
  --format <text|markdown|json>   Report format (default: text)
  --output <file>                 Write the report to a file instead of stdout
  --fail-on <breaking|never>      Exit 1 when breaking changes exist (default: breaking)
  -h, --help                      Show help
  -v, --version                   Show version

Exit codes:
  0  no policy failure
  1  breaking changes found with --fail-on breaking
  2  usage, file, or spec error

Examples:
  specjury check openapi-v1.yaml openapi-v2.yaml
  specjury check base.json head.yaml --format markdown --output report.md
  specjury check base.yaml head.yaml --format json --fail-on never

Created by Thoke Silas Nchabeleng · © 2026 Thoke Silas Nchabeleng
`;

function parseCheckArgs(args: string[]): { ok: true; options: CheckOptions } | { ok: false; error: string } {
  let format: OutputFormat = 'text';
  let output: string | null = null;
  let failOn: FailOn = 'breaking';
  const positionals: string[] = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] as string;
    if (arg === '--') {
      positionals.push(...args.slice(index + 1));
      break;
    }
    if (!arg.startsWith('--')) {
      if (arg.startsWith('-') && arg.length > 1) return { ok: false, error: `Unknown option '${arg}'.` };
      positionals.push(arg);
      continue;
    }

    const equals = arg.indexOf('=');
    const name = equals >= 0 ? arg.slice(0, equals) : arg;
    const inlineValue = equals >= 0 ? arg.slice(equals + 1) : undefined;

    const takeValue = (): string | null => {
      if (inlineValue !== undefined) return inlineValue;
      const next = args[index + 1];
      if (next === undefined || next.startsWith('--')) return null;
      index += 1;
      return next;
    };

    if (name === '--format') {
      const value = takeValue();
      if (value === null) return { ok: false, error: '--format requires a value: text, markdown, or json.' };
      if (value !== 'text' && value !== 'markdown' && value !== 'json') {
        return { ok: false, error: `--format must be text, markdown, or json (received '${value}').` };
      }
      format = value;
    } else if (name === '--output') {
      const value = takeValue();
      if (value === null || value.trim() === '') return { ok: false, error: '--output requires a file path.' };
      output = value;
    } else if (name === '--fail-on') {
      const value = takeValue();
      if (value === null) return { ok: false, error: '--fail-on requires a value: breaking or never.' };
      if (value !== 'breaking' && value !== 'never') {
        return { ok: false, error: `--fail-on must be breaking or never (received '${value}').` };
      }
      failOn = value;
    } else {
      return { ok: false, error: `Unknown option '${name}'.` };
    }
  }

  if (positionals.length !== 2) {
    return {
      ok: false,
      error:
        positionals.length < 2
          ? 'check requires both a base and head spec path.'
          : `check accepts exactly two spec paths (received ${positionals.length}).`,
    };
  }

  return {
    ok: true,
    options: { base: positionals[0] as string, head: positionals[1] as string, format, output, failOn },
  };
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message.replace(/\s+/g, ' ').trim();
  return String(error);
}

function describeSpecError(error: SpecError): string {
  if (error.line === undefined) return error.message;
  const column = error.column === undefined ? '' : `, column ${error.column}`;
  return `Line ${error.line}${column}: ${error.message}`;
}

function renderReport(result: ReviewResult, format: OutputFormat): string {
  if (format === 'json') return formatReviewJson(result);
  if (format === 'markdown') return formatReviewMarkdown(result);
  return formatReviewText(result);
}

function withTrailingNewline(text: string): string {
  return text.endsWith('\n') ? text : `${text}\n`;
}

export function runCli(argv: string[], io: CliIo = {}): number {
  const stdout = io.stdout ?? ((text: string) => process.stdout.write(text));
  const stderr = io.stderr ?? ((text: string) => process.stderr.write(text));
  const cwd = io.cwd ?? process.cwd();

  const command = argv[0];
  if (command === undefined || command === '--help' || command === '-h' || command === 'help') {
    stdout(HELP);
    return 0;
  }
  if (command === '--version' || command === '-v' || command === 'version') {
    stdout(`specjury ${CLI_VERSION}\n`);
    return 0;
  }
  if (command !== 'check') {
    stderr(`Unknown command '${command}'. Run 'specjury --help' for usage.\n`);
    return 2;
  }

  const rest = argv.slice(1);
  if (rest.includes('--help') || rest.includes('-h')) {
    stdout(HELP);
    return 0;
  }

  const parsed = parseCheckArgs(rest);
  if (!parsed.ok) {
    stderr(`${parsed.error}\n`);
    return 2;
  }
  const options = parsed.options;

  const specs: Partial<Record<'base' | 'head', ParsedSpec>> = {};
  for (const side of ['base', 'head'] as const) {
    const filePath = side === 'base' ? options.base : options.head;
    let content: string;
    try {
      content = readFileSync(resolve(cwd, filePath), 'utf8');
    } catch (error) {
      stderr(`Could not read ${side} spec '${filePath}': ${describeError(error)}\n`);
      return 2;
    }
    try {
      specs[side] = parseSpec(content);
    } catch (error) {
      if (error instanceof SpecError) {
        stderr(`The ${side} spec '${filePath}' is not a valid OpenAPI spec: ${describeSpecError(error)}\n`);
      } else {
        stderr(`The ${side} spec '${filePath}' could not be read as OpenAPI: ${describeError(error)}\n`);
      }
      return 2;
    }
  }

  const result = compareSpecs(specs.base as ParsedSpec, specs.head as ParsedSpec);
  const report = withTrailingNewline(renderReport(result, options.format));

  if (options.output !== null) {
    try {
      writeFileSync(resolve(cwd, options.output), report, 'utf8');
    } catch (error) {
      stderr(`Could not write report to '${options.output}': ${describeError(error)}\n`);
      return 2;
    }
    stdout(`Report written to ${options.output}\n`);
  } else {
    stdout(report);
  }

  if (options.failOn === 'breaking' && result.counts.breaking > 0) return 1;
  return 0;
}
