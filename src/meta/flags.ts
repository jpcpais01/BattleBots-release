/**
 * Build flags for the meta game.
 *
 * TEST_UNLOCK_ALL: testing build. Every part is owned and every cup is unlocked on load (also for existing saves), so the whole
 * catalog can be tried in the garage and every arena can be fought in. The economy (prices, rewards, salvage, cup unlocks) is
 * untouched underneath: set this to `false` to bring it back (parts / cups already granted to a save stay granted).
 */
export const TEST_UNLOCK_ALL = true;
