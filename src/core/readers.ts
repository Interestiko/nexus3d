import { NexusError } from './errors.js';
import type { ColorInput, Vec3 } from './types.js';

export function invalid(path: string, message: string, hint: string): NexusError {
  const text = message.includes(path) ? message : `${path}: ${message}`;
  return new NexusError('INVALID_OPTION', text, { path, hint });
}

export function assertRecord(value: unknown, path: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid(path, `${path} must be an object.`, 'Pass an object with the documented fields.');
  }
  return value as Record<string, unknown>;
}

export function readString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw invalid(path, `${path} must be a non-empty string.`, 'Pass a non-empty string.');
  }
  return value;
}

export function readOptionalString(value: unknown, path: string): string | undefined {
  if (value === undefined) return undefined;
  return readString(value, path);
}

export function readBoolean(value: unknown, path: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') {
    throw invalid(path, `${path} must be true or false.`, 'Pass a boolean value.');
  }
  return value;
}

export interface NumberRules {
  fallback?: number;
  min?: number;
  max?: number;
  integer?: boolean;
}

export function readNumber(value: unknown, path: string, rules: NumberRules = {}): number {
  if (value === undefined) {
    if (rules.fallback === undefined) {
      throw invalid(path, `${path} is required.`, 'Pass a number.');
    }
    return rules.fallback;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw invalid(path, `${path} must be a finite number.`, 'Pass a finite number.');
  }
  if (rules.integer === true && !Number.isInteger(value)) {
    throw invalid(path, `${path} must be an integer.`, 'Pass a whole number.');
  }
  if (rules.min !== undefined && value < rules.min) {
    throw invalid(
      path,
      `${path} must be at least ${rules.min} (received ${value}).`,
      `Use a value of ${rules.min} or more.`,
    );
  }
  if (rules.max !== undefined && value > rules.max) {
    throw invalid(
      path,
      `${path} must be at most ${rules.max} (received ${value}).`,
      `Use a value of ${rules.max} or less.`,
    );
  }
  return value;
}

export function readVec3(value: unknown, path: string, fallback?: Vec3): Vec3 {
  if (value === undefined) {
    if (fallback === undefined) {
      throw invalid(path, `${path} is required.`, 'Pass [x, y, z].');
    }
    return fallback;
  }
  if (!Array.isArray(value) || value.length !== 3) {
    throw invalid(path, `${path} must be an array of three numbers.`, 'Pass [x, y, z].');
  }
  const [x, y, z] = value;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof z !== 'number' ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z)
  ) {
    throw invalid(path, `${path} must contain three finite numbers.`, 'Pass [x, y, z].');
  }
  return [x, y, z];
}

export function readColor(value: unknown, path: string, fallback?: ColorInput): ColorInput {
  if (value === undefined) {
    if (fallback === undefined) {
      throw invalid(path, `${path} is required.`, 'Pass a hex color such as "#ffffff" or a number such as 0xffffff.');
    }
    return fallback;
  }
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffff) {
      throw invalid(path, `${path} must be an integer from 0x000000 to 0xffffff.`, 'Pass a 24-bit color number.');
    }
    return value;
  }
  if (typeof value === 'string' && /^#?[0-9a-fA-F]{6}$/.test(value)) {
    return value;
  }
  throw invalid(path, `${path} must be a hex color.`, 'Pass "#rrggbb" or a 24-bit number.');
}

export function readEnum<T extends string>(
  value: unknown,
  path: string,
  allowed: readonly T[],
  fallback: T,
): T {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw invalid(
      path,
      `${path} must be one of: ${allowed.join(', ')}.`,
      `Use one of: ${allowed.join(', ')}.`,
    );
  }
  return value as T;
}

export function readOptionalEnum<T extends string>(
  value: unknown,
  path: string,
  allowed: readonly T[],
): T | undefined {
  if (value === undefined) return undefined;
  return readEnum(value, path, allowed, allowed[0] as T);
}

export function readOptionalFunction<T extends (...args: never[]) => unknown>(
  value: unknown,
  path: string,
): T | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'function') {
    throw invalid(path, `${path} must be a function.`, 'Pass a function.');
  }
  return value as T;
}
