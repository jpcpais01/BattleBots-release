import { bus } from '../core/events';
import { audio } from './engine';

/** Procedural one-shot voices. Every voice is a tiny node graph that disconnects itself when it ends. */

type Ctx = AudioContext;
const RATIOS_PLATE = [1, 2.32, 4.25, 6.63, 9.38];
const RATIOS_BELL = [1, 2.0, 3.01, 4.16, 5.43];

let live = 0;
const MAX_VOICES = 36;
const lastAt: Record<string, number> = {};

/** rate limit per voice kind (seconds) so a flurry of events does not pile up */
function gate(kind: string, minGap: number): boolean {
  const t = audio.now;
  if (t - (lastAt[kind] ?? -9) < minGap) return false;
  lastAt[kind] = t;
  return live < MAX_VOICES;
}

function out(ctx: Ctx, pan = 0): AudioNode {
  if (Math.abs(pan) > 0.02 && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(audio.sfxBus);
    return p;
  }
  return audio.sfxBus;
}

function track(node: AudioScheduledSourceNode, extra?: AudioNode[]): void {
  live++;
  node.addEventListener('ended', () => {
    live--;
    if (extra) for (const n of extra) n.disconnect();
  });
}

function env(g: GainNode, t: number, atk: number, peak: number, dec: number): void {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + atk + dec);
}

function noiseBurst(ctx: Ctx, t: number, dur: number, peak: number, filt: { type: BiquadFilterType; f: number; f2?: number; q?: number }, dest: AudioNode, atk = 0.002): void {
  const src = ctx.createBufferSource();
  src.buffer = audio.noise;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = filt.type;
  bp.frequency.setValueAtTime(filt.f, t);
  if (filt.f2) bp.frequency.exponentialRampToValueAtTime(filt.f2, t + dur);
  bp.Q.value = filt.q ?? 1;
  const g = ctx.createGain();
  env(g, t, atk, peak, dur);
  src.connect(bp).connect(g).connect(dest);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + atk + 0.05);
  track(src, [bp, g]);
}

function tone(ctx: Ctx, t: number, type: OscillatorType, f: number, f2: number, dur: number, peak: number, dest: AudioNode, atk = 0.004): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur);
  const g = ctx.createGain();
  env(g, t, atk, peak, dur);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + atk + dur + 0.05);
  track(o, [g]);
  return o;
}

function partials(ctx: Ctx, t: number, base: number, ratios: number[], dur: number, peak: number, dest: AudioNode): void {
  for (let i = 0; i < ratios.length; i++) {
    const d = dur * (1 - i * 0.14);
    tone(ctx, t, 'sine', base * ratios[i] * (1 + (Math.random() - 0.5) * 0.01), base * ratios[i], d, peak / (1 + i * 0.9), dest, 0.001);
  }
}

const MAT_BASE: Record<string, { f: number; nf: number; q: number; ring: number }> = {
  armor: { f: 210, nf: 900, q: 0.9, ring: 0.5 },
  metal: { f: 430, nf: 2400, q: 1.4, ring: 0.9 },
  core: { f: 150, nf: 600, q: 0.7, ring: 0.3 },
  head: { f: 340, nf: 1700, q: 1.2, ring: 0.7 },
  limb: { f: 290, nf: 1300, q: 1.1, ring: 0.55 },
  block: { f: 620, nf: 3200, q: 1.8, ring: 1.0 },
};

export function impact(force: number, material: string, crit: boolean, x: number): void {
  const ctx = audio.ctx;
  if (!ctx || !gate('impact', 0.03)) return;
  const t = ctx.currentTime;
  const f = Math.min(1.5, Math.max(0.1, force));
  const m = MAT_BASE[material] ?? MAT_BASE.armor;
  const d = out(ctx, x / 6);
  // body thump
  tone(ctx, t, 'sine', 150 - f * 20, 38, 0.1 + f * 0.16, 0.5 * f, d, 0.002);
  // crack / noise
  noiseBurst(ctx, t, 0.05 + f * 0.09, 0.55 * f, { type: 'bandpass', f: m.nf, f2: m.nf * 0.4, q: m.q }, d, 0.001);
  // metallic ring
  partials(ctx, t, m.f * (0.9 + Math.random() * 0.25), RATIOS_PLATE, 0.12 + m.ring * 0.4 * f, 0.13 * m.ring * (0.4 + f), d);
  if (crit) {
    partials(ctx, t + 0.01, 1480, RATIOS_BELL, 0.5, 0.07, d);
    noiseBurst(ctx, t, 0.1, 0.25, { type: 'highpass', f: 5000, q: 0.5 }, d);
  }
  if (f > 0.85) audio.duck(0.32, 0.22);
}

export function whoosh(speed: number, x: number): void {
  const ctx = audio.ctx;
  if (!ctx || !gate('whoosh', 0.05)) return;
  const t = ctx.currentTime;
  const s = Math.min(2, Math.max(0.3, speed));
  noiseBurst(ctx, t, 0.16 + 0.1 * s, 0.1 + 0.12 * s, { type: 'bandpass', f: 350 + s * 250, f2: 1500 + s * 900, q: 0.8 }, out(ctx, x / 6), 0.05);
}

export function servo(intensity: number): void {
  const ctx = audio.ctx;
  if (!ctx || !gate('servo', 0.09)) return;
  const t = ctx.currentTime;
  const i = Math.min(1, Math.max(0.1, intensity));
  const o = tone(ctx, t, 'sawtooth', 160 + i * 90, 260 + i * 130, 0.14, 0.022 + 0.03 * i, audio.sfxBus, 0.03);
  void o;
}

export function step(mass: number, x: number): void {
  const ctx = audio.ctx;
  if (!ctx || !gate('step', 0.06)) return;
  const t = ctx.currentTime;
  const m = Math.min(1.2, Math.max(0.1, mass));
  const d = out(ctx, x / 6);
  tone(ctx, t, 'sine', 95 - 25 * m, 34, 0.1 + 0.12 * m, 0.22 + 0.28 * m, d, 0.002);
  noiseBurst(ctx, t, 0.06 + 0.04 * m, 0.1 + 0.16 * m, { type: 'lowpass', f: 700 + 600 * m, f2: 200, q: 0.7 }, d, 0.001);
  if (m > 0.55) partials(ctx, t, 160, RATIOS_PLATE, 0.09, 0.018 * m, d);
}

export function sparkCrackle(intensity: number): void {
  const ctx = audio.ctx;
  if (!ctx || !gate('spark', 0.08)) return;
  const t = ctx.currentTime;
  const n = 3 + Math.round(intensity * 8);
  for (let i = 0; i < n; i++) noiseBurst(ctx, t + Math.random() * 0.3, 0.012 + Math.random() * 0.02, 0.1 + intensity * 0.1, { type: 'highpass', f: 3500 + Math.random() * 3000, q: 0.6 }, audio.sfxBus, 0.0005);
}

export function explosion(size: number): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  const s = Math.min(2, Math.max(0.5, size));
  noiseBurst(ctx, t, 1.4 * s, 0.9, { type: 'lowpass', f: 4200, f2: 90, q: 0.8 }, audio.sfxBus, 0.004);
  noiseBurst(ctx, t, 0.5, 0.5, { type: 'bandpass', f: 1800, f2: 300, q: 0.6 }, audio.sfxBus, 0.001);
  tone(ctx, t, 'sine', 90, 24, 1.2 * s, 0.95, audio.sfxBus, 0.003);
  tone(ctx, t + 0.02, 'triangle', 210, 40, 0.5, 0.35, audio.sfxBus, 0.003);
  for (let i = 0; i < 14; i++) noiseBurst(ctx, t + 0.25 + Math.random() * 1.1, 0.02 + Math.random() * 0.03, 0.06, { type: 'highpass', f: 2500 + Math.random() * 3000 }, audio.sfxBus, 0.001);
  audio.duck(0.75, 1.1);
}

export function detach(force: number): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  noiseBurst(ctx, t, 0.38, 0.55, { type: 'bandpass', f: 2800, f2: 400, q: 2.5 }, audio.sfxBus, 0.002);
  tone(ctx, t, 'sawtooth', 380, 70, 0.28, 0.16, audio.sfxBus, 0.002);
  partials(ctx, t + 0.04, 260, RATIOS_PLATE, 0.5, 0.2, audio.sfxBus);
  for (let i = 0; i < 4; i++) partials(ctx, t + 0.25 + i * 0.12 + Math.random() * 0.05, 300 + Math.random() * 400, RATIOS_PLATE, 0.18, 0.06 * (1 - i * 0.2), audio.sfxBus);
  audio.duck(0.5, 0.5 + force * 0.2);
}

export function block(force: number, parry: boolean): void {
  const ctx = audio.ctx;
  if (!ctx || !gate('block', 0.05)) return;
  const t = ctx.currentTime;
  if (parry) {
    partials(ctx, t, 880, RATIOS_BELL, 1.1, 0.24, audio.sfxBus);
    noiseBurst(ctx, t, 0.08, 0.4, { type: 'highpass', f: 4000 }, audio.sfxBus, 0.001);
    audio.duck(0.4, 0.4);
  } else {
    partials(ctx, t, 520 + force * 120, RATIOS_PLATE, 0.2 + 0.2 * force, 0.17, audio.sfxBus);
    noiseBurst(ctx, t, 0.05, 0.3, { type: 'bandpass', f: 3000, q: 1.5 }, audio.sfxBus, 0.001);
  }
}

export function special(id: string, stage: string): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  if (stage === 'charge') {
    tone(ctx, t, 'sawtooth', 120, 520, 0.55, 0.07, audio.sfxBus, 0.1);
    return;
  }
  switch (id) {
    case 'haymaker':
      noiseBurst(ctx, t, 0.4, 0.4, { type: 'bandpass', f: 300, f2: 1500, q: 0.7 }, audio.sfxBus, 0.12);
      break;
    case 'piston':
      noiseBurst(ctx, t, 0.35, 0.5, { type: 'highpass', f: 2000, f2: 600 }, audio.sfxBus, 0.002);
      tone(ctx, t, 'square', 90, 40, 0.18, 0.22, audio.sfxBus);
      break;
    case 'jet':
      noiseBurst(ctx, t, 0.7, 0.45, { type: 'bandpass', f: 900, f2: 2600, q: 0.6 }, audio.sfxBus, 0.05);
      break;
    case 'buzzsaw':
    case 'buzz':
      tone(ctx, t, 'sawtooth', 520, 1250, 0.5, 0.1, audio.sfxBus, 0.03);
      sparkCrackle(1);
      break;
    case 'tesla':
      sparkCrackle(1);
      tone(ctx, t, 'sawtooth', 1800, 90, 0.35, 0.12, audio.sfxBus, 0.002);
      noiseBurst(ctx, t, 0.3, 0.3, { type: 'bandpass', f: 4000, q: 3 }, audio.sfxBus, 0.001);
      break;
    case 'quake':
      tone(ctx, t, 'sine', 90, 24, 0.9, 0.5, audio.sfxBus, 0.002);
      noiseBurst(ctx, t, 0.8, 0.6, { type: 'lowpass', f: 1800, f2: 90 }, audio.sfxBus, 0.002);
      partials(ctx, t, 140, RATIOS_PLATE, 0.9, 0.25, audio.sfxBus);
      break;
    case 'knee':
      noiseBurst(ctx, t, 0.5, 0.5, { type: 'bandpass', f: 1200, f2: 3400, q: 0.7 }, audio.sfxBus, 0.03);
      tone(ctx, t, 'square', 200, 60, 0.2, 0.2, audio.sfxBus);
      break;
    case 'blade':
      tone(ctx, t, 'sawtooth', 900, 2600, 0.3, 0.1, audio.sfxBus, 0.01);
      partials(ctx, t, 1500, RATIOS_PLATE, 0.3, 0.15, audio.sfxBus);
      break;
    case 'sweep':
      sparkCrackle(1);
      noiseBurst(ctx, t, 0.35, 0.3, { type: 'bandpass', f: 2600, f2: 800, q: 1 }, audio.sfxBus, 0.01);
      break;
    case 'ram':
      noiseBurst(ctx, t, 0.6, 0.55, { type: 'lowpass', f: 900, f2: 200 }, audio.sfxBus, 0.04);
      tone(ctx, t, 'square', 70, 45, 0.5, 0.2, audio.sfxBus);
      break;
    case 'flame':
      noiseBurst(ctx, t, 0.75, 0.5, { type: 'bandpass', f: 600, f2: 1800, q: 0.5 }, audio.sfxBus, 0.06);
      break;
    case 'parry':
      partials(ctx, t, 980, RATIOS_PLATE, 0.5, 0.2, audio.sfxBus);
      tone(ctx, t, 'sine', 1400, 700, 0.25, 0.1, audio.sfxBus);
      break;
    default:
      partials(ctx, t, 660, RATIOS_BELL, 0.6, 0.13, audio.sfxBus);
  }
}

export function bell(kind: 'start' | 'end'): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  const n = kind === 'start' ? 2 : 3;
  for (let i = 0; i < n; i++) partials(ctx, t + i * 0.2, 740, RATIOS_BELL, 1.4, 0.22, audio.sfxBus);
  audio.duck(0.35, 0.6);
}

export function countdown(n: number): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  if (n > 0) {
    tone(ctx, t, 'square', 520, 520, 0.16, 0.12, audio.sfxBus, 0.003);
    tone(ctx, t, 'sine', 260, 260, 0.2, 0.2, audio.sfxBus, 0.003);
  } else {
    tone(ctx, t, 'square', 1040, 1040, 0.5, 0.14, audio.sfxBus, 0.003);
    tone(ctx, t, 'sawtooth', 520, 520, 0.5, 0.1, audio.sfxBus, 0.003);
    partials(ctx, t, 520, RATIOS_BELL, 0.8, 0.14, audio.sfxBus);
    noiseBurst(ctx, t, 0.5, 0.3, { type: 'lowpass', f: 3000, f2: 200 }, audio.sfxBus);
  }
}

export function beep(rate: number): void {
  const ctx = audio.ctx;
  if (!ctx || !gate('beep', 0.05)) return;
  tone(ctx, ctx.currentTime, 'square', 1500 + rate * 500, 1500 + rate * 500, 0.08, 0.1, audio.sfxBus, 0.002);
}

export function ko(): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(ctx, t, 'sine', 110, 28, 0.9, 0.9, audio.sfxBus, 0.002);
  noiseBurst(ctx, t, 0.5, 0.7, { type: 'lowpass', f: 2500, f2: 120 }, audio.sfxBus, 0.001);
  partials(ctx, t, 200, RATIOS_PLATE, 0.8, 0.3, audio.sfxBus);
  audio.duck(0.7, 0.9);
}

export function fall(force: number): void {
  const ctx = audio.ctx;
  if (!ctx || !gate('fall', 0.1)) return;
  const t = ctx.currentTime;
  const f = Math.min(1.2, 0.3 + force);
  tone(ctx, t, 'sine', 80, 28, 0.35, 0.6 * f, audio.sfxBus, 0.002);
  noiseBurst(ctx, t, 0.3, 0.45 * f, { type: 'lowpass', f: 1200, f2: 150 }, audio.sfxBus, 0.001);
  partials(ctx, t, 150, RATIOS_PLATE, 0.4, 0.1 * f, audio.sfxBus);
}

export function confetti(): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  noiseBurst(ctx, t, 0.12, 0.5, { type: 'bandpass', f: 900, f2: 300, q: 1 }, audio.sfxBus, 0.001);
  tone(ctx, t, 'sine', 200, 60, 0.15, 0.4, audio.sfxBus, 0.001);
  for (let i = 0; i < 18; i++) noiseBurst(ctx, t + 0.05 + Math.random() * 0.6, 0.03, 0.05, { type: 'highpass', f: 5000 + Math.random() * 4000 }, audio.sfxBus, 0.001);
}

// ---- stretcher hover hum (persistent voice) ---------------------------------------------------------

let hover: { g: GainNode; o1: OscillatorNode; o2: OscillatorNode } | null = null;
export function hoverHum(gain: number): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  if (!hover) {
    if (gain <= 0.001) return;
    const g = ctx.createGain();
    g.gain.value = 0;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'triangle';
    o1.frequency.value = 78;
    o2.frequency.value = 156.6;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g).connect(audio.sfxBus);
    o1.start();
    o2.start();
    hover = { g, o1, o2 };
  }
  hover.g.gain.setTargetAtTime(Math.min(1, gain) * 0.07, ctx.currentTime, 0.1);
  if (gain <= 0.001) {
    const h = hover;
    hover = null;
    window.setTimeout(() => {
      h.o1.stop();
      h.o2.stop();
      h.g.disconnect();
    }, 400);
  }
}

// ---- UI sounds --------------------------------------------------------------------------------------

export type UiKind = 'whoosh' | 'pop' | 'tick' | 'stinger' | 'click' | 'back' | 'confirm' | 'error' | 'coin' | 'buy' | 'equip' | 'tab' | 'count' | 'unlock' | 'win' | 'lose' | 'swipe' | 'start';

export function ui(kind: UiKind): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  if (kind !== 'count' && !gate('ui' + kind, 0.04)) return;
  const t = ctx.currentTime;
  const d = audio.sfxBus;
  switch (kind) {
    case 'tick':
    case 'tab':
      tone(ctx, t, 'square', 1500, 1100, 0.035, 0.06, d, 0.001);
      break;
    case 'click':
      tone(ctx, t, 'square', 900, 520, 0.05, 0.09, d, 0.001);
      tone(ctx, t, 'sine', 180, 90, 0.07, 0.2, d, 0.001);
      break;
    case 'back':
      tone(ctx, t, 'square', 600, 340, 0.07, 0.08, d, 0.001);
      tone(ctx, t, 'sine', 160, 80, 0.08, 0.16, d, 0.001);
      break;
    case 'confirm':
      tone(ctx, t, 'square', 660, 660, 0.07, 0.09, d, 0.001);
      tone(ctx, t + 0.07, 'square', 990, 990, 0.14, 0.09, d, 0.001);
      tone(ctx, t, 'sine', 150, 70, 0.1, 0.25, d, 0.001);
      break;
    case 'start':
      noiseBurst(ctx, t, 0.5, 0.35, { type: 'bandpass', f: 300, f2: 3000, q: 0.7 }, d, 0.08);
      partials(ctx, t + 0.08, 330, RATIOS_BELL, 1.0, 0.16, d);
      tone(ctx, t, 'sine', 90, 45, 0.5, 0.5, d, 0.002);
      break;
    case 'error':
      tone(ctx, t, 'sawtooth', 160, 120, 0.12, 0.12, d, 0.002);
      tone(ctx, t + 0.1, 'sawtooth', 130, 90, 0.16, 0.12, d, 0.002);
      break;
    case 'whoosh':
    case 'swipe':
      noiseBurst(ctx, t, 0.32, kind === 'swipe' ? 0.12 : 0.22, { type: 'bandpass', f: 400, f2: 3200, q: 0.7 }, d, 0.1);
      break;
    case 'pop':
      tone(ctx, t, 'sine', 420, 800, 0.08, 0.18, d, 0.002);
      break;
    case 'stinger':
      for (const [i, f] of [220, 277.2, 329.6, 440].entries()) tone(ctx, t + i * 0.02, 'sawtooth', f, f, 0.6, 0.07, d, 0.005);
      tone(ctx, t, 'sine', 80, 40, 0.5, 0.5, d, 0.002);
      break;
    case 'coin':
      tone(ctx, t, 'square', 1318, 1318, 0.06, 0.06, d, 0.001);
      tone(ctx, t + 0.06, 'square', 1760, 1760, 0.16, 0.06, d, 0.001);
      break;
    case 'count':
      tone(ctx, t, 'square', 1200 + Math.random() * 300, 1200, 0.02, 0.035, d, 0.001);
      break;
    case 'buy':
      tone(ctx, t, 'sine', 160, 60, 0.15, 0.4, d, 0.001);
      noiseBurst(ctx, t, 0.06, 0.3, { type: 'bandpass', f: 3000, q: 2 }, d, 0.001);
      for (const [i, f] of [1318, 1568, 2093].entries()) tone(ctx, t + 0.08 + i * 0.07, 'triangle', f, f, 0.2, 0.08, d, 0.001);
      break;
    case 'equip':
      tone(ctx, t, 'sine', 220, 70, 0.14, 0.5, d, 0.001);
      noiseBurst(ctx, t, 0.07, 0.4, { type: 'bandpass', f: 2600, q: 3 }, d, 0.001);
      partials(ctx, t + 0.04, 520, RATIOS_PLATE, 0.3, 0.14, d);
      sparkCrackle(0.7);
      break;
    case 'unlock':
      for (const [i, f] of [523, 659, 784, 1046].entries()) tone(ctx, t + i * 0.09, 'triangle', f, f, 0.5, 0.1, d, 0.004);
      partials(ctx, t + 0.3, 1046, RATIOS_BELL, 1.2, 0.1, d);
      break;
    case 'win':
      for (const [i, f] of [392, 523, 659, 784, 1046].entries()) tone(ctx, t + i * 0.1, 'sawtooth', f, f, 0.7, 0.07, d, 0.005);
      partials(ctx, t + 0.4, 784, RATIOS_BELL, 1.6, 0.12, d);
      break;
    case 'lose':
      for (const [i, f] of [392, 349, 311, 262].entries()) tone(ctx, t + i * 0.16, 'triangle', f, f * 0.97, 0.5, 0.1, d, 0.005);
      break;
  }
}

// ---- crowd ------------------------------------------------------------------------------------------

let bed: { g: GainNode; bp: BiquadFilterNode; src: AudioBufferSourceNode; lfo: OscillatorNode } | null = null;
let excite = 0;

export function crowdBed(on: boolean): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  if (on && !bed) {
    const src = ctx.createBufferSource();
    src.buffer = audio.pink;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 650;
    bp.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.17;
    const lg = ctx.createGain();
    lg.gain.value = 120;
    lfo.connect(lg).connect(bp.frequency);
    src.connect(bp).connect(g).connect(audio.sfxBus);
    src.start();
    lfo.start();
    bed = { g, bp, src, lfo };
    g.gain.setTargetAtTime(0.16, ctx.currentTime, 0.8);
  } else if (!on && bed) {
    const b = bed;
    bed = null;
    b.g.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    window.setTimeout(() => {
      b.src.stop();
      b.lfo.stop();
      b.g.disconnect();
    }, 1800);
  }
}

/** per-frame-ish: decays excitement and rides the bed volume */
export function crowdTick(dt: number): void {
  const ctx = audio.ctx;
  if (!ctx || !bed) return;
  excite = Math.max(0, excite - dt * 0.4);
  bed.g.gain.setTargetAtTime(0.1 + excite * 0.22, ctx.currentTime, 0.2);
  bed.bp.frequency.setTargetAtTime(600 + excite * 500, ctx.currentTime, 0.3);
}

export function crowd(kind: string, intensity: number): void {
  const ctx = audio.ctx;
  if (!ctx) return;
  excite = Math.min(1, excite + intensity * 0.35);
  if (!bed && kind !== 'chant') crowdBed(true);
  if (!gate('crowd' + kind, kind === 'cheer' ? 0.35 : 0.8)) return;
  const t = ctx.currentTime;
  const i = Math.min(1, Math.max(0.15, intensity));
  const d = audio.sfxBus;
  switch (kind) {
    case 'cheer':
      noiseBurst(ctx, t, 0.9 + i * 0.5, 0.16 + 0.16 * i, { type: 'bandpass', f: 700, f2: 1500, q: 0.6 }, d, 0.12);
      break;
    case 'roar':
      noiseBurst(ctx, t, 1.6 + i, 0.24 + 0.2 * i, { type: 'bandpass', f: 500, f2: 1300, q: 0.5 }, d, 0.25);
      tone(ctx, t, 'sawtooth', 160, 200, 1.2, 0.025, d, 0.3);
      break;
    case 'gasp':
      noiseBurst(ctx, t, 0.55, 0.2, { type: 'bandpass', f: 800, f2: 2400, q: 1.2 }, d, 0.18);
      break;
    case 'boo':
    case 'groan': {
      const o = tone(ctx, t, 'sawtooth', 180, 120, 1.2, 0.04, d, 0.25);
      void o;
      noiseBurst(ctx, t, 1.2, 0.12, { type: 'bandpass', f: 380, q: 1.5 }, d, 0.3);
      break;
    }
    case 'chant':
      for (let k = 0; k < 6; k++) noiseBurst(ctx, t + k * 0.32, 0.18, 0.12, { type: 'bandpass', f: k % 2 ? 480 : 620, q: 1.2 }, d, 0.03);
      break;
  }
}

// ---- event wiring -----------------------------------------------------------------------------------

type P = Record<string, number | string | boolean>;

/** subscribe to the M2 sfx event contract (src/combat/sfxEvents.ts) */
export function installSfx(): void {
  const on = (name: string, fn: (p: P) => void): void => {
    bus.on(name, ((p: P) => {
      if (audio.unlocked) fn(p);
    }) as never);
  };
  on('sfx:impact', (p) => impact(p.force as number, p.material as string, !!p.crit, p.x as number));
  on('sfx:whoosh', (p) => whoosh(p.speed as number, p.x as number));
  on('sfx:servo', (p) => servo(p.intensity as number));
  on('sfx:step', (p) => step(p.mass as number, p.x as number));
  on('sfx:explosion', (p) => explosion(p.size as number));
  on('sfx:crowd', (p) => crowd(p.kind as string, p.intensity as number));
  on('sfx:detach', (p) => detach(p.force as number));
  on('sfx:spark', (p) => sparkCrackle(p.intensity as number));
  on('sfx:block', (p) => block(p.force as number, !!p.parry));
  on('sfx:special', (p) => special(p.id as string, p.stage as string));
  on('sfx:bell', (p) => bell(p.kind as 'start' | 'end'));
  on('sfx:countdown', (p) => countdown(p.n as number));
  on('sfx:beep', (p) => beep(p.rate as number));
  on('sfx:ko', () => ko());
  on('sfx:confetti', () => confetti());
  on('sfx:hover', (p) => hoverHum(p.gain as number));
  on('sfx:ui', (p) => ui(p.kind as UiKind));
  on('sfx:fall', (p) => fall(p.force as number));
}
