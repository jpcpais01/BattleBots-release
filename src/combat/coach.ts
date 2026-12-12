import type { Rng } from '../core/rng';
import { bus } from '../core/events';
import type { FightDirector } from './director';
import { COACH_CMDS, type CoachCmd } from './temperament';

/**
 * The corner (owner round 3: the player does not fight, the player *coaches*): a yell nudges the player's bot for 8-12 seconds.
 *
 * Event contract (global bus, `core/events.ts`):
 *   in : `coach:yell`  { side: 'player', cmd: 'attack' | 'defend' | 'head' | 'body' | 'legs' | 'arms' | 'special' }
 *   out: `coach:ack`   { side, cmd, accepted, until, dur, now, cooldown, ready? }
 *          accepted  false while the same yell is on its 4 s cooldown (or the match is over): nothing changed, `cooldown` = seconds left
 *          until     the match clock (`world.matchTime`, live seconds, the same clock the HUD coach panel counts) at which the order runs out; dur = its length in seconds, now = the clock at ack
 *          ready     (special only) a part special is ready to be thrown right now
 *   out: `coach:end`   { side, cmd }   the order ran out
 * Dev: `__bb.coach('head')` yells for the player. The enemy corner yells for the enemy bot now and then on its own (`side: 'enemy'`),
 * with the same mechanics and the same events (the HUD may show them quietly), so a fight is never one-sided coaching.
 *
 * An order shapes the bot's live temperament (`temperament.ts`): attack / defend move aggression, range, guard and trading; head / body / legs /
 * arms pull the target weights and the matching strikes; special raises the appetite for the part special and lets the bot close in for it.
 * Influence is moderate on purpose: the bot still defends, still gets hurt, still answers what the opponent does.
 */

export interface CoachYell {
  side: 'player' | 'enemy';
  cmd: CoachCmd;
}

export interface CoachAck {
  side: 'player' | 'enemy';
  cmd: CoachCmd;
  accepted: boolean;
  until: number;
  dur: number;
  now: number;
  cooldown: number;
  ready?: boolean;
}

/** seconds of cooldown per yell, and the length range of an order */
export const COACH_COOLDOWN = 4;
export const COACH_DURATION: [number, number] = [8, 12];

const SIDE_IDX = { player: 0, enemy: 1 } as const;

export class CoachSystem {
  readonly d: FightDirector;
  readonly rng: Rng;
  /** the match clock of the last accepted yell per side and command */
  private readonly cd: Array<Partial<Record<CoachCmd, number>>> = [{}, {}];
  private readonly until: Array<Partial<Record<CoachCmd, number>>> = [{}, {}];
  /** commentary hook: pool name and the index of the bot the line is about */
  onLine: ((pool: string, side: number) => void) | null = null;
  /** counters for the tools: yells accepted / refused per side, orders per cmd */
  readonly stats = { accepted: [0, 0], refused: [0, 0], byCmd: {} as Record<string, number> };
  /** enemy corner: the clock of its next shout; null = silent (tools, tests) */
  enemyNext: number | null;
  /** the corner of the enemy yells on its own */
  enemyCorner = true;
  private off: () => void;

  constructor(d: FightDirector, rng: Rng) {
    this.d = d;
    this.rng = rng;
    this.enemyNext = rng.range(14, 26);
    this.off = bus.on('coach:yell', (p) => {
      const y = p as Partial<CoachYell> | undefined;
      if (!y || typeof y.cmd !== 'string') return;
      this.yell(y.side === 'enemy' ? 'enemy' : 'player', y.cmd as CoachCmd);
    });
  }

  dispose(): void {
    this.off();
    this.onLine = null;
  }

  /** a yell from a corner; returns false when it was refused */
  yell(side: 'player' | 'enemy', cmd: CoachCmd): boolean {
    if (!COACH_CMDS.includes(cmd)) return false;
    const d = this.d;
    const i = SIDE_IDX[side];
    const now = d.world.matchTime;
    const last = this.cd[i][cmd];
    const cool = last === undefined ? 0 : Math.max(0, last + COACH_COOLDOWN - now);
    if (cool > 0 || d.world.over) {
      this.stats.refused[i]++;
      bus.emit('coach:ack', { side, cmd, accepted: false, until: this.until[i][cmd] ?? now, dur: 0, now, cooldown: cool } satisfies CoachAck);
      return false;
    }
    const dur = this.rng.range(COACH_DURATION[0], COACH_DURATION[1]);
    this.cd[i][cmd] = now;
    this.until[i][cmd] = now + dur;
    d.temper[i].nudge(cmd, dur);
    d.brains[i].coached(cmd);
    this.stats.accepted[i]++;
    this.stats.byCmd[`${side}:${cmd}`] = (this.stats.byCmd[`${side}:${cmd}`] ?? 0) + 1;
    const f = d.brains[i].f;
    const spec = d.specials;
    const ready = cmd === 'special' ? [spec.fistSpecial(f), spec.legSpecial(f)].some((s) => !!s && spec.ready(f, s)) : undefined;
    bus.emit('coach:ack', { side, cmd, accepted: true, until: now + dur, dur, now, cooldown: COACH_COOLDOWN, ...(ready !== undefined ? { ready } : {}) } satisfies CoachAck);
    this.onLine?.(side === 'player' ? `coach_${cmd}` : 'coach_enemy', i);
    return true;
  }

  /** is an order of this cmd still running for the side */
  active(side: 'player' | 'enemy', cmd: CoachCmd): boolean {
    const u = this.until[SIDE_IDX[side]][cmd];
    return u !== undefined && this.d.world.matchTime < u;
  }

  /** once per sim step (the director's update) */
  update(): void {
    const d = this.d;
    const now = d.world.matchTime;
    // orders that ran out
    for (let i = 0; i < 2; i++) {
      for (const k in this.until[i]) {
        const cmd = k as CoachCmd;
        const u = this.until[i][cmd];
        if (u !== undefined && now >= u) {
          delete this.until[i][cmd];
          bus.emit('coach:end', { side: i === 0 ? 'player' : 'enemy', cmd });
        }
      }
    }
    if (this.enemyCorner && this.enemyNext !== null && now >= this.enemyNext && !d.world.over) {
      this.enemyNext = now + this.rng.range(16, 30);
      // the corner only has so much to say at the lower tiers
      const diff = d.brains[1].difficulty;
      if (this.rng.chance(0.25 + 0.14 * diff)) this.yell('enemy', this.enemyPick());
    }
  }

  /** what the enemy corner shouts: it reads the same picture the temperament does */
  private enemyPick(): CoachCmd {
    const d = this.d;
    const f = d.brains[1].f;
    const o = f.opp;
    const hp = f.hpPct();
    const lead = hp - o.hpPct();
    const spec = d.specials;
    const specReady = [spec.fistSpecial(f), spec.legSpecial(f)].some((s) => !!s && spec.ready(f, s));
    const legs = Math.max(o.detached.legL ? 0 : o.partFrac('legL'), o.detached.legR ? 0 : o.partFrac('legR'));
    const arms = Math.max(o.detached.armL ? 0 : o.partFrac('armL'), o.detached.armR ? 0 : o.partFrac('armR'));
    const w: Array<[CoachCmd, number]> = [
      ['attack', 0.9 + (lead > 0.05 ? 0.5 : 0) + (lead < -0.15 ? 0.4 : 0) + (hp > 0.6 ? 0.2 : 0)],
      ['defend', 0.3 + (hp < 0.45 ? 1.6 : 0) + (lead < -0.2 ? 0.5 : 0)],
      ['head', 0.5 + o.partFrac('head') * 1.6],
      ['body', 0.45 + Math.max(o.partFrac('chest'), o.partFrac('core')) * 1.2],
      ['legs', 0.4 + legs * 2.2],
      ['arms', 0.35 + arms * 2.2],
      ['special', specReady ? 1.2 : 0.15],
    ];
    let tot = 0;
    for (const x of w) tot += x[1];
    let r = this.rng.next() * tot;
    for (const x of w) {
      r -= x[1];
      if (r <= 0) return x[0];
    }
    return 'attack';
  }

  summary(): Record<string, unknown> {
    return { accepted: [...this.stats.accepted], refused: [...this.stats.refused], byCmd: { ...this.stats.byCmd } };
  }
}
