/** Tiny typed event bus. emit() allocates nothing; handlers may unsubscribe while emitting. */
export type Handler<P> = (payload: P) => void;

export class EventBus<E extends object> {
  private map = new Map<keyof E, Handler<never>[]>();

  on<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void {
    const list = this.map.get(type);
    // copy-on-write so emit() can iterate the live array without copying
    this.map.set(type, list ? [...list, fn as Handler<never>] : [fn as Handler<never>]);
    return () => this.off(type, fn);
  }

  once<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void {
    const off = this.on(type, (p) => {
      off();
      fn(p);
    });
    return off;
  }

  off<K extends keyof E>(type: K, fn: Handler<E[K]>): void {
    const list = this.map.get(type);
    if (!list) return;
    this.map.set(
      type,
      list.filter((h) => h !== (fn as Handler<never>)),
    );
  }

  emit<K extends keyof E>(type: K, payload: E[K]): void {
    const list = this.map.get(type);
    if (!list) return;
    for (let i = 0; i < list.length; i++) (list[i] as Handler<E[K]>)(payload);
  }

  clear(): void {
    this.map.clear();
  }
}

/** Global game events (extended by later milestones). */
export interface GameEvents {
  sceneChange: { from: string | null; to: string };
  qualityChange: { tier: string; scale: number };
  resize: { width: number; height: number; pixelRatio: number };
  hit: { fighter: number; part: string; force: number };
  [k: string]: unknown;
}

export const bus = new EventBus<GameEvents>();
