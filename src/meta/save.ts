import type { BotBuild } from '../bots/data/types';
import { buildFromMaker } from '../bots/data/parts';

/** Persistence backend. Web uses localStorage; the native app plugs in Capacitor Preferences (same interface). */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export class LocalStorageStore implements KeyValueStore {
  async get(key: string): Promise<string | null> {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  async set(key: string, value: string): Promise<void> {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage full / private mode: the in-memory copy keeps working */
    }
  }
  async remove(key: string): Promise<void> {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}

/** Capacitor Preferences backend (native Android / iOS). The plugin is loaded lazily so the web bundle never needs it at boot. */
export class PreferencesStore implements KeyValueStore {
  private plugin: Promise<typeof import('@capacitor/preferences').Preferences> | null = null;
  private p(): Promise<typeof import('@capacitor/preferences').Preferences> {
    this.plugin ??= import('@capacitor/preferences').then((m) => m.Preferences);
    return this.plugin;
  }
  async get(key: string): Promise<string | null> {
    return (await (await this.p()).get({ key })).value;
  }
  async set(key: string, value: string): Promise<void> {
    await (await this.p()).set({ key, value });
  }
  async remove(key: string): Promise<void> {
    await (await this.p()).remove({ key });
  }
}

export type QualityPref = 'auto' | 'low' | 'med' | 'high';

export interface CupProgress {
  unlocked: boolean;
  completed: boolean;
  /** index of the next fight to play (0..fights) */
  fight: number;
  /** best clean-run score (stars 0-3) */
  stars: number;
  /** losses in the current run of this cup (for the star rating); saved so a reload doesn't reset it */
  losses?: number;
}

export interface Settings {
  quality: QualityPref;
  master: number;
  music: number;
  sfx: number;
  haptics: boolean;
  showFps: boolean;
}

export interface Stats {
  fights: number;
  wins: number;
  losses: number;
  detaches: number;
  creditsEarned: number;
  cupsWon: number;
  playSeconds: number;
}

export const SAVE_VERSION = 2;

export interface SaveData {
  version: number;
  playerName: string;
  credits: number;
  /** owned part ids */
  owned: string[];
  build: BotBuild;
  cups: Record<string, CupProgress>;
  settings: Settings;
  stats: Stats;
  /** flags for one-off hints / tutorials */
  seen: Record<string, boolean>;
  /** part ids the player has not looked at yet (NEW badge) */
  fresh: string[];
}

export const DEFAULT_SETTINGS: Settings = { quality: 'auto', master: 0.9, music: 0.6, sfx: 0.9, haptics: true, showFps: false };

export function freshSave(): SaveData {
  const scrap = buildFromMaker('scrapyard');
  return {
    version: SAVE_VERSION,
    playerName: 'YOU',
    credits: 1000,
    owned: Object.values(scrap),
    build: { ...scrap },
    cups: {},
    settings: { ...DEFAULT_SETTINGS },
    stats: { fights: 0, wins: 0, losses: 0, detaches: 0, creditsEarned: 0, cupsWon: 0, playSeconds: 0 },
    seen: {},
    fresh: [],
  };
}

/** Migrations: each step upgrades `version - 1` data to `version`. Unknown / corrupt saves fall back to a fresh one. */
const MIGRATIONS: Record<number, (d: Record<string, unknown>) => Record<string, unknown>> = {
  // v1 had no `fresh` list and no per-cup stars
  2: (d) => {
    d.fresh = [];
    const cups = (d.cups ?? {}) as Record<string, Record<string, unknown>>;
    for (const k of Object.keys(cups)) cups[k].stars ??= 0;
    return d;
  },
};

export function migrate(raw: unknown): SaveData {
  if (!raw || typeof raw !== 'object') return freshSave();
  let d = raw as Record<string, unknown>;
  let v = typeof d.version === 'number' ? d.version : 1;
  if (v > SAVE_VERSION) return freshSave();
  while (v < SAVE_VERSION) {
    v++;
    d = MIGRATIONS[v]?.(d) ?? d;
  }
  d.version = SAVE_VERSION;
  const base = freshSave();
  const out: SaveData = {
    ...base,
    ...(d as Partial<SaveData>),
    settings: { ...base.settings, ...((d.settings as Partial<Settings>) ?? {}) },
    stats: { ...base.stats, ...((d.stats as Partial<Stats>) ?? {}) },
    build: { ...base.build, ...((d.build as Partial<BotBuild>) ?? {}) },
  };
  if (!Array.isArray(out.owned)) out.owned = base.owned;
  if (!Array.isArray(out.fresh)) out.fresh = [];
  if (typeof out.credits !== 'number' || !Number.isFinite(out.credits)) out.credits = base.credits;
  // the equipped parts are always owned
  for (const id of Object.values(out.build)) if (!out.owned.includes(id)) out.owned.push(id);
  return out;
}

const KEY = 'battlebots.save';

type Listener = (d: SaveData) => void;

/** In-memory save with debounced write-through to a KeyValueStore. All reads are synchronous once `load()` resolved. */
export class SaveManager {
  data: SaveData = freshSave();
  private listeners = new Set<Listener>();
  private timer = 0;
  constructor(private store: KeyValueStore) {}

  setStore(store: KeyValueStore): void {
    this.store = store;
  }

  async load(): Promise<SaveData> {
    try {
      const txt = await this.store.get(KEY);
      this.data = txt ? migrate(JSON.parse(txt)) : freshSave();
    } catch {
      this.data = freshSave();
    }
    this.emit();
    return this.data;
  }

  /** persist after a short debounce (state changes come in bursts) */
  commit(): void {
    this.emit();
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), 250);
  }

  async flush(): Promise<void> {
    clearTimeout(this.timer);
    await this.store.set(KEY, JSON.stringify(this.data));
  }

  async reset(): Promise<void> {
    this.data = freshSave();
    await this.store.remove(KEY);
    this.emit();
  }

  onChange(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const l of this.listeners) l(this.data);
  }
}
