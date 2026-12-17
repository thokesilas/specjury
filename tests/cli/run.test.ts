import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runCli } from '../../src/cli/run';

const fixtures = resolve(process.cwd(), 'tests/fixtures');
const demoBase = join(fixtures, 'demo-base.yaml');
const demoHead = join(fixtures, 'demo-head.yaml');

let dir: string;

function capture(argv: string[]): { code: number; stdout: string; stderr: string } {
  let stdout = '';
  let stderr = '';
  const code = runCli(argv, {
    cwd: dir,
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  });
  return { code, stdout, stderr };
}

function writeJson(name: string, value: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(value), 'utf8');
  return name;
}

function op(summary = 'Thing') {
  return { summary, responses: { '200': { description: 'OK' } } };
}

function spec(paths: Record<string, unknown>) {
  return { openapi: '3.0.3', info: { title: 'CLI API', version: '1.2.3' }, paths };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'specjury-cli-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('runCli help and version', () => {
  it('prints help with no arguments and exits 0', () => {
    const result = capture([]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Usage:');
    expect(result.stdout).toContain('specjury check <base> <head>');
    expect(result.stdout).toContain('--fail-on');
    expect(result.stderr).toBe('');
  });

  it('supports --help and --version', () => {
    const help = capture(['check', '--help']);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain('Usage:');
    const version = capture(['--version']);
    expect(version.code).toBe(0);
    expect(version.stdout.trim()).toBe('specjury 1.0.0');
  });
});

describe('check exit codes and formats', () => {
  it('fails with exit 1 on breaking changes by default', () => {
    const result = capture(['check', demoBase, demoHead]);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('Verdict: MAJOR — Major release required');
    expect(result.stdout).toContain('12 breaking, 4 risky, 10 compatible, 3 docs (29 findings)');
    expect(result.stdout).toContain('Suggested bump: 1.4.2 -> 2.0.0 (head proposes 1.5.0)');
    expect(result.stdout).toContain('[BREAKING] F-001 Removed DELETE /invoices/{invoiceId}');
  });

  it('passes with --fail-on never even when breaking changes exist', () => {
    const result = capture(['check', demoBase, demoHead, '--fail-on', 'never']);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Verdict: MAJOR');
  });

  it('passes on compatible-only changes and reports a minor verdict', () => {
    const base = writeJson('base.json', spec({ '/a': { get: op() } }));
    const head = writeJson('head.json', spec({ '/a': { get: op() }, '/b': { get: op() } }));
    const result = capture(['check', base, head]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Verdict: MINOR — Minor release recommended');
    expect(result.stdout).toContain('Suggested bump: 1.2.3 -> 1.3.0 (head proposes 1.2.3)');
  });

  it('passes on risky-only changes at the default gate and reports a patch', () => {
    const base = writeJson('base.json', spec({ '/a': { get: op() } }));
    const head = writeJson('head.json', spec({ '/a': { get: { responses: { '200': { description: 'OK' }, '429': { description: 'Slow down' } } } } }));
    const result = capture(['check', base, head]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Verdict: PATCH — Patch release recommended');
    expect(result.stdout).toContain('[NEEDS REVIEW]');
  });

  it('emits parseable JSON with no banner', () => {
    const result = capture(['check', demoBase, demoHead, '--format', 'json', '--fail-on', 'never']);
    expect(result.code).toBe(0);
    expect(result.stdout.trimStart().startsWith('{')).toBe(true);
    const parsed = JSON.parse(result.stdout) as { verdict: { level: string }; findings: unknown[] };
    expect(parsed.verdict.level).toBe('major');
    expect(parsed.findings).toHaveLength(29);
  });

  it('supports --format=value and writes Markdown reports to --output', () => {
    const result = capture([
      'check',
      demoBase,
      demoHead,
      '--format=markdown',
      '--output=report.md',
      '--fail-on=never',
    ]);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('Report written to report.md');
    const written = readFileSync(join(dir, 'report.md'), 'utf8');
    expect(written).toContain('# SpecJury review — Ledgerline API');
    expect(written).toContain('## Breaking changes (12)');
    expect(written.endsWith('\n')).toBe(true);
  });

  it('accepts options before positionals', () => {
    const result = capture(['check', '--format', 'json', '--fail-on', 'never', demoBase, demoHead]);
    expect(result.code).toBe(0);
    expect((JSON.parse(result.stdout) as { verdict: { suggestedVersion: string } }).verdict.suggestedVersion).toBe('2.0.0');
  });

  it('prints a clean review with exit 0', () => {
    const base = writeJson('base.json', spec({ '/a': { get: op() } }));
    const head = writeJson('head.json', spec({ '/a': { get: op() } }));
    const result = capture(['check', base, head]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Verdict: NONE — No contract changes');
    expect(result.stdout).toContain('No findings. The two contracts match.');
  });
});

describe('CLI errors', () => {
  it('exits 2 when a file is missing or unreadable', () => {
    const result = capture(['check', 'missing-base.yaml', demoHead]);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain("Could not read base spec 'missing-base.yaml'");
  });

  it('exits 2 with line details when a spec is invalid', () => {
    writeFileSync(join(dir, 'bad.yaml'), 'openapi: 3.0.3\ninfo: [oops\n', 'utf8');
    const result = capture(['check', demoBase, 'bad.yaml']);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain("head spec 'bad.yaml' is not a valid OpenAPI spec");
    expect(result.stderr).toMatch(/Line \d+/);
  });

  it('exits 2 for Swagger 2.0 documents with conversion guidance', () => {
    writeFileSync(join(dir, 'swagger.yaml'), 'swagger: "2.0"\ninfo: { title: Old, version: 1 }\npaths: {}', 'utf8');
    const result = capture(['check', 'swagger.yaml', demoHead]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('Swagger 2.0 is not supported');
  });

  it('exits 2 for unknown commands, missing arguments, and bad options', () => {
    expect(capture(['frobnicate']).code).toBe(2);
    expect(capture(['frobnicate']).stderr).toMatch(/Unknown command/);
    expect(capture(['check', demoBase]).code).toBe(2);
    expect(capture(['check', demoBase]).stderr).toMatch(/base and head/);
    expect(capture(['check', demoBase, demoHead, 'extra']).code).toBe(2);
    expect(capture(['check', demoBase, demoHead, '--bogus']).code).toBe(2);
    expect(capture(['check', demoBase, demoHead, '--format']).code).toBe(2);
    expect(capture(['check', demoBase, demoHead, '--format', 'xml']).stderr).toMatch(/--format/);
    expect(capture(['check', demoBase, demoHead, '--fail-on', 'sometimes']).stderr).toMatch(/--fail-on/);
    expect(capture(['check', demoBase, demoHead, '--output']).stderr).toMatch(/--output/);
  });

  it('exits 2 when the output file cannot be written', () => {
    const result = capture([
      'check',
      demoBase,
      demoHead,
      '--format',
      'json',
      '--output',
      'missing-folder/report.json',
    ]);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain("Could not write report to 'missing-folder/report.json'");
    expect(result.stderr).not.toContain('Verdict');
  });
});
