/** Small haptics wrapper over `navigator.vibrate` (no-op where unsupported). Settings can switch it off. */
export type HapticKind = 'light' | 'medium' | 'heavy' | 'success' | 'warning';

const PATTERNS: Record<HapticKind, number | number[]> = {
  light: 8,
  medium: 18,
  heavy: 34,
  success: [14, 40, 22],
  warning: [30, 50, 30, 50, 30],
};

export const haptics = {
  enabled: true,
  supported: typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function',
  /** force 0..1.5 scales the duration of a single pulse */
  play(kind: HapticKind, force = 1): void {
    if (!this.enabled || !this.supported) return;
    const p = PATTERNS[kind];
    try {
      if (typeof p === 'number') navigator.vibrate(Math.round(p * Math.min(1.6, 0.6 + force * 0.6)));
      else navigator.vibrate(p);
    } catch {
      /* some browsers throw without a user gesture */
    }
  },
};
