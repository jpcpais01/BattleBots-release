import { bus } from '../../core/events';
import { haptics } from '../../core/haptics';
import { icon, type IconName } from '../../ui/icons';
import { sfx } from '../sfxEvents';

/**
 * The corner coach (Round 3 feedback: "coach yells like attack, defend, go for the head which influence the AI a bit").
 *
 * A small pill at the bottom left of the fight HUD ("COACH"); tapping it opens two rows of 44 px buttons: three stances
 * (ATTACK, DEFEND, SPECIAL) and four targets (HEAD, BODY, ARMS, LEGS). A tap emits `coach:yell { side: 'player', cmd }` on the
 * event bus. The gameplay side answers with `coach:ack { cmd, until }`; the active order is then shown on the pill with a
 * countdown ring, followed by a short cooldown in which the buttons rest. If no ack ever comes (logic not wired) the panel
 * still behaves: it assumes the order runs for `ORDER_SECONDS` and the cooldown is `COOLDOWN_SECONDS`.
 *
 * `until` is read as match time in seconds (`world.matchTime`); a value that is clearly a wall-clock stamp (performance.now() in ms)
 * is converted, anything unusable falls back to the default order length.
 */
export type CoachCmd = 'attack' | 'defend' | 'head' | 'body' | 'legs' | 'arms' | 'special';

interface CmdDef {
  cmd: CoachCmd;
  label: string;
  icon: IconName;
  /** what the coach shouts */
  line: string;
  tone: 'atk' | 'def' | 'spc' | 'tgt';
  row: 0 | 1;
}

export const COACH_CMDS: readonly CmdDef[] = [
  { cmd: 'attack', label: 'Attack', icon: 'attack', line: 'GO ON THE ATTACK!', tone: 'atk', row: 0 },
  { cmd: 'defend', label: 'Defend', icon: 'shield', line: 'KEEP YOUR GUARD UP!', tone: 'def', row: 0 },
  { cmd: 'special', label: 'Special', icon: 'special', line: 'USE YOUR SPECIAL!', tone: 'spc', row: 0 },
  { cmd: 'head', label: 'Head', icon: 'head', line: 'GO FOR THE HEAD!', tone: 'tgt', row: 1 },
  { cmd: 'body', label: 'Body', icon: 'chest', line: 'WORK THE BODY!', tone: 'tgt', row: 1 },
  { cmd: 'arms', label: 'Arms', icon: 'arms', line: 'GO FOR THE ARMS!', tone: 'tgt', row: 1 },
  { cmd: 'legs', label: 'Legs', icon: 'legs', line: 'TAKE OUT THE LEGS!', tone: 'tgt', row: 1 },
];

export const ORDER_SECONDS = 8;
export const COOLDOWN_SECONDS = 4;
const OPEN_IDLE = 6;
const SAY_SECONDS = 2.3;
const RING = 2 * Math.PI * 17;

const byCmd = (c: string): CmdDef | undefined => COACH_CMDS.find((d) => d.cmd === c);

export class CoachPanel {
  readonly el: HTMLElement;
  private cluster: HTMLElement;
  private pill: HTMLElement;
  private ring: SVGCircleElement;
  private ringBox: HTMLElement;
  private val: HTMLElement;
  private valT!: Text;
  private valN!: HTMLElement;
  private say: HTMLElement;
  private sayT = 0;
  private btns = new Map<CoachCmd, HTMLElement>();
  private open = false;
  private idle = 0;
  private now = 0;
  private order: { cmd: CoachCmd; until: number; dur: number } | null = null;
  private cdUntil = 0;
  private lastShown = '';
  private lastFrac = -1;
  private offs: Array<() => void> = [];
  private onKey = (e: KeyboardEvent): void => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyC') this.toggle();
    else if (this.open && /^Digit[1-7]$/.test(e.code)) this.yell(COACH_CMDS[Number(e.code.slice(5)) - 1].cmd);
  };

  constructor(parent: HTMLElement) {
    const root = document.createElement('div');
    root.className = 'bb-coach off';
    root.innerHTML = `
      <div class="bb-cl" role="group" aria-label="Coach orders"></div>
      <div class="bb-say" aria-live="polite"><small>COACH</small><b></b></div>
      <button type="button" class="bb-cp" aria-label="Coach" aria-expanded="false">
        <span class="bb-ring"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="trk" cx="22" cy="22" r="17"/><circle class="arc" cx="22" cy="22" r="17" transform="rotate(-90 22 22)"/></svg><span class="bb-cic">${icon('megaphone')}</span></span>
        <span class="bb-cv"><small>COACH</small><b>Ready<em></em></b></span>
      </button>`;
    this.el = root;
    this.cluster = root.querySelector('.bb-cl') as HTMLElement;
    this.pill = root.querySelector('.bb-cp') as HTMLElement;
    this.ring = root.querySelector('.arc') as SVGCircleElement;
    this.ringBox = root.querySelector('.bb-ring') as HTMLElement;
    this.val = root.querySelector('.bb-cv b') as HTMLElement;
    this.valT = this.val.firstChild as Text;
    this.valN = this.val.querySelector('em') as HTMLElement;
    this.say = root.querySelector('.bb-say') as HTMLElement;
    this.ring.style.strokeDasharray = `${RING.toFixed(2)}`;
    this.ring.style.strokeDashoffset = `${RING.toFixed(2)}`;
    for (const row of [0, 1] as const) {
      const r = document.createElement('div');
      r.className = `bb-cr r${row}`;
      for (const d of COACH_CMDS.filter((c) => c.row === row)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `bb-cb ${d.tone}`;
        b.setAttribute('aria-label', `${d.label}: ${d.line}`);
        b.dataset.cmd = d.cmd;
        b.innerHTML = `<span class="bb-bi">${icon(d.icon)}</span><span class="bb-bl">${d.label}</span>`;
        b.style.setProperty('--i', String(this.btns.size));
        b.addEventListener('pointerdown', (e) => e.stopPropagation());
        b.addEventListener('click', () => this.yell(d.cmd));
        this.btns.set(d.cmd, b);
        r.appendChild(b);
      }
      this.cluster.appendChild(r);
    }
    this.pill.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.pill.addEventListener('click', () => this.toggle());
    parent.appendChild(root);
    this.offs.push(bus.on('coach:ack', (p) => this.onAck(p as unknown)));
    window.addEventListener('keydown', this.onKey);
  }

  /** shown while there is a fight to coach (rounds and the corner break) */
  setAvailable(on: boolean): void {
    if (this.el.classList.contains('off') === !on) return;
    this.el.classList.toggle('off', !on);
    if (!on) this.close();
  }

  toggle(): void {
    if (this.open) this.close();
    else this.openUp();
  }

  private openUp(): void {
    this.open = true;
    this.idle = 0;
    this.el.classList.add('open');
    this.pill.setAttribute('aria-expanded', 'true');
    sfx('sfx:ui', { kind: 'tab' });
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.el.classList.remove('open');
    this.pill.setAttribute('aria-expanded', 'false');
  }

  /** a tap on an order button */
  yell(cmd: CoachCmd): void {
    if (this.now < this.cdUntil) {
      this.btns.get(cmd)?.classList.remove('nope');
      void this.btns.get(cmd)?.offsetWidth;
      this.btns.get(cmd)?.classList.add('nope');
      return;
    }
    bus.emit('coach:yell', { side: 'player', cmd });
    haptics.play('medium');
    sfx('sfx:ui', { kind: 'confirm' });
    // optimistic state, refined by the ack (the order length) when the gameplay side sends one
    this.order = { cmd, until: this.now + ORDER_SECONDS, dur: ORDER_SECONDS };
    this.cdUntil = this.now + COOLDOWN_SECONDS;
    this.shout(cmd);
    this.lastFrac = -1;
    this.close();
  }

  private shout(cmd: CoachCmd): void {
    const d = byCmd(cmd);
    if (!d) return;
    (this.say.querySelector('b') as HTMLElement).textContent = d.line;
    this.say.classList.remove('in');
    void this.say.offsetWidth;
    this.say.classList.add('in');
    this.sayT = SAY_SECONDS;
  }

  private onAck(p: unknown): void {
    const a = p as { cmd?: string; until?: number } | null;
    if (!a || !byCmd(a.cmd ?? '')) return;
    const cmd = a.cmd as CoachCmd;
    let remain = ORDER_SECONDS;
    if (typeof a.until === 'number' && isFinite(a.until)) {
      const r = a.until > 1e6 ? (a.until - performance.now()) / 1000 : a.until - this.now;
      if (r > 0.5 && r <= 40) remain = r;
    }
    // an ack for a command that was not yelled from here (a keyboard / another source) still shows
    if (!this.order || this.order.cmd !== cmd) this.shout(cmd);
    this.order = { cmd, until: this.now + remain, dur: remain };
    this.lastFrac = -1;
  }

  /** `dt` real seconds, `matchTime` the match clock (stops while paused, runs at the playback speed) */
  update(dt: number, matchTime: number): void {
    this.now = matchTime;
    if (this.sayT > 0) {
      this.sayT -= dt;
      if (this.sayT <= 0) this.say.classList.remove('in');
    }
    if (this.open) {
      this.idle += dt;
      if (this.idle > OPEN_IDLE) this.close();
    }
    const o = this.order;
    const cd = Math.max(0, this.cdUntil - matchTime);
    let remain = 0;
    if (o) {
      remain = o.until - matchTime;
      if (remain <= 0) this.order = null;
    }
    // pill: the active order with a countdown ring, else the cooldown, else ready
    let txt: string;
    let sec = '';
    let frac: number;
    let state: string;
    if (this.order) {
      const d = byCmd(this.order.cmd)!;
      frac = Math.max(0, Math.min(1, remain / this.order.dur));
      txt = d.label;
      sec = `${Math.ceil(remain)}s`;
      state = 'act';
      if (this.lastShown !== this.order.cmd) {
        this.lastShown = this.order.cmd;
        (this.ringBox.querySelector('.bb-cic') as HTMLElement).innerHTML = icon(d.icon);
        for (const [k, b] of this.btns) b.classList.toggle('cur', k === this.order.cmd);
      }
    } else {
      if (this.lastShown) {
        this.lastShown = '';
        (this.ringBox.querySelector('.bb-cic') as HTMLElement).innerHTML = icon('megaphone');
        for (const b of this.btns.values()) b.classList.remove('cur');
      }
      if (cd > 0) {
        frac = Math.max(0, Math.min(1, cd / COOLDOWN_SECONDS));
        txt = 'Recovering';
        state = 'cd';
      } else {
        frac = 0;
        txt = 'Ready';
        state = 'ready';
      }
    }
    const resting = cd > 0;
    this.el.classList.toggle('rest', resting);
    const cls = `bb-cp ${state}`;
    if (this.pill.className !== cls) this.pill.className = cls;
    if (this.valT.data !== txt) this.valT.data = txt;
    if (this.valN.textContent !== sec) this.valN.textContent = sec;
    if (Math.abs(frac - this.lastFrac) > 0.004) {
      this.lastFrac = frac;
      this.ring.style.strokeDashoffset = (RING * (1 - frac)).toFixed(2);
    }
  }

  dispose(): void {
    for (const o of this.offs) o();
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
  }
}
