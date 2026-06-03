// Hidden 6-tap rhythm detector — ports the iOS
// `SecretTapDetector.swift` 1:1 for the desktop.
//
// Pattern: 6 taps arranged as 3 pairs of double-taps separated by
// intentional pauses:
//
//     [tap-tap]      [tap-tap]      [tap-tap]
//      ↑ <0.7s        ↑ 1.0~3.5s    ↑ <0.7s
//                     ↑ 1.0~3.5s
//
// Used to flip the supporter unlock for App Store reviewers / beta
// testers without going through the real entitlement (mirrors iOS
// `PurchaseManager.debugToggleUnlock()`).

import { useEffect, useRef } from "react";

const DOUBLE_TAP_MIN = 0.05;
const DOUBLE_TAP_MAX = 0.7;
const WAIT_MIN = 1.0;
const WAIT_MAX = 3.5;
const INACTIVITY_RESET_SECONDS = 5.0;
const TOTAL_TAPS = 6;

/**
 * React hook that returns a tap-registrar closure. Wire `register`
 * to whatever element should be the secret-tap target (typically the
 * About pane's version text).
 *
 * Calls `onSuccess` once when the full pattern is recognized, then
 * resets — repeated patterns can fire it again.
 */
export function useSecretTapDetector(onSuccess: () => void) {
  const timestamps = useRef<number[]>([]);
  const resetTimer = useRef<number | null>(null);

  // Always read the freshest callback.
  const cb = useRef(onSuccess);
  useEffect(() => { cb.current = onSuccess; }, [onSuccess]);

  function reset() {
    timestamps.current = [];
    if (resetTimer.current != null) {
      window.clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }
  }

  function scheduleInactivity() {
    if (resetTimer.current != null) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(reset, INACTIVITY_RESET_SECONDS * 1000);
  }

  function register() {
    const now = performance.now() / 1000;
    timestamps.current.push(now);
    scheduleInactivity();

    if (timestamps.current.length >= 2) {
      const last = timestamps.current.length - 1;
      const gap = timestamps.current[last] - timestamps.current[last - 1];
      const gapIndex = last - 1;        // 0..4 for 6 taps
      const expectedMin = gapIndex % 2 === 0 ? DOUBLE_TAP_MIN : WAIT_MIN;
      const expectedMax = gapIndex % 2 === 0 ? DOUBLE_TAP_MAX : WAIT_MAX;
      if (gap < expectedMin || gap > expectedMax) {
        // Out-of-range gap — re-anchor on this tap as the new "tap 1".
        timestamps.current = [now];
        return;
      }
    }

    if (timestamps.current.length === TOTAL_TAPS) {
      const fire = cb.current;
      reset();
      fire();
    }
  }

  // Cleanup the timer on unmount.
  useEffect(() => reset, []);

  return register;
}
