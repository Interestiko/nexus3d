/** Stable error codes for the public API. */
export type NexusErrorCode =
  | 'INVALID_OPTION'
  | 'CANVAS_NOT_FOUND'
  | 'INVALID_CANVAS'
  | 'INIT_FAILED'
  | 'RENDER_FAILED'
  | 'DISPOSED'
  | 'SCENE_DISPOSED'
  | 'UNKNOWN_SCENE'
  | 'UNKNOWN_CAMERA'
  | 'NO_ACTIVE_CAMERA'
  | 'RESOURCE_DISPOSE_FAILED'
  | 'TEXTURE_LOAD_FAILED'
  | 'UNKNOWN_TEXTURE'
  | 'UNKNOWN_MATERIAL'
  | 'MATERIAL_COMPILE_FAILED'
  | 'ASSET_LOAD_FAILED'
  | 'ASSET_INVALID_FORMAT'
  | 'ASSET_UNSUPPORTED'
  | 'ASSET_ABORTED';

/** Optional fields for a {@link NexusError}. */
export interface NexusErrorOptions {
  /** Configuration path, such as `options.pixelRatio`. */
  path?: string;
  /** A short instruction that helps the caller fix the problem. */
  hint?: string;
  /** The original error, when one exists. */
  cause?: unknown;
}

/** An error with a stable code, a path, and a suggested fix. */
export class NexusError extends Error {
  /** Stable machine-readable error code. */
  readonly code: NexusErrorCode;
  /** Configuration or state path that caused the error, when known. */
  readonly path?: string;
  /** Short instruction that helps the caller fix the problem, when known. */
  readonly hint?: string;

  constructor(code: NexusErrorCode, message: string, options: NexusErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'NexusError';
    this.code = code;
    this.path = options.path;
    this.hint = options.hint;
  }

  /** Returns a plain object with the error fields for logs and transport. */
  toJSON(): {
    name: string;
    code: NexusErrorCode;
    message: string;
    path?: string;
    hint?: string;
    cause?: string;
  } {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      ...(this.path !== undefined ? { path: this.path } : {}),
      ...(this.hint !== undefined ? { hint: this.hint } : {}),
      ...(this.cause !== undefined
        ? { cause: this.cause instanceof Error ? this.cause.message : String(this.cause) }
        : {}),
    };
  }
}

/** True when `error` is a {@link NexusError} from any Nexus3D module. */
export function isNexusError(error: unknown): error is NexusError {
  return error instanceof NexusError;
}

export function toNexusError(
  error: unknown,
  code: NexusErrorCode,
  message: string,
  options: NexusErrorOptions = {},
): NexusError {
  if (error instanceof NexusError) return error;
  return new NexusError(code, message, { ...options, cause: error });
}
