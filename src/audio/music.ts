import { audio } from './engine';

/** Small step sequencer producing two procedural loops: a moody menu bed and a driving fight track. */

export type TrackName = 'menu' | 'fight' | 'none';

const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

interface Track {
  name: TrackName;
  bpm: number;
  out: GainNode;
  delay: DelayNode;
  step: number;
  next: number;
  timer: number;
  bar: number;
}

let cur: Track | null = null;

function voice(ctx: AudioContext, t: number, type: OscillatorType, f: number, dur: number, peak: number, dest: AudioNode, opts: { atk?: number; lp?: number; detune?: number; send?: AudioNode; sendAmt?: number } = {}): void {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  if (opts.detune) o.detune.value = opts.detune;
  const g = ctx.createGain();
  const atk = opts.atk ?? 0.005;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + atk + dur);
  let n: AudioNode = o;
  if (opts.lp) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = opts.lp;
    lp.Q.value = 0.8;
    o.connect(lp);
    n = lp;
  }
  n.connect(g).connect(dest);
  if (opts.send) {
    const s = ctx.createGain();
    s.gain.value = opts.sendAmt ?? 0.3;
    g.connect(s).connect(opts.send);
  }
  o.start(t);
  o.stop(t + atk + dur + 0.05);
  o.onended = (): void => {
    g.disconnect();
  };
}

function kick(ctx: AudioContext, t: number, dest: AudioNode, amp = 0.9): void {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(amp, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.3);
}

function noiseHit(ctx: AudioContext, t: number, dur: number, peak: number, hp: number, dest: AudioNode, bp = false): void {
  const s = ctx.createBufferSource();
  s.buffer = audio.noise;
  const f = ctx.createBiquadFilter();
  f.type = bp ? 'bandpass' : 'highpass';
  f.frequency.value = hp;
  const g = ctx.createGain();
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(dest);
  s.start(t, Math.random());
  s.stop(t + dur + 0.02);
}

// ---- patterns ---------------------------------------------------------------------------------------

/** menu: A minor, 4 chords x 2 bars. Chord = [root midi, third, fifth, seventh] */
const MENU_CHORDS = [
  [45, 57, 60, 64, 67],
  [41, 53, 57, 60, 64],
  [48, 55, 60, 64, 67],
  [43, 55, 59, 62, 67],
];
const MENU_ARP = [0, 2, 3, 2, 1, 2, 4, 2];

function menuStep(ctx: AudioContext, tr: Track, step: number, t: number): void {
  const beat = 60 / tr.bpm;
  const bar = Math.floor(step / 16);
  const s = step % 16;
  const chord = MENU_CHORDS[Math.floor(bar / 2) % 4];
  if (s === 0 && bar % 2 === 0) {
    for (const n of chord.slice(1, 4)) {
      voice(ctx, t, 'sawtooth', mtof(n), beat * 7.4, 0.028, tr.out, { atk: 0.9, lp: 900, detune: -7 });
      voice(ctx, t, 'sawtooth', mtof(n), beat * 7.4, 0.028, tr.out, { atk: 0.9, lp: 900, detune: 7 });
    }
  }
  if (s === 0 || s === 10) voice(ctx, t, 'sine', mtof(chord[0] - 12), beat * 1.6, 0.2, tr.out, { atk: 0.01 });
  if (s === 0 || s === 8) kick(ctx, t, tr.out, 0.36);
  if (s % 4 === 2) noiseHit(ctx, t, 0.04, 0.05, 7000, tr.out);
  if (s === 12) noiseHit(ctx, t, 0.12, 0.07, 1800, tr.out, true);
  if (s % 2 === 0 && (bar % 4 >= 1)) {
    const n = chord[1 + (MENU_ARP[(s / 2) % 8] % 4)] + 12;
    voice(ctx, t, 'triangle', mtof(n), beat * 0.6, 0.05, tr.out, { atk: 0.004, lp: 3200, send: tr.delay, sendAmt: 0.55 });
  }
}

/** fight: D minor, driving. 8-bar loop. */
const FIGHT_ROOTS = [38, 38, 34, 36, 38, 38, 34, 33];
const FIGHT_CHORD: Array<[number, number, number]> = [
  [62, 65, 69], [62, 65, 69], [58, 62, 65], [60, 64, 67], [62, 65, 69], [62, 65, 69], [58, 62, 65], [57, 61, 64],
];
const BASS_PAT = [0, 0, 12, 0, 0, 12, 0, 7, 0, 0, 12, 0, 0, 7, 10, 0];
const LEAD = [0, 3, 7, 12, 7, 3, 0, 3, 5, 8, 12, 8, 5, 3, 0, 5];

function fightStep(ctx: AudioContext, tr: Track, step: number, t: number): void {
  const beat = 60 / tr.bpm;
  const bar = Math.floor(step / 16) % 8;
  const s = step % 16;
  const root = FIGHT_ROOTS[bar];
  if (s % 4 === 0) kick(ctx, t, tr.out, 0.8);
  if (s === 4 || s === 12) {
    noiseHit(ctx, t, 0.14, 0.2, 1500, tr.out, true);
    voice(ctx, t, 'triangle', 190, 0.1, 0.22, tr.out, { atk: 0.001 });
  }
  if (s % 2 === 0) noiseHit(ctx, t, 0.03, s % 4 === 2 ? 0.09 : 0.04, 8000, tr.out);
  else if (tr.bar % 4 === 3) noiseHit(ctx, t, 0.02, 0.03, 9000, tr.out);
  if (BASS_PAT[s] !== undefined && s % 2 === 0) {
    const n = root + BASS_PAT[s];
    voice(ctx, t, 'sawtooth', mtof(n), beat * 0.42, 0.13, tr.out, { atk: 0.003, lp: 520 + (bar % 2) * 180 });
  }
  if (s === 2 || s === 6 || s === 10 || s === 14) {
    if (bar % 2 === 1 || s === 10) for (const n of FIGHT_CHORD[bar]) voice(ctx, t, 'sawtooth', mtof(n), beat * 0.3, 0.03, tr.out, { atk: 0.003, lp: 2200, send: tr.delay, sendAmt: 0.25 });
  }
  if (tr.bar >= 4 && s % 1 === 0) {
    const n = root + 24 + LEAD[s];
    voice(ctx, t, 'square', mtof(n), beat * 0.22, 0.026, tr.out, { atk: 0.002, lp: 3000, send: tr.delay, sendAmt: 0.4 });
  }
  if (s === 0 && bar === 0) noiseHit(ctx, t, 0.5, 0.06, 4000, tr.out);
}

// ---- transport --------------------------------------------------------------------------------------

function start(name: Exclude<TrackName, 'none'>): void {
  const ctx = audio.ctx!;
  const out = ctx.createGain();
  out.gain.value = 0;
  const delay = ctx.createDelay(1.5);
  const bpm = name === 'menu' ? 88 : 140;
  delay.delayTime.value = (60 / bpm) * 0.75;
  const fb = ctx.createGain();
  fb.gain.value = 0.38;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2600;
  delay.connect(lp).connect(fb).connect(delay);
  lp.connect(out);
  out.connect(audio.musicBus);
  const tr: Track = { name, bpm, out, delay, step: 0, next: ctx.currentTime + 0.08, timer: 0, bar: 0 };
  const stepLen = 60 / bpm / 4;
  tr.timer = window.setInterval(() => {
    const c = audio.ctx;
    if (!c) return;
    while (tr.next < c.currentTime + 0.18) {
      if (name === 'menu') menuStep(c, tr, tr.step, tr.next);
      else fightStep(c, tr, tr.step, tr.next);
      tr.step++;
      if (tr.step % 16 === 0) tr.bar++;
      tr.next += stepLen;
    }
  }, 45);
  out.gain.setTargetAtTime(1, ctx.currentTime, 0.5);
  cur = tr;
}

function stop(tr: Track): void {
  const ctx = audio.ctx;
  clearInterval(tr.timer);
  if (!ctx) return;
  tr.out.gain.setTargetAtTime(0, ctx.currentTime, 0.18);
  window.setTimeout(() => {
    tr.out.disconnect();
    tr.delay.disconnect();
  }, 1600);
}

export const music = {
  get current(): TrackName {
    return cur?.name ?? 'none';
  },
  wanted: 'none' as TrackName,
  play(name: TrackName): void {
    this.wanted = name;
    audio.whenReady(() => {
      if (this.wanted !== name) return;
      if ((cur?.name ?? 'none') === name) return;
      if (cur) stop(cur);
      cur = null;
      if (name !== 'none') start(name);
    });
  },
};
