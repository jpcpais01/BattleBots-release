import { MANUFACTURERS } from '../bots/data/manufacturers';
import { PARTS, getPart, partsOf } from '../bots/data/parts';
import { deriveStats } from '../bots/data/stats';
import type { BotBuild, MakerId, PartDef, Slot } from '../bots/data/types';
import { SLOTS } from '../bots/data/types';
import type { MatchResult } from '../combat/match';
import { CUPS, CUP_BY_ID, type Cup, type Opponent } from './cups';
import { TEST_UNLOCK_ALL } from './flags';
import { QUICK_CUP_ID } from './quick';
import { LocalStorageStore, SaveManager, freshSave, type CupProgress, type SaveData } from './save';

export interface RewardLine {
  label: string;
  amount: number;
}

export interface Settlement {
  won: boolean;
  quit: boolean;
  cupId: string;
  fightIndex: number;
  lines: RewardLine[];
  total: number;
  /** parts salvaged from the opponent / cup prize */
  parts: PartDef[];
  prizePart: PartDef | null;
  cupCompleted: boolean;
  unlockedCup: Cup | null;
  stars: number;
  /** next fight index in the cup after this result (0 again after a loss) */
  nextFight: number;
  detaches: number;
  /** a Quick Battle: small flat reward, no cup progress */
  quick?: boolean;
}

const SET_DISCOUNT = 0.9;

/** Everything about the player's progress: parts, credits, cups, rewards. UI reads from here, never from the save directly. */
export class Game {
  readonly save: SaveManager;
  constructor(store = new LocalStorageStore()) {
    this.save = new SaveManager(store);
  }

  async init(): Promise<void> {
    await this.save.load();
    this.ensureCups();
    this.applyTestUnlock();
  }

  /** TEST_UNLOCK_ALL (src/meta/flags.ts): own every part and open every cup, on fresh and existing saves alike */
  private applyTestUnlock(): void {
    if (!TEST_UNLOCK_ALL) return;
    let changed = false;
    const have = new Set(this.d.owned);
    for (const p of PARTS) if (!have.has(p.id)) (this.d.owned.push(p.id), (changed = true));
    for (const c of CUPS) {
      const pr = this.d.cups[c.id];
      if (!pr.unlocked) (pr.unlocked = true), (changed = true);
    }
    if (changed) this.save.commit();
  }

  get d(): SaveData {
    return this.save.data;
  }

  get credits(): number {
    return this.d.credits;
  }

  get build(): BotBuild {
    return this.d.build;
  }

  private ensureCups(): void {
    for (const c of CUPS) this.d.cups[c.id] ??= { unlocked: c.index === 0, completed: false, fight: 0, stars: 0 };
    this.d.cups[CUPS[0].id].unlocked = true;
    this.applyTestUnlock();
  }

  // ---- parts ---------------------------------------------------------------------------------------

  owns(id: string): boolean {
    return this.d.owned.includes(id);
  }

  isFresh(id: string): boolean {
    return this.d.fresh.includes(id);
  }

  markSeen(id: string): void {
    const i = this.d.fresh.indexOf(id);
    if (i >= 0) {
      this.d.fresh.splice(i, 1);
      this.save.commit();
    }
  }

  grantPart(id: string, fresh = true): void {
    if (this.owns(id)) return;
    this.d.owned.push(id);
    if (fresh) this.d.fresh.push(id);
    this.save.commit();
  }

  canAfford(price: number): boolean {
    return this.d.credits >= price;
  }

  addCredits(n: number): void {
    this.d.credits = Math.max(0, Math.round(this.d.credits + n));
    if (n > 0) this.d.stats.creditsEarned += n;
    this.save.commit();
  }

  buy(id: string): boolean {
    const p = getPart(id);
    if (this.owns(id) || !this.canAfford(p.price)) return false;
    this.d.credits -= p.price;
    this.d.owned.push(id);
    this.d.fresh.push(id);
    this.save.commit();
    return true;
  }

  /** price of the not-yet-owned parts of a maker's full set, with the bundle discount */
  setPrice(maker: MakerId): { full: number; missing: PartDef[] } {
    const missing = partsOf(maker).filter((p) => !this.owns(p.id));
    return { full: Math.round((missing.reduce((s, p) => s + p.price, 0) * SET_DISCOUNT) / 10) * 10, missing };
  }

  buySet(maker: MakerId): boolean {
    const { full, missing } = this.setPrice(maker);
    if (!missing.length || !this.canAfford(full)) return false;
    this.d.credits -= full;
    for (const p of missing) {
      this.d.owned.push(p.id);
      this.d.fresh.push(p.id);
    }
    this.save.commit();
    return true;
  }

  equip(id: string): boolean {
    if (!this.owns(id)) return false;
    const p = getPart(id);
    this.d.build[p.slot] = id;
    this.markSeen(id);
    this.save.commit();
    return true;
  }

  /** a build with one slot swapped (garage preview) */
  withPart(id: string, base: BotBuild = this.d.build): BotBuild {
    const p = getPart(id);
    return { ...base, [p.slot]: id };
  }

  ownedCount(): number {
    return this.d.owned.length;
  }

  // ---- cups ----------------------------------------------------------------------------------------

  cup(id: string): CupProgress {
    this.ensureCups();
    return this.d.cups[id];
  }

  isUnlocked(id: string): boolean {
    return this.cup(id).unlocked;
  }

  currentFight(cup: Cup): Opponent {
    return cup.fights[Math.min(this.cup(cup.id).fight, cup.fights.length - 1)];
  }

  /** apply a finished match; `quit` (left from the pause menu) changes nothing */
  settle(cup: Cup, fightIndex: number, r: MatchResult & { quit?: boolean }): Settlement {
    if (cup.id === QUICK_CUP_ID) return this.settleQuick(cup, r);
    const prog = this.cup(cup.id);
    const opp = cup.fights[fightIndex];
    const base = Math.round(cup.base * (1 + 0.12 * fightIndex));
    const s: Settlement = {
      won: r.winner === 'player' && !r.quit, quit: !!r.quit, cupId: cup.id, fightIndex, lines: [], total: 0, parts: [], prizePart: null,
      cupCompleted: false, unlockedCup: null, stars: 0, nextFight: prog.fight, detaches: r.detachedByPlayer,
    };
    if (s.quit) return s;
    const st = this.d.stats;
    st.fights++;
    if (s.won) {
      st.wins++;
      const myHp = deriveStats(this.d.build).totalHP;
      s.lines.push({ label: 'VICTORY', amount: base });
      if (r.method !== 'DECISION') s.lines.push({ label: 'KNOCKOUT BONUS', amount: Math.round(base * 0.15) });
      const dn = Math.min(3, r.detachedByPlayer);
      if (dn > 0) s.lines.push({ label: `PARTS TORN OFF x${dn}`, amount: Math.round(base * 0.12 * dn) });
      if (r.damageTaken <= myHp * 0.1) s.lines.push({ label: 'FLAWLESS', amount: Math.round(base * 0.25) });
      if (r.time < 40) s.lines.push({ label: 'QUICK FINISH', amount: Math.round(base * 0.1) });
      if (opp.boss) s.lines.push({ label: 'BOSS BONUS', amount: Math.round(base * 0.2) });
      st.detaches += r.detachedByPlayer;
      prog.fight = fightIndex + 1;
      s.nextFight = prog.fight;
      // salvage a part off the beaten bot (always from bosses)
      const salv = this.rollSalvage(opp);
      if (salv) {
        s.parts.push(salv);
        this.grantPart(salv.id);
      }
      if (prog.fight >= cup.fights.length) {
        const repeat = prog.completed;
        prog.completed = true;
        s.cupCompleted = true;
        s.stars = Math.max(1, 3 - (prog.losses ?? 0));
        prog.stars = Math.max(prog.stars, s.stars);
        s.lines.push({ label: repeat ? 'CUP CHAMPION (REPEAT)' : 'CUP CHAMPION', amount: Math.round(cup.base * (repeat ? 0.6 : 2.5)) });
        st.cupsWon++;
        const prize = getPart(cup.prize);
        s.prizePart = prize;
        if (!this.owns(prize.id)) this.grantPart(prize.id);
        else if (!repeat) s.lines.push({ label: 'PRIZE (ALREADY OWNED)', amount: Math.round(prize.price * 0.5) });
        const next = CUPS[cup.index + 1];
        if (next && !this.cup(next.id).unlocked) {
          this.cup(next.id).unlocked = true;
          s.unlockedCup = next;
        }
        prog.fight = 0;
        s.nextFight = 0;
        prog.losses = 0;
      }
    } else {
      st.losses++;
      prog.losses = (prog.losses ?? 0) + 1;
      prog.fight = 0;
      s.nextFight = 0;
      // small consolation so a loss never feels like a waste
      s.lines.push({ label: 'FOR TRYING', amount: Math.round(base * 0.1) });
    }
    s.total = s.lines.reduce((a, l) => a + l.amount, 0);
    this.addCredits(s.total);
    this.save.commit();
    return s;
  }

  /** Quick Battle: a small flat payout (winner gets the full base, the loser a third), stats count, no cup progress or parts */
  private settleQuick(cup: Cup, r: MatchResult & { quit?: boolean }): Settlement {
    const s: Settlement = {
      won: r.winner === 'player' && !r.quit, quit: !!r.quit, cupId: cup.id, fightIndex: 0, lines: [], total: 0, parts: [], prizePart: null,
      cupCompleted: false, unlockedCup: null, stars: 0, nextFight: 0, detaches: r.detachedByPlayer, quick: true,
    };
    if (s.quit) return s;
    const st = this.d.stats;
    st.fights++;
    if (s.won) {
      st.wins++;
      st.detaches += r.detachedByPlayer;
      s.lines.push({ label: 'VICTORY', amount: cup.base });
      if (r.method !== 'DECISION') s.lines.push({ label: 'KNOCKOUT BONUS', amount: Math.round(cup.base * 0.15) });
    } else {
      st.losses++;
      s.lines.push({ label: 'FOR TRYING', amount: Math.round(cup.base * 0.3) });
    }
    s.total = s.lines.reduce((a, l) => a + l.amount, 0);
    this.addCredits(s.total);
    this.save.commit();
    return s;
  }

  private rollSalvage(opp: Opponent): PartDef | null {
    if (!opp.boss && Math.random() > 0.35) return null;
    const cands = SLOTS.map((sl) => getPart(opp.build[sl])).filter((p) => p.maker !== 'scrapyard' && !this.owns(p.id));
    if (!cands.length) return null;
    // prefer the best tier on offer
    cands.sort((a, b) => b.tier - a.tier || Math.random() - 0.5);
    return cands[0];
  }

  // ---- misc ----------------------------------------------------------------------------------------

  async reset(): Promise<void> {
    await this.save.reset();
    this.ensureCups();
    this.applyTestUnlock();
    this.save.commit();
  }

  unlockAll(): void {
    for (const c of CUPS) this.cup(c.id).unlocked = true;
    this.save.commit();
  }

  /** dev: own every part */
  grantAll(): void {
    for (const p of PARTS) if (!this.owns(p.id)) this.d.owned.push(p.id);
    this.save.commit();
  }

  static displayName(maker: MakerId): string {
    return MANUFACTURERS[maker].name;
  }
}

export { CUPS, CUP_BY_ID, freshSave };
export type { Cup, Opponent, Slot };
