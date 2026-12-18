import { NexusError } from './errors.js';

type Listener<T> = (payload: T) => void;

/** A small typed event emitter. */
export class EventEmitter<Events extends object> {
  private readonly listeners = new Map<keyof Events, Set<(payload: unknown) => void>>();

  on<K extends keyof Events>(event: K, listener: Listener<Events[K]>): () => void {
    if (typeof listener !== 'function') {
      const path = `events.${String(event)}`;
      throw new NexusError('INVALID_OPTION', `${path} must be a function.`, {
        path,
        hint: 'Pass a function as the second argument.',
      });
    }

    let set = this.listeners.get(event);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as (payload: unknown) => void);

    return () => {
      this.off(event, listener);
    };
  }

  once<K extends keyof Events>(event: K, listener: Listener<Events[K]>): () => void {
    if (typeof listener !== 'function') {
      const path = `events.${String(event)}`;
      throw new NexusError('INVALID_OPTION', `${path} must be a function.`, {
        path,
        hint: 'Pass a function as the second argument.',
      });
    }
    const unsubscribe = this.on(event, (payload) => {
      unsubscribe();
      listener(payload);
    });
    return unsubscribe;
  }

  off<K extends keyof Events>(event: K, listener: Listener<Events[K]>): void {
    const set = this.listeners.get(event);
    if (set === undefined) return;
    set.delete(listener as (payload: unknown) => void);
    if (set.size === 0) this.listeners.delete(event);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (set === undefined) return;
    for (const listener of [...set]) {
      listener(payload);
    }
  }

  listenerCount(event: keyof Events): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  removeAll(): void {
    this.listeners.clear();
  }
}
