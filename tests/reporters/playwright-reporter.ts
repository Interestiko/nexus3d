import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';

interface BrowserReportTest {
  readonly file: string;
  readonly title: string;
  readonly fullTitle: string;
  readonly status: string;
  readonly expectedStatus: string;
  readonly durationMs: number;
  readonly retries: number;
  readonly errors: readonly string[];
}

function displayPath(root: string, file: string): string {
  const rel = relative(root, resolve(root, file));
  return rel.split('\\').join('/');
}

function errorText(error: unknown): string {
  if (error !== null && typeof error === 'object') {
    const record = error as { message?: unknown; value?: unknown };
    if (typeof record.message === 'string' && record.message.length > 0) return record.message;
    if (typeof record.value === 'string' && record.value.length > 0) return record.value;
  }
  return String(error);
}

/** Writes a structured JSON report of every Playwright test run to test-results/browser-report.json. */
export default class NexusBrowserReporter implements Reporter {
  private startedAt = Date.now();
  private config: FullConfig | null = null;
  private readonly tests: BrowserReportTest[] = [];

  onBegin(config: FullConfig, _suite: Suite): void {
    this.startedAt = Date.now();
    this.config = config;
    this.tests.length = 0;
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const location = test.location;
    const root = this.config?.rootDir ?? process.cwd();
    this.tests.push({
      file: displayPath(root, location.file),
      title: test.title,
      fullTitle: test.titlePath().join(' > '),
      status: result.status,
      expectedStatus: test.expectedStatus,
      durationMs: Math.round(result.duration),
      retries: result.retry,
      errors: result.errors.map(errorText),
    });
  }

  onEnd(result: FullResult): void {
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    let flaky = 0;
    for (const test of this.tests) {
      if (test.status === 'passed') {
        passed += 1;
        if (test.retries > 0) flaky += 1;
      } else if (test.status === 'failed' || test.status === 'timedOut' || test.status === 'interrupted') {
        failed += 1;
      } else {
        skipped += 1;
      }
    }
    const report = {
      schemaVersion: '1.0',
      tool: '@playwright/test',
      generatedAt: new Date(this.startedAt).toISOString(),
      durationMs: Date.now() - this.startedAt,
      status: result.status,
      environment: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        browserProjects: (this.config?.projects ?? [])
          .map((project) => project.name)
          .filter((name) => name.length > 0),
      },
      summary: { total: this.tests.length, passed, failed, skipped, flaky },
      tests: this.tests,
    };
    const target = resolve(process.cwd(), 'test-results', 'browser-report.json');
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }
}
