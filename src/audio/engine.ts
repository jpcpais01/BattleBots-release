/**
 * WebAudio core: context, buses, ducking, shared noise buffers. Everything in the game is synthesised, there are no audio
 * assets. The context is created lazily and resumed on the first user gesture (browser autoplay policy).
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  musicBus!: GainNode;
  sfxBus!: GainNode;
  /** ducks the music (and a bit of crowd) under big hits */
  private musicDuck!: GainNode;
  private comp!: DynamicsCompressorNode;
  noise!: AudioBuffer;
  pink!: AudioBuffer;
  vol = { master: 0.9, music: 0.6, sfx: 0.9 };
  unlocked = false;
  private pendingUnlock: Array<() => void> = [];

  /** call from a user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (this.unlocked) {
      void this.ctx?.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.knee.value = 18;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.musicDuck = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.musicBus.connect(this.musicDuck).connect(this.master);
    this.sfxBus.connect(this.master);
    this.master.connect(this.comp).connect(ctx.destination);
    this.noise = this.makeNoise(2, false);
    this.pink = this.makeNoise(3, true);
    this.applyVolumes();
    this.unlocked = true;
    void ctx.resume();
    for (const f of this.pendingUnlock) f();
    this.pendingUnlock = [];
  }

  /** run `fn` once the context exists (immediately if it already does) */
  whenReady(fn: () => void): void {
    if (this.unlocked) fn();
    else this.pendingUnlock.push(fn);
  }

  get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  setVolumes(v: Partial<typeof this.vol>): void {
    Object.assign(this.vol, v);
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.03);
    this.musicBus.gain.setTargetAtTime(this.vol.music * 0.55, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.vol.sfx, t, 0.03);
  }

  /** dip the music for `dur` seconds (1 = silent) */
  duck(amount: number, dur: number): void {
    if (!this.ctx) return;
    const g = this.musicDuck.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(1 - amount, t, 0.012);
    g.setTargetAtTime(1, t + dur, 0.25);
  }

  private makeNoise(seconds: number, pink: boolean): AudioBuffer {
    const ctx = this.ctx!;
    const n = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 22222;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 * 2 - 1;
    };
    if (!pink) for (let i = 0; i < n; i++) d[i] = rnd();
    else {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < n; i++) {
        const w = rnd();
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    }
    return buf;
  }
}

export const audio = new AudioEngine();
