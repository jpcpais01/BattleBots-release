/** URL parameter helpers (dev router, debug flags, test hooks). */
const qs = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

export function param(name: string): string | null {
  return qs.get(name);
}

export function paramNum(name: string, fallback: number): number {
  const v = qs.get(name);
  if (v === null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function paramBool(name: string, fallback = false): boolean {
  const v = qs.get(name);
  if (v === null) return fallback;
  return !(v === '0' || v === 'false' || v === 'off');
}

export function allParams(): Record<string, string> {
  const o: Record<string, string> = {};
  qs.forEach((v, k) => (o[k] = v));
  return o;
}
