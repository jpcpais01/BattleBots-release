import { haptics } from '../core/haptics';
import type { Fighter } from './fighter';
import type { FighterInput } from './types';

/**
 * Player controls (DESIGN 7.1): floating left joystick + right button cluster (JAB / HEAVY / KICK / BLOCK hold /
 * SPECIAL with an energy ring / DODGE) with correct multitouch (every control owns its own pointer id), keyboard
 * (WASD, J jab, K heavy, L kick, Space block, U special, Shift dodge) and gamepad. Movement is camera-relative: the stick
 * direction on screen is converted into the fighter's frame, so "right" always walks toward the screen-right.
 */
export class PlayerControls {
  enabled = true;
  /** camera azimuth (rad from +Z) for camera-relative movement */
  camAz = 0;
  private fighter: Fighter | null = null;
  private readonly el: HTMLElement;
  private stickEl: HTMLElement;
  private knobEl: HTMLElement;
  private zone: HTMLElement;
  private btn: Record<string, HTMLElement> = {};
  private ring: SVGCircleElement;
  private keys = new Set<string>();
  private stickPid = -1;
  private sx = 0;
  private sy = 0;
  private svx = 0;
  private svy = 0;
  private blockTouch = new Set<number>();
  private pad = false;
  private unsub: Array<() => void> = [];
  private touchUi: boolean;
  /** true when the on-screen touch controls are in use (keyboard / pad hints otherwise) */
  get isTouch(): boolean {
    return this.touchUi;
  }
  private input: FighterInput;
  private specialReady = false;
  private visible = true;

  constructor(root: HTMLElement, input: FighterInput, _hud?: unknown) {
    this.input = input;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const q = new URLSearchParams(location.search);
    this.touchUi = coarse || q.get('touch') === '1' || 'ontouchstart' in window;
    const el = document.createElement('div');
    el.className = 'bb-ctl' + (this.touchUi ? ' bb-touch' : ' bb-kbd');
    el.innerHTML = `
      <div class="bb-zone"></div>
      <div class="bb-stick"><div class="bb-base"></div><div class="bb-knob"></div></div>
      <div class="bb-btns">
        <div class="bb-b bb-special" data-k="special"><svg viewBox="0 0 64 64"><circle class="bb-ring-bg" cx="32" cy="32" r="29"/><circle class="bb-ring" cx="32" cy="32" r="29"/></svg><span>SPECIAL</span></div>
        <div class="bb-b bb-heavy" data-k="heavy"><em>▲</em><span>HEAVY</span></div>
        <div class="bb-b bb-jab" data-k="jab"><span>JAB</span></div>
        <div class="bb-b bb-kick" data-k="kick"><span>KICK</span></div>
        <div class="bb-b bb-block" data-k="block"><span>BLOCK</span></div>
        <div class="bb-b bb-dodge" data-k="dodge"><span>DODGE</span></div>
      </div>
      <div class="bb-keys">WASD move &nbsp; J jab &nbsp; K heavy (W / forward: uppercut) &nbsp; L kick &nbsp; SPACE block &nbsp; U special &nbsp; SHIFT dodge</div>`;
    root.appendChild(el);
    this.el = el;
    this.zone = el.querySelector('.bb-zone') as HTMLElement;
    this.stickEl = el.querySelector('.bb-stick') as HTMLElement;
    this.knobEl = el.querySelector('.bb-knob') as HTMLElement;
    this.ring = el.querySelector('.bb-ring') as SVGCircleElement;
    el.querySelectorAll<HTMLElement>('.bb-b').forEach((b) => (this.btn[b.dataset.k!] = b));
    this.wire();
  }

  bind(f: Fighter): void {
    this.fighter = f;
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.el.style.display = v ? '' : 'none';
    if (!v) this.releaseAll();
  }

  private on<K extends keyof WindowEventMap>(t: K, fn: (e: WindowEventMap[K]) => void): void {
    window.addEventListener(t, fn as EventListener);
    this.unsub.push(() => window.removeEventListener(t, fn as EventListener));
  }

  private wire(): void {
    // ---- floating joystick -------------------------------------------------------------------
    const zone = this.zone;
    zone.addEventListener('pointerdown', (e) => {
      if (this.stickPid >= 0) return;
      this.stickPid = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      const r = zone.getBoundingClientRect();
      this.sx = e.clientX;
      this.sy = e.clientY;
      this.stickEl.style.display = 'block';
      this.stickEl.style.left = `${e.clientX - r.left}px`;
      this.stickEl.style.top = `${e.clientY - r.top}px`;
      this.knobEl.style.transform = 'translate(-50%,-50%)';
      this.svx = this.svy = 0;
      e.preventDefault();
    });
    const move = (e: PointerEvent): void => {
      if (e.pointerId !== this.stickPid) return;
      const R = Math.max(46, Math.min(window.innerHeight, window.innerWidth) * 0.12);
      let dx = e.clientX - this.sx;
      let dy = e.clientY - this.sy;
      const l = Math.hypot(dx, dy);
      if (l > R) {
        // the base follows the finger when dragged past the rim (floating stick)
        const k = (l - R) / l;
        this.sx += dx * k;
        this.sy += dy * k;
        const r = zone.getBoundingClientRect();
        this.stickEl.style.left = `${this.sx - r.left}px`;
        this.stickEl.style.top = `${this.sy - r.top}px`;
        dx = e.clientX - this.sx;
        dy = e.clientY - this.sy;
      }
      this.svx = dx / R;
      this.svy = dy / R;
      this.knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== this.stickPid) return;
      this.stickPid = -1;
      this.svx = this.svy = 0;
      this.stickEl.style.display = 'none';
    };
    zone.addEventListener('pointermove', move);
    zone.addEventListener('pointerup', up);
    zone.addEventListener('pointercancel', up);
    zone.addEventListener('lostpointercapture', up);

    // ---- buttons ------------------------------------------------------------------------------
    for (const k of Object.keys(this.btn)) {
      const b = this.btn[k];
      b.addEventListener('pointerdown', (e) => {
        b.setPointerCapture(e.pointerId);
        b.classList.add('down');
        e.preventDefault();
        if (k === 'block') this.blockTouch.add(e.pointerId);
        else this.press(k);
        haptics.play('light', 0.5);
      });
      const rel = (e: PointerEvent): void => {
        b.classList.remove('down');
        this.blockTouch.delete(e.pointerId);
      };
      b.addEventListener('pointerup', rel);
      b.addEventListener('pointercancel', rel);
      b.addEventListener('lostpointercapture', rel);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());

    // ---- keyboard -----------------------------------------------------------------------------
    this.on('keydown', (e) => {
      if (!this.enabled || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.code;
      this.keys.add(k);
      switch (k) {
        case 'KeyJ': this.press('jab'); break;
        case 'KeyK': this.press('heavy'); break;
        case 'KeyL': this.press('kick'); break;
        case 'KeyU': this.press('special'); break;
        case 'ShiftLeft':
        case 'ShiftRight': this.press('dodge'); break;
        default: break;
      }
      if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault();
    });
    this.on('keyup', (e) => {
      this.keys.delete(e.code);
    });
    this.on('blur', () => this.releaseAll());
    this.on('gamepadconnected', () => (this.pad = true));
    this.on('gamepaddisconnected', () => (this.pad = false));
  }

  private releaseAll(): void {
    this.keys.clear();
    this.blockTouch.clear();
    this.svx = this.svy = 0;
    this.stickPid = -1;
    this.stickEl.style.display = 'none';
    for (const b of Object.values(this.btn)) b.classList.remove('down');
  }

  private press(k: string): void {
    if (!this.enabled || !this.visible) return;
    const i = this.input;
    switch (k) {
      case 'jab': i.pressJab = true; break;
      case 'heavy': i.pressHeavy = true; break;
      case 'kick': i.pressKick = true; break;
      case 'special': i.pressSpecial = true; break;
      case 'dodge': i.pressDodge = true; break;
      default: break;
    }
  }

  private padPrev = [false, false, false, false, false];

  /** write the held state into the fighter input (called every sim step) */
  poll(): void {
    if (!this.enabled) return;
    const f = this.fighter;
    const i = this.input;
    let sx = this.svx;
    let sy = this.svy;
    const K = this.keys;
    if (K.size) {
      sx += (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0);
      sy += (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0) - (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0);
    }
    let block = K.has('Space') || this.blockTouch.size > 0;
    if (this.pad) {
      const gp = navigator.getGamepads?.()[0];
      if (gp) {
        const ax = gp.axes[0] ?? 0;
        const ay = gp.axes[1] ?? 0;
        if (Math.hypot(ax, ay) > 0.2) {
          sx += ax;
          sy += ay;
        }
        const b = gp.buttons;
        const now = [!!b[2]?.pressed, !!b[3]?.pressed, !!b[0]?.pressed, !!b[5]?.pressed, !!b[1]?.pressed];
        const names = ['jab', 'heavy', 'kick', 'special', 'dodge'];
        for (let n = 0; n < 5; n++) {
          if (now[n] && !this.padPrev[n]) this.press(names[n]);
          this.padPrev[n] = now[n];
        }
        block = block || !!b[4]?.pressed || !!b[7]?.pressed || (b[6]?.value ?? 0) > 0.4;
      }
    }
    const l = Math.hypot(sx, sy);
    if (l > 1) {
      sx /= l;
      sy /= l;
    }
    if (l < 0.12) {
      sx = sy = 0;
    }
    i.block = block;
    i.up = -sy > 0 ? -sy : 0;
    if (!f) return;
    // screen vector -> world (camera right = (cos az, -sin az), screen-up = (-sin az, -cos az))
    const c = Math.cos(this.camAz);
    const s = Math.sin(this.camAz);
    const rx = c;
    const rz = -s;
    const ux = -s;
    const uz = -c;
    const dx = sx * rx + -sy * ux;
    const dz = sx * rz + -sy * uz;
    // fighter frame: forward (sin yaw, cos yaw), left (cos yaw, -sin yaw)
    const fy = Math.sin(f.yaw);
    const fz = Math.cos(f.yaw);
    i.fwd = dx * fy + dz * fz;
    i.side = dx * fz - dz * fy;
  }

  /** per frame HUD sync: energy ring + special readiness */
  sync(energyFrac: number, ready: boolean): void {
    const circ = 2 * Math.PI * 29;
    this.ring.style.strokeDasharray = `${(circ * Math.min(1, energyFrac)).toFixed(1)} ${circ.toFixed(1)}`;
    if (ready !== this.specialReady) {
      this.specialReady = ready;
      this.btn.special.classList.toggle('ready', ready);
    }
    this.btn.block.classList.toggle('down', this.blockTouch.size > 0 || this.keys.has('Space'));
  }

  dispose(): void {
    for (const u of this.unsub) u();
    this.unsub.length = 0;
    this.el.remove();
  }
}
