import { mirrorX } from '../kit';
import type { BuiltPart, HandOut, PartBuilder } from './common';
import type { PartDef, Slot, MakerId } from '../../data/types';
import { getPart } from '../../data/parts';
import * as kodiak from './kodiak';
import * as zephyr from './zephyr';
import * as talon from './talon';
import * as volta from './volta';
import * as aegis from './aegis';
import * as scrapyard from './scrapyard';

type MakerBuilders = { [S in Slot]: PartBuilder<S> };

const MAKERS: Record<MakerId, MakerBuilders> = { kodiak, zephyr, talon, volta, aegis, scrapyard };

export interface BuiltPair {
  /** left side (+X) or the single centered part */
  L: BuiltPart;
  /** mirrored right side (paired slots only) */
  R: BuiltPart | null;
}

const cache = new Map<string, BuiltPair>();

function mirrorHand(h: HandOut): HandOut {
  return {
    geometry: mirrorX(h.geometry),
    bones: h.bones.map((b) => ({ ...b, pos: [-b.pos[0], b.pos[1], b.pos[2]] as [number, number, number] })),
    sockets: Object.fromEntries(Object.entries(h.sockets).map(([k, v]) => [k, [-v[0], v[1], v[2]]])) as HandOut['sockets'],
  };
}

function mirrorPart(p: BuiltPart): BuiltPart {
  const segments: BuiltPart['segments'] = {};
  for (const k of Object.keys(p.segments)) segments[k] = mirrorX(p.segments[k]);
  const sockets: BuiltPart['sockets'] = {};
  for (const k of Object.keys(p.sockets)) sockets[k] = [-p.sockets[k][0], p.sockets[k][1], p.sockets[k][2]];
  return { segments, sockets, hand: p.hand ? mirrorHand(p.hand) : undefined };
}

/** Build (and cache) the procedural geometry of a catalog part. */
export function buildPartGeometry(partOrId: PartDef | string): BuiltPair {
  const part = typeof partOrId === 'string' ? getPart(partOrId) : partOrId;
  const hit = cache.get(part.id);
  if (hit) return hit;
  const builder = MAKERS[part.maker][part.slot] as PartBuilder<Slot>;
  const L = builder(part);
  const paired = part.slot === 'arms' || part.slot === 'fists' || part.slot === 'legs';
  const out: BuiltPair = { L, R: paired ? mirrorPart(L) : null };
  cache.set(part.id, out);
  return out;
}

function disposePair(v: BuiltPair): void {
  for (const p of [v.L, v.R]) {
    if (!p) continue;
    for (const g of Object.values(p.segments)) g.dispose();
    p.hand?.geometry.dispose();
  }
}

/** how many live Bots use each cached part: geometry is freed when the last user lets go (GPU memory returns to baseline) */
const refs = new Map<string, number>();

export function retainPart(id: string): void {
  refs.set(id, (refs.get(id) ?? 0) + 1);
}

export function releasePart(id: string): void {
  const n = (refs.get(id) ?? 0) - 1;
  if (n > 0) {
    refs.set(id, n);
    return;
  }
  refs.delete(id);
  const v = cache.get(id);
  if (!v) return;
  disposePair(v);
  cache.delete(id);
}

export function disposePartCache(): void {
  for (const v of cache.values()) disposePair(v);
  cache.clear();
  refs.clear();
}
