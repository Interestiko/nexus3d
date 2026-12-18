import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, relative, resolve, sep } from 'node:path';
import { CONFIG_FILE_NAME, resolveProjectPath } from './config.js';
import type { ResolvedProjectConfig } from './config.js';
import { diagnostic } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';
import type { EngineInfo } from './project.js';

/** One import or re-export statement that references nexus3d. */
export interface SourceImportRecord {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly module: string;
  readonly entryPoint: string | null;
  readonly names: readonly string[];
  readonly typeOnly: boolean;
}

/** Result of scanning project source files for nexus3d imports. */
export interface SourceScanResult {
  readonly configuredPaths: readonly string[];
  readonly files: readonly string[];
  readonly imports: readonly SourceImportRecord[];
  readonly symbolCounts: Readonly<Record<string, number>>;
  readonly moduleCounts: Readonly<Record<string, number>>;
  readonly entryPointsUsed: readonly string[];
  readonly physicsUsed: boolean;
  readonly diagnostics: readonly CliDiagnostic[];
}

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  'dist-demo',
  'dist-guide-app',
  '.git',
  'coverage',
  'build',
  '.next',
  '.vite',
  'test-results',
  'playwright-report',
]);

function displayPath(projectRoot: string, absolutePath: string): string {
  const rel = relative(projectRoot, absolutePath);
  if (rel.length === 0) return '.';
  if (rel.startsWith('..') || resolve(projectRoot, rel) !== absolutePath) {
    return absolutePath.split(sep).join('/');
  }
  return rel.split(sep).join('/');
}

function hasSourceExtension(filePath: string): boolean {
  return SOURCE_EXTENSIONS.has(extname(filePath).toLowerCase());
}

function collectDirectory(
  projectRoot: string,
  directory: string,
  files: Set<string>,
  diagnostics: CliDiagnostic[],
): void {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    diagnostics.push(
      diagnostic('CLI_SOURCE_UNREADABLE', `Cannot read source directory: ${message}`, {
        file: displayPath(projectRoot, directory),
        hint: 'Check directory permissions.',
      }),
    );
    return;
  }
  entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  for (const entry of entries) {
    const fullPath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_DIRECTORIES.has(entry.name)) continue;
      collectDirectory(projectRoot, fullPath, files, diagnostics);
    } else if (entry.isFile() && hasSourceExtension(entry.name)) {
      files.add(fullPath);
    }
  }
}

function regexMayStart(chars: readonly string[], index: number): boolean {
  let cursor = index - 1;
  while (cursor >= 0 && /\s/.test(chars[cursor] ?? '')) cursor -= 1;
  if (cursor < 0) return true;
  const previous = chars[cursor] ?? '';
  if (previous === '}' || previous === ')' || previous === ']' || previous === '"' || previous === "'" || previous === '`') {
    return false;
  }
  if ('([{,;:!?&|=+-*%^~<>'.includes(previous)) return true;
  if (/[A-Za-z0-9_$]/.test(previous)) {
    let start = cursor;
    while (start >= 0 && /[A-Za-z0-9_$]/.test(chars[start] ?? '')) start -= 1;
    const word = chars.slice(start + 1, cursor + 1).join('');
    return ['return', 'case', 'throw', 'typeof', 'void', 'delete', 'in', 'of', 'yield', 'await', 'else', 'do', 'new'].includes(word);
  }
  return false;
}

function maskSource(source: string): { readonly masked: string; readonly codeMask: Uint8Array } {
  const chars = source.split('');
  const codeMask = new Uint8Array(source.length);
  type State = 'code' | 'line' | 'block' | 'regex' | 'single' | 'double' | 'template';
  let state: State = 'code';
  let inRegexClass = false;
  let index = 0;
  while (index < source.length) {
    const char = source[index] ?? '';
    const next = source[index + 1] ?? '';
    if (state === 'code') {
      if (char === '/' && next === '/') {
        chars[index] = ' ';
        chars[index + 1] = ' ';
        codeMask[index] = 0;
        codeMask[index + 1] = 0;
        state = 'line';
        index += 2;
        continue;
      }
      if (char === '/' && next === '*') {
        chars[index] = ' ';
        chars[index + 1] = ' ';
        codeMask[index] = 0;
        codeMask[index + 1] = 0;
        state = 'block';
        index += 2;
        continue;
      }
      if (char === '/' && next !== '/' && next !== '*' && regexMayStart(chars, index)) {
        chars[index] = ' ';
        codeMask[index] = 0;
        inRegexClass = false;
        state = 'regex';
        index += 1;
        continue;
      }
      if (char === "'") {
        state = 'single';
        codeMask[index] = 0;
        index += 1;
        continue;
      }
      if (char === '"') {
        state = 'double';
        codeMask[index] = 0;
        index += 1;
        continue;
      }
      if (char === '`') {
        state = 'template';
        codeMask[index] = 0;
        index += 1;
        continue;
      }
      codeMask[index] = 1;
      index += 1;
      continue;
    }
    if (state === 'line') {
      if (char === '\n' || char === '\r') {
        codeMask[index] = 0;
        state = 'code';
      } else {
        chars[index] = ' ';
        codeMask[index] = 0;
      }
      index += 1;
      continue;
    }
    if (state === 'block') {
      if (char === '*' && next === '/') {
        chars[index] = ' ';
        chars[index + 1] = ' ';
        codeMask[index] = 0;
        codeMask[index + 1] = 0;
        state = 'code';
        index += 2;
        continue;
      }
      if (char !== '\n' && char !== '\r') chars[index] = ' ';
      codeMask[index] = 0;
      index += 1;
      continue;
    }
    if (state === 'regex') {
      codeMask[index] = 0;
      const regexChar = source[index] ?? '';
      if (regexChar === '\\' && index + 1 < source.length) {
        chars[index] = ' ';
        codeMask[index + 1] = 0;
        const escaped = source[index + 1] ?? '';
        if (escaped !== '\n' && escaped !== '\r') chars[index + 1] = ' ';
        index += 2;
        continue;
      }
      if (regexChar === '\n' || regexChar === '\r') {
        state = 'code';
        index += 1;
        continue;
      }
      chars[index] = ' ';
      if (regexChar === '[') {
        inRegexClass = true;
      } else if (regexChar === ']') {
        inRegexClass = false;
      } else if (regexChar === '/' && !inRegexClass) {
        state = 'code';
        let flagIndex = index + 1;
        while (flagIndex < source.length && /[A-Za-z]/.test(source[flagIndex] ?? '')) {
          chars[flagIndex] = ' ';
          codeMask[flagIndex] = 0;
          flagIndex += 1;
        }
        inRegexClass = false;
        index = flagIndex;
        continue;
      }
      index += 1;
      continue;
    }
    // String or template literal: keep the text so specifiers stay readable, but mark it as non-code.
    codeMask[index] = 0;
    if (char === '\\' && index + 1 < source.length) {
      codeMask[index + 1] = 0;
      index += 2;
      continue;
    }
    if (
      (state === 'single' && char === "'") ||
      (state === 'double' && char === '"') ||
      (state === 'template' && char === '`')
    ) {
      state = 'code';
    }
    index += 1;
  }
  return { masked: chars.join(''), codeMask };
}

function lineStarts(source: string): number[] {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') starts.push(index + 1);
  }
  return starts;
}

function positionAt(starts: readonly number[], index: number): { readonly line: number; readonly column: number } {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((starts[middle] ?? 0) <= index) low = middle;
    else high = middle - 1;
  }
  return { line: low + 1, column: index - (starts[low] ?? 0) + 1 };
}

function editDistance(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let diagonal = previous[0] ?? 0;
    previous[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const saved = previous[j] ?? 0;
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      previous[j] = Math.min((previous[j] ?? 0) + 1, (previous[j - 1] ?? 0) + 1, diagonal + cost);
      diagonal = saved;
    }
  }
  return previous[right.length] ?? 0;
}

function suggestExport(name: string, candidates: Iterable<string>): string | null {
  let best: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  const lowerName = name.toLowerCase();
  for (const candidate of candidates) {
    const distance = editDistance(lowerName, candidate.toLowerCase());
    if (distance < bestDistance || (distance === bestDistance && best !== null && candidate < best)) {
      best = candidate;
      bestDistance = distance;
    }
  }
  const threshold = Math.max(2, Math.floor(name.length / 3));
  return best !== null && bestDistance <= threshold ? best : null;
}

interface RawImportMatch {
  readonly index: number;
  readonly kind: 'statement' | 'side-effect' | 'dynamic';
  readonly match: RegExpExecArray;
}

function isEngineSpecifier(specifier: string): boolean {
  return specifier === 'nexus3d' || specifier.startsWith('nexus3d/');
}

function parseClauseNames(clause: string): readonly string[] {
  const open = clause.indexOf('{');
  const close = clause.lastIndexOf('}');
  if (open < 0 || close <= open) return [];
  const names: string[] = [];
  for (const rawBinding of clause.slice(open + 1, close).split(',')) {
    let binding = rawBinding.trim();
    if (binding.length === 0) continue;
    if (/^type\s+/.test(binding)) binding = binding.replace(/^type\s+/, '').trim();
    if (binding.startsWith('*')) continue;
    const importedName = binding.split(/\s+as\s+/)[0]?.trim() ?? '';
    if (importedName.length > 0) names.push(importedName);
  }
  return names;
}

function hasDefaultImport(clause: string): boolean {
  const trimmed = clause.trim();
  if (trimmed.length === 0 || trimmed.startsWith('{') || trimmed.startsWith('*')) return false;
  return /^[A-Za-z_$][\w$]*\s*(?:,|$)/.test(trimmed);
}

function hasOnlyInlineTypeBindings(clause: string): boolean {
  const trimmed = clause.trim();
  if (!trimmed.startsWith('{')) return false;
  const open = clause.indexOf('{');
  const close = clause.lastIndexOf('}');
  if (open < 0 || close <= open) return false;
  const bindings = clause
    .slice(open + 1, close)
    .split(',')
    .map((rawBinding) => rawBinding.trim())
    .filter((binding) => binding.length > 0);
  return bindings.length > 0 && bindings.every((binding) => /^type\s+/.test(binding));
}

function scanFile(
  projectRoot: string,
  absolutePath: string,
  engine: EngineInfo | null,
  imports: SourceImportRecord[],
  symbolCounts: Map<string, number>,
  moduleCounts: Map<string, number>,
  entryPointsUsed: Set<string>,
  diagnostics: CliDiagnostic[],
): boolean {
  const file = displayPath(projectRoot, absolutePath);
  let source: string;
  try {
    source = readFileSync(absolutePath, 'utf8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    diagnostics.push(
      diagnostic('CLI_SOURCE_UNREADABLE', `Cannot read source file: ${message}`, {
        file,
        hint: 'Check file permissions.',
      }),
    );
    return false;
  }
  const { masked, codeMask } = maskSource(source);
  const starts = lineStarts(source);
  const rawMatches: RawImportMatch[] = [];

  const statementPattern =
    /(?:^|[;\n\r}])\s*(import|export)(?![A-Za-z0-9_$])\s*(type(?=\s|\{))?\s*([^;'"]*?)\s*from\s*(['"])([^'"]+)\4/g;
  for (let match = statementPattern.exec(masked); match !== null; match = statementPattern.exec(masked)) {
    const keywordOffset = match[0].indexOf(match[1] ?? 'import');
    const keywordIndex = match.index + keywordOffset;
    if (codeMask[keywordIndex] !== 1) continue;
    rawMatches.push({ index: keywordIndex, kind: 'statement', match });
  }
  const sideEffectPattern = /(?:^|[;\n\r}])\s*import(?![A-Za-z0-9_$])\s*(['"])([^'"]+)\1/g;
  for (let match = sideEffectPattern.exec(masked); match !== null; match = sideEffectPattern.exec(masked)) {
    const keywordIndex = match.index + match[0].indexOf('import');
    if (codeMask[keywordIndex] !== 1) continue;
    rawMatches.push({ index: keywordIndex, kind: 'side-effect', match });
  }
  const dynamicPattern = /\b(?:import|require)\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  for (let match = dynamicPattern.exec(masked); match !== null; match = dynamicPattern.exec(masked)) {
    if (codeMask[match.index] !== 1) continue;
    rawMatches.push({ index: match.index, kind: 'dynamic', match });
  }
  rawMatches.sort((left, right) => left.index - right.index);

  let physicsUsed = false;
  for (const raw of rawMatches) {
    const specifier =
      raw.kind === 'statement'
        ? raw.match[5] ?? ''
        : raw.kind === 'side-effect'
          ? raw.match[2] ?? ''
          : raw.match[2] ?? '';
    if (!isEngineSpecifier(specifier)) continue;
    const keywordPosition = positionAt(starts, raw.index);
    const statementClause = raw.kind === 'statement' ? raw.match[3] ?? '' : '';
    const typeOnly =
      raw.kind === 'statement' &&
      (raw.match[2] !== undefined || hasOnlyInlineTypeBindings(statementClause));
    let entryPoint: string | null = null;
    if (engine !== null && engine.subpathMap.size > 0) {
      if (!engine.subpathMap.has(specifier)) {
        const available = [...engine.subpathMap.keys()].sort().join(', ');
        diagnostics.push(
          diagnostic('CLI_API_UNKNOWN_SUBPATH', `Module "${specifier}" is not exported by nexus3d.`, {
            file,
            line: keywordPosition.line,
            column: keywordPosition.column,
            hint: `Use one of: ${available}.`,
          }),
        );
        imports.push({
          file,
          line: keywordPosition.line,
          column: keywordPosition.column,
          module: specifier,
          entryPoint: null,
          names: [],
          typeOnly: false,
        });
        moduleCounts.set(specifier, (moduleCounts.get(specifier) ?? 0) + 1);
        continue;
      }
      entryPoint = engine.subpathMap.get(specifier) ?? null;
    }
    if (specifier === 'nexus3d/physics' && !typeOnly) physicsUsed = true;
    if (entryPoint !== null) entryPointsUsed.add(entryPoint);

    const names: string[] = [];
    if (raw.kind === 'statement' && entryPoint !== null) {
      const clause = raw.match[3] ?? '';
      if (hasDefaultImport(clause)) {
        diagnostics.push(
          diagnostic('CLI_API_DEFAULT_IMPORT', `Module "${specifier}" has no default export.`, {
            file,
            line: keywordPosition.line,
            column: keywordPosition.column,
            hint: 'Use named imports, for example: import { createNexus } from "nexus3d".',
          }),
        );
      }
      const clauseOffset = raw.match[0].indexOf(clause);
      const exportMap = engine?.maps?.exportsByEntry.get(entryPoint);
      for (const importedName of parseClauseNames(clause)) {
        if (names.includes(importedName)) continue;
        names.push(importedName);
        const rawIndex = raw.match[0].indexOf(importedName, Math.max(0, clauseOffset));
        const bindingPosition = positionAt(
          starts,
          raw.index + (rawIndex >= 0 ? rawIndex : raw.match[0].indexOf(clause)),
        );
        if (exportMap !== undefined) {
          const exportInfo = exportMap.get(importedName);
          if (exportInfo === undefined) {
            const suggestion = suggestExport(importedName, exportMap.keys());
            diagnostics.push(
              diagnostic(
                'CLI_API_UNKNOWN_EXPORT',
                `Export "${importedName}" is not exported by "${specifier}".`,
                {
                  file,
                  line: bindingPosition.line,
                  column: bindingPosition.column,
                  hint:
                    suggestion !== null
                      ? `Did you mean "${suggestion}"? Run "nexus3d inspect api --entry ${specifier}" to list exports.`
                      : `Run "nexus3d inspect api --entry ${specifier}" to list exports.`,
                },
              ),
            );
            continue;
          }
          if (exportInfo.deprecated) {
            diagnostics.push(
              diagnostic('CLI_API_DEPRECATED', `Export "${importedName}" from "${specifier}" is deprecated.`, {
                file,
                line: bindingPosition.line,
                column: bindingPosition.column,
                hint: `Check "nexus3d inspect api --entry ${specifier}" for a replacement.`,
              }),
            );
          }
          if (exportInfo.experimental) {
            diagnostics.push(
              diagnostic('CLI_API_EXPERIMENTAL', `Export "${importedName}" from "${specifier}" is experimental.`, {
                file,
                line: bindingPosition.line,
                column: bindingPosition.column,
                hint: 'Check docs/API.md before relying on experimental APIs.',
              }),
            );
          }
        }
        symbolCounts.set(importedName, (symbolCounts.get(importedName) ?? 0) + 1);
      }
    }
    imports.push({
      file,
      line: keywordPosition.line,
      column: keywordPosition.column,
      module: specifier,
      entryPoint,
      names,
      typeOnly,
    });
    moduleCounts.set(specifier, (moduleCounts.get(specifier) ?? 0) + 1);
  }
  return physicsUsed;
}

function sortedRecord(map: ReadonlyMap<string, number>): Readonly<Record<string, number>> {
  const result: Record<string, number> = {};
  for (const key of [...map.keys()].sort()) {
    result[key] = map.get(key) ?? 0;
  }
  return result;
}

/** Scans configured project sources for nexus3d imports and validates them against API metadata. */
export function scanProjectSources(
  projectRoot: string,
  config: ResolvedProjectConfig,
  engine: EngineInfo | null,
): SourceScanResult {
  const diagnostics: CliDiagnostic[] = [];
  const files = new Set<string>();
  const configuredPaths: string[] = [];

  if (config.entry !== null) {
    configuredPaths.push(config.entry);
    const absolute = resolveProjectPath(projectRoot, config.entry);
    if (!existsSync(absolute)) {
      diagnostics.push(
        diagnostic('CLI_ENTRY_MISSING', `Entry file "${config.entry}" does not exist.`, {
          file: config.entry,
          hint: `Fix "entry" in ${CONFIG_FILE_NAME} or create the file.`,
        }),
      );
    } else {
      let isFile = false;
      try {
        isFile = statSync(absolute).isFile();
      } catch {
        isFile = false;
      }
      if (!isFile) {
        diagnostics.push(
          diagnostic('CLI_ENTRY_MISSING', `Entry path "${config.entry}" is not a file.`, {
            file: config.entry,
            hint: `Set "entry" in ${CONFIG_FILE_NAME} to a source file.`,
          }),
        );
      } else if (hasSourceExtension(absolute)) {
        files.add(absolute);
      } else {
        diagnostics.push(
          diagnostic('CLI_ENTRY_MISSING', `Entry file "${config.entry}" is not a supported source file.`, {
            file: config.entry,
            hint: 'Use a .ts, .tsx, .mts, .cts, .js, .jsx, .mjs, or .cjs entry file.',
          }),
        );
      }
    }
  }

  const sourcePaths = config.source === null ? ['src'] : config.source;
  const usingDefault = config.source === null;
  for (const sourcePath of sourcePaths) {
    const absolute = resolveProjectPath(projectRoot, sourcePath);
    if (!existsSync(absolute)) {
      if (!usingDefault) {
        diagnostics.push(
          diagnostic('CLI_SOURCE_MISSING', `Source path "${sourcePath}" does not exist.`, {
            file: sourcePath,
            hint: `Fix "source" in ${CONFIG_FILE_NAME} or create the path.`,
          }),
        );
      }
      continue;
    }
    if (!usingDefault) configuredPaths.push(sourcePath);
    let isDirectory = false;
    let isFile = false;
    try {
      const stats = statSync(absolute);
      isDirectory = stats.isDirectory();
      isFile = stats.isFile();
    } catch {
      isDirectory = false;
      isFile = false;
    }
    if (isDirectory) {
      collectDirectory(projectRoot, absolute, files, diagnostics);
    } else if (isFile) {
      if (hasSourceExtension(absolute)) files.add(absolute);
      else if (!usingDefault) {
        diagnostics.push(
          diagnostic('CLI_SOURCE_UNREADABLE', `Source file "${sourcePath}" is not a supported source file.`, {
            file: sourcePath,
            hint: 'Use a .ts, .tsx, .mts, .cts, .js, .jsx, .mjs, or .cjs file.',
          }),
        );
      }
    }
  }

  const sortedFiles = [...files].sort((left, right) =>
    displayPath(projectRoot, left) < displayPath(projectRoot, right) ? -1 : 1,
  );
  const imports: SourceImportRecord[] = [];
  const symbolCounts = new Map<string, number>();
  const moduleCounts = new Map<string, number>();
  const entryPointsUsed = new Set<string>();
  let physicsUsed = false;
  for (const absolute of sortedFiles) {
    if (scanFile(projectRoot, absolute, engine, imports, symbolCounts, moduleCounts, entryPointsUsed, diagnostics)) {
      physicsUsed = true;
    }
  }
  return {
    configuredPaths,
    files: sortedFiles.map((absolute) => displayPath(projectRoot, absolute)),
    imports,
    symbolCounts: sortedRecord(symbolCounts),
    moduleCounts: sortedRecord(moduleCounts),
    entryPointsUsed: [...entryPointsUsed].sort(),
    physicsUsed,
    diagnostics,
  };
}
