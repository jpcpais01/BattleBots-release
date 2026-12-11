import type * as M from './match';

export type { MatchContext, MatchOptions, MatchResult } from './match';

/**
 * Lazy front door to the fight code. The combat sim, animation library, fight HUD, arena and victory / stretcher scenes live in
 * their own chunk that is fetched when the first match starts (and prefetched once the menu is idle), so the menu boots without
 * parsing any of it.
 */
let mod: typeof M | null = null;

export async function loadMatchModule(): Promise<typeof M> {
  return (mod ??= await import('./match'));
}

export async function startMatch(ctx: M.MatchContext, opts: M.MatchOptions): Promise<M.MatchResult> {
  return (await loadMatchModule()).startMatch(ctx, opts);
}

/** pause / resume the running match (a no-op when no match was ever started) */
export function pauseMatch(on: boolean): void {
  mod?.pauseMatch(on);
}

export function quitMatch(): void {
  mod?.quitMatch();
}
