let nextId = 0;

/** Creates a short, stable id for a public handle. */
export function createId(prefix: string): string {
  nextId += 1;
  return `${prefix}-${nextId}`;
}
