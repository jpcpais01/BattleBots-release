import { Color, Euler, Matrix3, Matrix4, Quaternion, Vector2, Vector3 } from 'three';

/** Generic object pool: acquire() reuses released objects, so steady-state play allocates nothing. */
export class Pool<T> {
  private free: T[] = [];
  private created = 0;

  constructor(
    private factory: () => T,
    private reset?: (o: T) => void,
    prewarm = 0,
  ) {
    for (let i = 0; i < prewarm; i++) this.free.push(this.make());
  }

  private make(): T {
    this.created++;
    return this.factory();
  }

  acquire(): T {
    const o = this.free.pop() ?? this.make();
    return o;
  }

  release(o: T): void {
    this.reset?.(o);
    this.free.push(o);
  }

  get totalCreated(): number {
    return this.created;
  }
}

/** Ring of scratch objects: next() hands out temporaries that stay valid for `size` calls. */
export class ScratchRing<T> {
  private items: T[];
  private i = 0;

  constructor(factory: () => T, size = 16) {
    this.items = Array.from({ length: size }, factory);
  }

  next(): T {
    const o = this.items[this.i];
    this.i = (this.i + 1) % this.items.length;
    return o;
  }
}

/**
 * Shared scratch temporaries for hot paths. Rules: never keep a reference across a function call
 * boundary that may also use the same slot; prefer `v3.next()` for short-lived values.
 */
export const scratch = {
  v3: new ScratchRing(() => new Vector3(), 24),
  v2: new ScratchRing(() => new Vector2(), 8),
  q: new ScratchRing(() => new Quaternion(), 12),
  m4: new ScratchRing(() => new Matrix4(), 8),
  m3: new ScratchRing(() => new Matrix3(), 4),
  e: new ScratchRing(() => new Euler(), 4),
  c: new ScratchRing(() => new Color(), 8),
};
