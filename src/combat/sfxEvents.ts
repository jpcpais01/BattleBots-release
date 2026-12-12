/**
 * Sound / haptic event contract (DESIGN 10). The fight code never plays audio itself: it emits these events on the global
 * event bus (`bus.on('sfx:impact', ...)`) and the audio system (src/audio, owned by the meta builder) maps them to sounds.
 * All payloads are plain numbers/strings so emitting never allocates beyond the payload object.
 *
 *  sfx:impact     {force 0..1.5, material, part, x,y,z, crit, fighter}   a hit landed. material: 'armor' | 'metal' | 'core' | 'head' | 'block' | 'limb'
 *  sfx:whoosh     {speed 0.3..2, fighter, x,y,z}                       a strike/kick/dodge swing through the air (louder = heavier)
 *  sfx:servo      {intensity 0..1, fighter}                             short motor whine at the start of a move / pose change
 *  sfx:step       {mass 0..1, fighter, x,z}                             foot plant; mass = normalised bot weight (stomp size)
 *  sfx:explosion  {size 0.3..2, x,y,z}                                  reactor explosion, big bang
 *  sfx:crowd      {kind, intensity 0..1}                                kind: 'cheer' | 'gasp' | 'roar' | 'boo' | 'chant' | 'groan'
 *  sfx:detach     {part, fighter, force}                                a part tore off (metal rip + clatter)
 *  sfx:spark      {intensity, x,y,z}                                    electrical crackle
 *  sfx:block      {fighter, force, parry}                               a blocked hit (clank) / Bulwark parry (bell)
 *  sfx:special    {id, fighter, stage}                                  special move fx: 'haymaker'|'piston'|'jet'|'buzzsaw'|'tesla'|'parry'; stage 'charge'|'fire'
 *  sfx:bell       {kind}                                                'start' | 'end'
 *  sfx:countdown  {n}                                                   3,2,1 then 0 = FIGHT
 *  sfx:beep       {rate, fighter}                                       reactor warning beep (rate rises as it nears explosion)
 *  sfx:ko         {fighter, method}                                     the final blow
 *  sfx:confetti   {}                                                    victory pop
 *  sfx:hover      {gain}                                                stretcher hover hum (call each frame with the current gain; 0 = off)
 *  sfx:ui         {kind}                                                'whoosh' | 'pop' | 'tick' | 'stinger' for callouts
 *  sfx:fall       {fighter, force}                                      body hits the floor (knockdown / KO)
 *  haptic         {kind, force}                                         'light' | 'medium' | 'heavy' | 'success' | 'warning' (also vibrated by core/haptics)
 */
import { bus } from '../core/events';

/** menu / callout sounds (src/audio/sfx.ts `ui`) */
export type UiSoundKind = 'whoosh' | 'pop' | 'tick' | 'stinger' | 'click' | 'back' | 'confirm' | 'error' | 'coin' | 'buy' | 'equip' | 'tab' | 'count' | 'unlock' | 'win' | 'lose' | 'swipe' | 'start';

export type ImpactMaterial = 'armor' | 'metal' | 'core' | 'head' | 'block' | 'limb';

export interface SfxEvents {
  'sfx:impact': { force: number; material: ImpactMaterial; part: string; x: number; y: number; z: number; crit: boolean; fighter: number };
  'sfx:whoosh': { speed: number; fighter: number; x: number; y: number; z: number };
  'sfx:servo': { intensity: number; fighter: number };
  'sfx:step': { mass: number; fighter: number; x: number; z: number };
  'sfx:explosion': { size: number; x: number; y: number; z: number };
  'sfx:crowd': { kind: 'cheer' | 'gasp' | 'roar' | 'boo' | 'chant' | 'groan'; intensity: number };
  'sfx:detach': { part: string; fighter: number; force: number };
  'sfx:spark': { intensity: number; x: number; y: number; z: number };
  'sfx:block': { fighter: number; force: number; parry: boolean };
  'sfx:special': { id: string; fighter: number; stage: 'charge' | 'fire' };
  'sfx:bell': { kind: 'start' | 'end' };
  'sfx:countdown': { n: number };
  'sfx:beep': { rate: number; fighter: number };
  'sfx:ko': { fighter: number; method: string };
  'sfx:confetti': Record<string, never>;
  'sfx:hover': { gain: number };
  'sfx:ui': { kind: UiSoundKind };
  'sfx:fall': { fighter: number; force: number };
  haptic: { kind: 'light' | 'medium' | 'heavy' | 'success' | 'warning'; force: number };
}

/** silenced while the spectator Skip fast-forwards the sim (thousands of events per second would turn the soundtrack into noise) */
let muted = false;
export function muteSfx(on: boolean): void {
  muted = on;
}

/** typed emit helper */
export function sfx<K extends keyof SfxEvents>(type: K, payload: SfxEvents[K]): void {
  if (muted) return;
  bus.emit(type as string, payload);
}

export const SFX_EVENT_NAMES: Array<keyof SfxEvents> = [
  'sfx:impact', 'sfx:whoosh', 'sfx:servo', 'sfx:step', 'sfx:explosion', 'sfx:crowd', 'sfx:detach', 'sfx:spark', 'sfx:block', 'sfx:special',
  'sfx:bell', 'sfx:countdown', 'sfx:beep', 'sfx:ko', 'sfx:confetti', 'sfx:hover', 'sfx:ui', 'sfx:fall', 'haptic',
];
