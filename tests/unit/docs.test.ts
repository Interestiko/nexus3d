import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function read(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

function publicExports(): Set<string> {
  const names = new Set<string>();
  for (const file of ['src/index.ts', 'src/physics/index.ts']) {
    const text = read(file);
    for (const match of text.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) {
      const block = match[1] ?? '';
      for (const raw of block.split(',')) {
        const name = raw.trim().replace(/^type\s+/, '');
        if (name.length > 0) names.add(name);
      }
    }
    for (const match of text.matchAll(
      /export\s+(?:async\s+)?(?:function|class|const|interface|type)\s+([A-Za-z_$][\w$]*)/g,
    )) {
      const name = match[1];
      if (name !== undefined) names.add(name);
    }
  }
  return names;
}

function sourceFiles(): string[] {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts')) files.push(full);
    }
  };
  walk(resolve(ROOT, 'src'));
  return files;
}

function markdownFiles(dir: string): string[] {
  const files: string[] = [];
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.md')) files.push(relative(ROOT, full).replace(/\\/g, '/'));
    }
  };
  walk(resolve(ROOT, dir));
  return files;
}

interface DeclarationLocation {
  file: string;
  line: number;
}

function declarationMap(exports: Set<string>): Map<string, DeclarationLocation> {
  const map = new Map<string, DeclarationLocation>();
  for (const file of sourceFiles()) {
    const lines = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';
      const match = line.match(
        /^export\s+(?:declare\s+)?(?:interface|type|class|function|async function|const)\s+([A-Za-z_$][\w$]*)/,
      );
      const name = match?.[1];
      if (name !== undefined && exports.has(name)) {
        map.set(name, { file, line: i + 1 });
      }
    }
  }
  return map;
}

function hasJsDocAbove(lines: readonly string[], index: number): boolean {
  let j = index - 1;
  while (j >= 0 && (lines[j] ?? '').trim() === '') j--;
  return j >= 0 && (lines[j] ?? '').trim().endsWith('*/');
}

function jsDocGaps(exports: Set<string>, decls: Map<string, DeclarationLocation>): string[] {
  const gaps: string[] = [];
  for (const name of exports) {
    const location = decls.get(name);
    if (location === undefined) {
      gaps.push(`${name}: no exported declaration found`);
      continue;
    }
    const fileLines = readFileSync(location.file, 'utf8').replace(/\r\n/g, '\n').split('\n');
    const relativeFile = relative(ROOT, location.file).replace(/\\/g, '/');
    if (!hasJsDocAbove(fileLines, location.line - 1)) {
      gaps.push(`${name}: missing declaration JSDoc (${relativeFile}:${location.line})`);
    }

    const head = fileLines[location.line - 1] ?? '';
    if (/^export interface /.test(head) || /^export type /.test(head)) {
      let depth = 0;
      let parens = 0;
      let started = false;
      for (let i = location.line - 1; i < fileLines.length; i++) {
        const raw = fileLines[i] ?? '';
        for (const ch of raw) {
          if (ch === '{') {
            depth++;
            started = true;
          } else if (ch === '}') {
            depth--;
          } else if (ch === '(') {
            parens++;
          } else if (ch === ')') {
            parens--;
          }
        }
        if (i > location.line - 1 && started && depth >= 1 && parens === 0) {
          if (/^\s+(?:readonly\s+)?[A-Za-z_$][\w$]*\??\s*[:(]/.test(raw)) {
            if (!hasJsDocAbove(fileLines, i)) {
              const member = raw.trim().split(/[:(]/)[0] ?? raw.trim();
              gaps.push(`${name}.${member}: missing member JSDoc (${relativeFile}:${i + 1})`);
            }
          }
        }
        if (started && depth <= 0) break;
        if (!started && /^export type /.test(head) && raw.trim().endsWith(';')) break;
      }
    }

    if (/^export class /.test(head)) {
      let depth = 0;
      let parens = 0;
      let started = false;
      for (let i = location.line - 1; i < fileLines.length; i++) {
        const raw = fileLines[i] ?? '';
        for (const ch of raw) {
          if (ch === '{') {
            depth++;
            started = true;
          } else if (ch === '}') {
            depth--;
          } else if (ch === '(') {
            parens++;
          } else if (ch === ')') {
            parens--;
          }
        }
        if (i > location.line - 1 && started && depth === 1 && parens === 0) {
          const line = raw.trim();
          const isPublicMethod =
            /^(?:public\s+)?(?:async\s+)?[A-Za-z_$][\w$]*\s*\(/.test(line) &&
            !/^(?:private|protected|constructor|if|for|while|switch|catch|return|throw|super)\b/.test(
              line,
            );
          const isPublicField =
            /^(?:readonly\s+|get\s+)[A-Za-z_$][\w$]*/.test(line) ||
            /^[A-Za-z_$][\w$]*\s*[?!]?\s*:/.test(line);
          if (
            ((isPublicMethod && !line.startsWith('constructor')) || isPublicField) &&
            !hasJsDocAbove(fileLines, i)
          ) {
            gaps.push(`${name}: missing member JSDoc (${relativeFile}:${i + 1}) ${line}`);
          }
        }
        if (started && depth <= 0) break;
      }
    }
  }
  return gaps;
}

describe('public API documentation', () => {
  it('documents every public export and public member with JSDoc', () => {
    const exports = publicExports();
    expect(exports.size).toBeGreaterThan(100);
    const decls = declarationMap(exports);
    expect(jsDocGaps(exports, decls)).toEqual([]);
  });

  it('lists every public export in the API export index with a valid example', () => {
    const exports = publicExports();
    const api = read('docs/API.md');
    const start = api.indexOf('## Export index');
    const end = api.indexOf('\n## Core engine', start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const index = api.slice(start, end);

    const rows = new Map<string, { kind: string; summary: string; example: string }>();
    const duplicates: string[] = [];
    const rowPattern =
      /^\|\s*`([A-Za-z_$][\w$]*)`\s*\|\s*([^|]+?)\s*\|\s*(.*?)\s*\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|\s*$/gm;
    for (const match of index.matchAll(rowPattern)) {
      const name = match[1] ?? '';
      const kind = (match[2] ?? '').trim();
      const summary = (match[3] ?? '').trim();
      const example = match[5] ?? '';
      if (rows.has(name)) duplicates.push(name);
      rows.set(name, { kind, summary, example });
    }

    const missing = [...exports].filter((name) => !rows.has(name)).sort();
    const extra = [...rows.keys()].filter((name) => !exports.has(name)).sort();
    expect(missing).toEqual([]);
    expect(extra).toEqual([]);
    expect(duplicates).toEqual([]);

    const problems: string[] = [];
    for (const [name, row] of rows) {
      if (row.kind.length === 0) problems.push(`${name}: empty kind`);
      if (row.summary.length < 8) problems.push(`${name}: summary is too short`);
      if (!row.example.startsWith('examples/')) {
        problems.push(`${name}: example link must point into docs/examples: ${row.example}`);
        continue;
      }
      const examplePath = resolve(ROOT, 'docs', row.example);
      if (!existsSync(examplePath)) {
        problems.push(`${name}: example file does not exist: ${row.example}`);
        continue;
      }
      const exampleText = readFileSync(examplePath, 'utf8');
      const word = new RegExp(`(^|[^A-Za-z0-9_$])${name}($|[^A-Za-z0-9_$])`);
      if (!word.test(exampleText)) {
        problems.push(`${name}: example ${row.example} does not use the export`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('keeps every marked documentation code block in sync with its compiled file', () => {
    const docs = [
      'README.md',
      'AI_USAGE.md',
      'docs/API.md',
      'docs/RECIPES.md',
      'docs/ERRORS.md',
      'docs/GAME_INTEGRATION.md',
      'docs/ai/API_EXAMPLES.md',
    ];
    const problems: string[] = [];
    let markedBlocks = 0;

    for (const doc of docs) {
      const lines = read(doc).split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? '';
        if (!line.startsWith('```')) continue;
        const lang = line.slice(3).trim();
        const startLine = i + 1;
        const body: string[] = [];
        let closed = false;
        i++;
        for (; i < lines.length; i++) {
          const inner = lines[i] ?? '';
          if (/^```\s*$/.test(inner)) {
            closed = true;
            break;
          }
          body.push(inner);
        }
        if (!closed) {
          problems.push(`${doc}:${startLine}: unclosed code fence`);
          break;
        }
        if (lang === 'bash' || lang === '') continue;

        const first = body[0] ?? '';
        const pathMatch = first.match(/docs\/examples\/[A-Za-z0-9_./-]+/);
        const target = pathMatch?.[0];
        if (target === undefined) {
          problems.push(`${doc}:${startLine}: ${lang} block has no docs/examples/ file marker`);
          continue;
        }
        markedBlocks++;
        const compiledPath = resolve(ROOT, target);
        if (!existsSync(compiledPath)) {
          problems.push(`${doc}:${startLine}: compiled file does not exist: ${target}`);
          continue;
        }
        const compiled = readFileSync(compiledPath, 'utf8').replace(/\r\n/g, '\n');
        const code = body.slice(1).join('\n');
        if (first.includes('(full file)')) {
          if (code.replace(/\n+$/, '') !== compiled.replace(/\n+$/, '')) {
            problems.push(`${doc}:${startLine}: full-file block differs from ${target}`);
          }
        } else if (first.includes('excerpt') || first.includes('lines ')) {
          if (!compiled.includes(code)) {
            problems.push(`${doc}:${startLine}: excerpt is not an exact block from ${target}`);
          }
        } else {
          problems.push(`${doc}:${startLine}: marker must say "(full file)" or "excerpt"`);
        }
      }
    }

    expect(markedBlocks).toBeGreaterThan(20);
    expect(problems).toEqual([]);
  });

  it('resolves every local Markdown link and heading anchor', () => {
    const files = [
      'README.md',
      'AI_USAGE.md',
      'AGENTS.md',
      'CHANGELOG.md',
      ...markdownFiles('docs'),
    ];
    const headingAnchors = (text: string): Set<string> => {
      const anchors = new Set<string>();
      let inFence = false;
      for (const raw of text.split('\n')) {
        const line = raw.trimEnd();
        if (line.startsWith('```')) {
          inFence = !inFence;
          continue;
        }
        if (inFence) continue;
        const heading = line.match(/^#{1,6}\s+(.+)$/)?.[1];
        if (heading === undefined) continue;
        const slug = heading
          .toLowerCase()
          .replace(/`/g, '')
          .replace(/[^\p{L}\p{N}\s-]/gu, '')
          .trim()
          .replace(/\s+/g, '-');
        anchors.add(slug);
      }
      return anchors;
    };
    const problems: string[] = [];
    for (const file of files) {
      const text = read(file);
      for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        const raw = match[1] ?? '';
        if (/^(?:https?:|mailto:|#)/.test(raw)) continue;
        const hash = raw.indexOf('#');
        const targetPath = hash >= 0 ? raw.slice(0, hash) : raw;
        const anchor = hash >= 0 ? raw.slice(hash + 1) : '';
        if (targetPath.length === 0) continue;
        const target = resolve(dirname(resolve(ROOT, file)), targetPath);
        if (!existsSync(target)) {
          problems.push(`${file}: missing link target ${raw}`);
          continue;
        }
        if (anchor.length > 0) {
          if (!target.endsWith('.md')) {
            problems.push(`${file}: anchor on a non-Markdown target ${raw}`);
            continue;
          }
          const targetText = readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
          if (!headingAnchors(targetText).has(anchor)) {
            problems.push(`${file}: missing heading anchor ${raw}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('ships the compiled guide app from the documentation', () => {
    const appMain = read('docs/examples/guide-app/main.ts');
    expect(existsSync(resolve(ROOT, 'docs/examples/guide-app/index.html'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'docs/examples/guide-app/style.css'))).toBe(true);
    expect(appMain).toContain("from 'nexus3d'");
    expect(appMain).toContain("from 'nexus3d/physics'");
    expect(appMain).toContain('window.__guideApp');
    expect(appMain).not.toMatch(/from '\.\.\//);
    const aiUsage = read('AI_USAGE.md');
    expect(aiUsage).toContain('docs/examples/guide-app/index.html (full file)');
    expect(aiUsage).toContain('docs/examples/guide-app/style.css (full file)');
    expect(aiUsage).toContain('docs/examples/guide-app/main.ts (full file)');
  });
});

describe('error catalog documentation', () => {
  it('gives a cause and a fix for every NexusErrorCode', () => {
    const source = read('src/core/errors.ts');
    const unionMatch = source.match(/export type NexusErrorCode =([\s\S]*?);/);
    expect(unionMatch).not.toBeNull();
    const codes = [...(unionMatch?.[1] ?? '').matchAll(/'([A-Z_]+)'/g)]
      .map((match) => match[1] ?? '')
      .filter((code) => code.length > 0);
    expect(codes.length).toBeGreaterThanOrEqual(19);

    const catalog = read('docs/ERRORS.md');
    const headings = [...catalog.matchAll(/^## `([A-Z_]+)`\s*$/gm)].map((match) => match[1] ?? '');
    expect([...new Set(headings)].length).toBe(headings.length);
    expect([...new Set(headings)].sort()).toEqual([...new Set(codes)].sort());

    const problems: string[] = [];
    const matches = [...catalog.matchAll(/^## `([A-Z_]+)`\s*$/gm)];
    for (let i = 0; i < matches.length; i++) {
      const code = matches[i]?.[1] ?? '';
      const start = matches[i]?.index ?? 0;
      const end = matches[i + 1]?.index ?? catalog.length;
      const section = catalog.slice(start, end);
      const cause = section.match(/^- \*\*Cause:\*\*\s*(.+)$/m)?.[1]?.trim() ?? '';
      const fix = section.match(/^- \*\*Fix:\*\*\s*(.+)$/m)?.[1]?.trim() ?? '';
      if (cause.length < 15) problems.push(`${code}: missing or short Cause`);
      if (fix.length < 15) problems.push(`${code}: missing or short Fix`);
      if (!section.includes('**Example:**')) problems.push(`${code}: missing Example`);
    }
    expect(problems).toEqual([]);

    const exampleCatalog = read('docs/examples/errors.ts');
    const exampleCodes = new Set(
      [...exampleCatalog.matchAll(/^\s{2}([A-Z_]+):\s*\{/gm)].map((match) => match[1] ?? ''),
    );
    const missingExamples = codes.filter((code) => !exampleCodes.has(code)).sort();
    expect(missingExamples).toEqual([]);
  });
});

describe('AI documentation', () => {
  const AI_DOCS = [
    'docs/ai/AI_GUIDE.md',
    'docs/ai/AI_RULES.md',
    'docs/ai/AI_WORKFLOW.md',
    'docs/ai/API_EXAMPLES.md',
    'docs/ai/PROJECT_INTEGRATION.md',
    'docs/ai/SCENE_FORMAT.md',
    'docs/ai/DIAGNOSTICS.md',
    'docs/ai/PERFORMANCE_GUIDE.md',
    'docs/ai/MCP_INTEGRATION.md',
  ] as const;

  it('provides the complete AI documentation set and links it from agents and entry docs', () => {
    const guide = read('docs/ai/AI_GUIDE.md');
    const agents = read('AGENTS.md');
    for (const doc of AI_DOCS) {
      expect(existsSync(resolve(ROOT, doc)), doc).toBe(true);
      const text = read(doc);
      expect(text.startsWith('# '), doc).toBe(true);
      expect(text.length, doc).toBeGreaterThan(1000);
      expect(agents, doc).toContain(doc);
    }
    for (const doc of AI_DOCS) {
      if (doc === 'docs/ai/AI_GUIDE.md') continue;
      expect(guide, doc).toContain(doc.slice('docs/ai/'.length));
    }
    expect(read('README.md')).toContain('docs/ai/AI_GUIDE.md');
    expect(read('AI_USAGE.md')).toContain('docs/ai/AI_GUIDE.md');
    expect(agents).toContain('docs/LIMITATIONS.md');
    expect(agents).toContain('docs/API.md');
    expect(agents).toContain('docs/MCP.md');
  });

  it('lists every engine error code and CLI diagnostic code and documents scene schema terms', () => {
    const errorsSource = read('src/core/errors.ts');
    const errorUnion = errorsSource.match(/export type NexusErrorCode =([\s\S]*?);/)?.[1] ?? '';
    const errorCodes = [...errorUnion.matchAll(/'([A-Z_]+)'/g)].map((match) => match[1] ?? '');
    expect(errorCodes.length).toBeGreaterThanOrEqual(19);
    const diagnostics = read('docs/ai/DIAGNOSTICS.md');
    for (const code of errorCodes) expect(diagnostics, code).toContain(`\`${code}\``);

    const cliSource = read('src/cli/diagnostics.ts');
    const definitions = cliSource.match(/const DIAGNOSTIC_DEFINITIONS = \{([\s\S]*?)\n\} as const/)?.[1] ?? '';
    const cliCodes = [...definitions.matchAll(/^\s+(CLI_[A-Z0-9_]+):/gm)].map((match) => match[1] ?? '');
    expect(cliCodes.length).toBeGreaterThan(30);
    for (const code of cliCodes) expect(diagnostics, code).toContain(`\`${code}\``);

    const serializationSource = read('src/scene/serialization.ts');
    const requiredBlock =
      serializationSource.match(/const REQUIRED_DOCUMENT_KEYS = \[([\s\S]*?)\] as const;/)?.[1] ?? '';
    const requiredKeys = [...requiredBlock.matchAll(/'([A-Za-z]+)'/g)].map((match) => match[1] ?? '');
    expect(requiredKeys.length).toBeGreaterThan(8);
    const sceneFormat = read('docs/ai/SCENE_FORMAT.md');
    for (const key of requiredKeys) expect(sceneFormat, key).toContain(`\`${key}\``);

    const documentSource = read('src/scene/document.ts');
    const issueBlock = documentSource.match(/export type SceneValidationIssueCode =\s*([\s\S]*?);/)?.[1] ?? '';
    const issueCodes = [...issueBlock.matchAll(/'([a-z-]+)'/g)].map((match) => match[1] ?? '');
    expect(issueCodes.length).toBe(9);
    for (const code of issueCodes) expect(sceneFormat, code).toContain(`\`${code}\``);
  });

  it('documents every MCP tool and change-set error code', () => {
    const mcpSource = ['mcp.ts', 'mcp-tools.ts', 'mcp-scene.ts', 'mcp-resources.ts', 'mcp-types.ts']
      .map((file) => read(`src/cli/${file}`))
      .join('\n');
    const codes = new Set<string>();
    for (const match of mcpSource.matchAll(/(?:new McpToolError\(\s*|code:\s*)'([a-z][a-z-]*)'/g)) {
      const code = match[1];
      if (code !== undefined) codes.add(code);
    }
    for (const expected of [
      'invalid-arguments',
      'invalid-path',
      'protected-path',
      'file-exists',
      'file-not-found',
      'file-unreadable',
      'io-error',
      'scene-validator-unavailable',
      'api-metadata-unavailable',
      'template-invalid',
      'invalid-scene',
      'invalid-changes',
      'invalid-result',
      'internal-error',
    ]) {
      expect(codes.has(expected), expected).toBe(true);
    }
    const diagnostics = read('docs/ai/DIAGNOSTICS.md');
    const mcp = read('docs/ai/MCP_INTEGRATION.md');
    for (const code of codes) {
      expect(diagnostics, code).toContain(`\`${code}\``);
      expect(mcp, code).toContain(`\`${code}\``);
    }
  });

  it('does not recommend the stale v1.0.0 tag for current installs', () => {
    for (const file of [
      'README.md',
      'AI_USAGE.md',
      'docs/GAME_INTEGRATION.md',
      'docs/ai/AI_WORKFLOW.md',
      'docs/ai/PROJECT_INTEGRATION.md',
    ]) {
      const text = read(file);
      expect(text, file).toContain('v1.0.0');
      expect(text, file).toContain('predates');
      expect(text, file).not.toContain('#v1.0.0');
    }
  });

  it('uses the real GitHub repository URL without placeholder accounts', () => {
    const files = ['README.md', 'AI_USAGE.md', 'AGENTS.md', ...markdownFiles('docs')];
    for (const file of files) {
      expect(read(file), file).not.toContain('<your-github-user>');
    }
    for (const file of [
      'README.md',
      'AI_USAGE.md',
      'docs/GAME_INTEGRATION.md',
      'docs/ai/PROJECT_INTEGRATION.md',
      'docs/RELEASE.md',
    ]) {
      expect(read(file), file).toContain('https://github.com/Interestiko/nexus3d');
    }
  });
});
