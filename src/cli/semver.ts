/** Parsed semantic version with numeric components. */
export interface ParsedSemver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

/** Parses a semantic version. Partial versions fill missing parts with zero. */
export function parseSemver(value: string): ParsedSemver | null {
  const match = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+][0-9A-Za-z.-]+)?$/.exec(value.trim());
  if (match === null) return null;
  const major = Number(match[1]);
  const minor = match[2] === undefined ? 0 : Number(match[2]);
  const patch = match[3] === undefined ? 0 : Number(match[3]);
  if (!Number.isInteger(major) || !Number.isInteger(minor) || !Number.isInteger(patch)) {
    return null;
  }
  return { major, minor, patch };
}

/** Compares two parsed semantic versions. Returns -1, 0, or 1. */
export function compareSemver(left: ParsedSemver, right: ParsedSemver): number {
  if (left.major !== right.major) return left.major < right.major ? -1 : 1;
  if (left.minor !== right.minor) return left.minor < right.minor ? -1 : 1;
  if (left.patch !== right.patch) return left.patch < right.patch ? -1 : 1;
  return 0;
}

interface RangeComparator {
  readonly operator: '>=' | '<=' | '>' | '<' | '=' | '^' | '~';
  readonly version: ParsedSemver;
  readonly precision: number;
}

type ComparatorResult =
  | { readonly kind: 'comparator'; readonly comparator: RangeComparator }
  | { readonly kind: 'wildcard' }
  | { readonly kind: 'invalid' };

function parseComparator(token: string): ComparatorResult {
  if (token === '*' || token.toLowerCase() === 'x') return { kind: 'wildcard' };
  const match = /^(\^|~|>=|<=|>|<|=)?v?(\d+(?:\.\d+){0,2})(?:[-+][0-9A-Za-z.-]+)?$/.exec(token);
  if (match === null) return { kind: 'invalid' };
  const version = parseSemver(match[2] ?? '');
  if (version === null) return { kind: 'invalid' };
  const precision = (match[2] ?? '').split('.').length;
  const operator = (match[1] ?? '=') as RangeComparator['operator'];
  return { kind: 'comparator', comparator: { operator, version, precision } };
}

function upperBound(comparator: RangeComparator): ParsedSemver {
  const { operator, version, precision } = comparator;
  if (operator === '^') {
    if (version.major > 0) return { major: version.major + 1, minor: 0, patch: 0 };
    if (version.minor > 0) return { major: 0, minor: version.minor + 1, patch: 0 };
    return { major: 0, minor: 0, patch: version.patch + 1 };
  }
  if (precision <= 1) return { major: version.major + 1, minor: 0, patch: 0 };
  return { major: version.major, minor: version.minor + 1, patch: 0 };
}

function testComparator(version: ParsedSemver, comparator: RangeComparator): boolean {
  const comparison = compareSemver(version, comparator.version);
  switch (comparator.operator) {
    case '>=':
      return comparison >= 0;
    case '<=':
      return comparison <= 0;
    case '>':
      return comparison > 0;
    case '<':
      return comparison < 0;
    case '=':
      return comparison === 0;
    case '^':
    case '~':
      return comparison >= 0 && compareSemver(version, upperBound(comparator)) < 0;
  }
}

/**
 * Tests a version against a simple semantic version range. Returns null when the
 * version or the range uses syntax that cannot be evaluated.
 */
export function versionSatisfies(version: string, range: string): boolean | null {
  const parsedVersion = parseSemver(version);
  if (parsedVersion === null) return null;
  const trimmedRange = range.trim();
  if (trimmedRange.length === 0 || trimmedRange === '*') return true;
  if (/(?:file:|workspace:|link:|git\+|https?:|latest)/i.test(trimmedRange)) return null;

  const groups = trimmedRange.split('||');
  let evaluated = false;
  for (const rawGroup of groups) {
    const group = rawGroup.trim();
    if (group.length === 0) continue;
    const normalized = group.replace(/(\^|~|>=|<=|>|<|=)\s+/g, '$1');
    const tokens = normalized.split(/\s+/);
    let groupValid = true;
    let groupMatches = true;
    let groupHadComparator = false;
    let groupHadWildcard = false;
    for (const token of tokens) {
      const result = parseComparator(token);
      if (result.kind === 'invalid') {
        groupValid = false;
        break;
      }
      if (result.kind === 'wildcard') {
        groupHadWildcard = true;
        continue;
      }
      groupHadComparator = true;
      evaluated = true;
      if (!testComparator(parsedVersion, result.comparator)) {
        groupMatches = false;
        break;
      }
    }
    if (!groupValid) return null;
    if (!groupMatches) continue;
    if (groupHadComparator || groupHadWildcard) return true;
  }
  return evaluated ? false : null;
}
