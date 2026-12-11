import type { BotBuild } from '../bots/data/types';
import { SLOTS } from '../bots/data/types';
import type { GarageScene } from '../scenes/garage';
import { h } from './dom';

/** Rendered head-and-shoulders portraits of opposing bots (the garage studio, one render per distinct build, kept for the session). */
const cache = new Map<string, string>();
const keyOf = (b: BotBuild): string => SLOTS.map((s) => b[s]).join('|');

export const cachedPortrait = (b: BotBuild): string | undefined => cache.get(keyOf(b));

/** render any missing portraits (synchronous, ~tens of ms each); the caller re-sets the garage build / frame afterwards */
export function ensurePortraits(g: GarageScene, builds: BotBuild[]): void {
  for (const b of builds) {
    const k = keyOf(b);
    if (cache.has(k)) continue;
    try {
      cache.set(k, g.renderPortrait(b, 144).toDataURL('image/jpeg', 0.86));
    } catch (e) {
      console.warn('portrait failed', e);
    }
  }
}

/** portrait element for a build, or the initials badge when none could be rendered */
export function portraitEl(b: BotBuild, name: string, big = false): HTMLElement {
  const url = cachedPortrait(b);
  if (!url) return h('span', { class: big ? 'badge-mono' : 'bm' }, name.split(/\s+/).map((w) => w[0]).slice(0, 2).join(''));
  return h('span', { class: 'bp' + (big ? ' lg' : '') }, h('img', { src: url, alt: '', draggable: 'false' }));
}
