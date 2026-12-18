/** @internal Information about an active asset or texture load for registry snapshots. */
export interface RegistryPendingLoad {
  /** Stable cache or sequence key for the load. */
  readonly cacheKey: string;
  /** Requested URL. */
  readonly url: string;
  /** Load phase: model download, model parse, or texture load. */
  readonly phase: 'download' | 'parse' | 'load';
}

/** @internal Information about a failed asset or texture load kept for missing asset detection. */
export interface RegistryFailedLoad {
  /** Stable cache or URL key for the failed load. */
  readonly cacheKey: string;
  /** Requested URL. */
  readonly url: string;
  /** Error code returned by the failed load. */
  readonly code: string;
  /** Error message returned by the failed load. */
  readonly message: string;
}
