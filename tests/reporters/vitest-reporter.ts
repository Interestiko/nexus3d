import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Reporter, TestModule } from 'vitest/node';

interface UnitReportTest {
  readonly id: string;
  readonly file: string;
  readonly name: string;
  readonly status: 'passed' | 'failed' | 'skipped';
  readonly durationMs: number;
  readonly errors: readonly string[];
}

function errorText(error: unknown): string {
  if (error !== null && typeof error === 'object') {
    const record = error as { message?: unknown; name?: unknown };
    if (typeof record.message === 'string' && record.message.length > 0) return record.message;
    if (typeof record.name === 'string' && record.name.length > 0) return record.name;
  }
  return String(error);
}

/** Writes a structured JSON report of every Vitest run to test-results/unit-report.json. */
export default class NexusUnitReporter implements Reporter {
  private startedAt = Date.now();

  onTestRunEnd(
    testModules: ReadonlyArray<TestModule>,
    unhandledErrors: ReadonlyArray<unknown>,
    reason: string,
  ): void {
    const tests: UnitReportTest[] = [];
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    for (const testModule of testModules) {
      for (const testCase of testModule.children.allTests()) {
        const result = testCase.result();
        const status: UnitReportTest['status'] =
          result.state === 'passed' ? 'passed' : result.state === 'failed' ? 'failed' : 'skipped';
        if (status === 'passed') passed += 1;
        else if (status === 'failed') failed += 1;
        else skipped += 1;
        const diagnostic = testCase.diagnostic();
        tests.push({
          id: testCase.id,
          file: testModule.relativeModuleId,
          name: testCase.fullName,
          status,
          durationMs: Math.round(diagnostic?.duration ?? 0),
          errors: (result.errors ?? []).map(errorText),
        });
      }
    }
    const report = {
      schemaVersion: '1.0',
      tool: 'vitest',
      generatedAt: new Date(this.startedAt).toISOString(),
      durationMs: Date.now() - this.startedAt,
      reason,
      status: failed > 0 || unhandledErrors.length > 0 ? 'failed' : 'passed',
      environment: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
      },
      summary: {
        total: tests.length,
        passed,
        failed,
        skipped,
        unhandledErrors: unhandledErrors.length,
      },
      errors: unhandledErrors.map(errorText),
      tests,
    };
    const target = resolve(process.cwd(), 'test-results', 'unit-report.json');
    mkdirSync(resolve(process.cwd(), 'test-results'), { recursive: true });
    writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }
}
