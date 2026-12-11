import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/**
 * Haptics wrapper: the Capacitor Haptics plugin when running as the native app, `navigator.vibrate` on the web
 * (no-op where unsupported). Settings can switch it off.
 */
export type HapticKind = 'light' | 'medium' | 'heavy' | 'success' | 'warning';

const PATTERNS: Record<HapticKind, number | number[]> = {
  light: 8,
  medium: 18,
  heavy: 34,
  success: [14, 40, 22],
  warning: [30, 50, 30, 50, 30],
};

const native = Capacitor.isNativePlatform();

export const haptics = {
  enabled: true,
  native,
  supported: native || (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'),
  /** force 0..1.5 scales the duration of a single pulse (web) */
  play(kind: HapticKind, force = 1): void {
    if (!this.enabled || !this.supported) return;
    try {
      if (native) {
        if (kind === 'success') void Haptics.notification({ type: NotificationType.Success });
        else if (kind === 'warning') void Haptics.notification({ type: NotificationType.Warning });
        else void Haptics.impact({ style: kind === 'heavy' ? ImpactStyle.Heavy : kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light });
        return;
      }
      const p = PATTERNS[kind];
      if (typeof p === 'number') navigator.vibrate(Math.round(p * Math.min(1.6, 0.6 + force * 0.6)));
      else navigator.vibrate(p);
    } catch {
      /* some browsers throw without a user gesture */
    }
  },
};
