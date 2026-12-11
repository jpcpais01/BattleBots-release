/**
 * Fixed-step game loop: simulation advances in exact 1/60 s steps, rendering runs once per
 * display frame with an interpolation factor `alpha` between the previous and current sim state.
 *
 * `timeScale` multiplies how much sim time is consumed per real second (hit-stop = ~0,
 * slow-mo = 0.2..0.5). Render-side effects that should keep running (camera shake decay, UI)
 * use the real `frameDt` passed to render().
 */
export const FIXED_DT = 1 / 60;

export interface LoopCallbacks {
  /** fixed step; dt is always FIXED_DT (unscaled "sim seconds") */
  update(dt: number): void;
  /** per displayed frame; alpha in [0,1) interpolates prev->curr sim state; frameDt = real seconds */
  render(alpha: number, frameDt: number): void;
}

export class GameLoop {
  timeScale = 1;
  /** max sim steps per frame; protects against the spiral of death after tab-switch / hitches */
  maxSteps = 5;
  simTime = 0;
  frame = 0;
  running = false;

  private acc = 0;
  private last = 0;
  private raf = 0;
  private cb: LoopCallbacks;
  private boundTick = (t: number): void => this.tick(t);
  /** hit-stop: sim frozen until this real-time timestamp (ms) */
  private freezeUntil = 0;

  constructor(cb: LoopCallbacks) {
    this.cb = cb;
  }

  setCallbacks(cb: LoopCallbacks): void {
    this.cb = cb;
  }

  getCallbacks(): LoopCallbacks {
    return this.cb;
  }

  /** true while a hit-stop freeze is in effect */
  get frozen(): boolean {
    return performance.now() < this.freezeUntil;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.boundTick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** Freeze simulation for `ms` real milliseconds (render keeps going). */
  hitStop(ms: number): void {
    this.freezeUntil = Math.max(this.freezeUntil, performance.now() + ms);
  }

  /** Advance exactly n fixed steps then render (deterministic stepping for tests). */
  stepManual(n = 1): void {
    for (let i = 0; i < n; i++) {
      this.cb.update(FIXED_DT);
      this.simTime += FIXED_DT;
    }
    this.cb.render(0, FIXED_DT);
  }

  private tick(now: number): void {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.boundTick);
    let frameDt = (now - this.last) / 1000;
    this.last = now;
    if (frameDt > 0.25) frameDt = 0.25;
    if (frameDt < 0) frameDt = 0;

    const frozen = now < this.freezeUntil;
    if (!frozen) this.acc += frameDt * this.timeScale;

    let steps = 0;
    while (this.acc >= FIXED_DT && steps < this.maxSteps) {
      this.cb.update(FIXED_DT);
      this.acc -= FIXED_DT;
      this.simTime += FIXED_DT;
      steps++;
    }
    if (steps === this.maxSteps) this.acc = 0; // drop backlog
    this.frame++;
    this.cb.render(this.acc / FIXED_DT, frameDt);
  }
}
