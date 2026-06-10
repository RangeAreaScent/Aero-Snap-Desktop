import { useEffect, useState } from "react";

/** Phase A — minimal toast surface (Tariff UK reference, verbatim).
 *
 * Fire-and-forget messages from anywhere in the app. The keyboard
 * handlers in App.tsx dispatch via `showToast("...")` and this single
 * <Toaster /> mounted at the root surfaces them as a bottom-pop pill.
 */
const EVENT = "snap:toast";
const DURATION_MS = 1800;

export function showToast(message: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: message }));
}

export function Toaster() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let hideTimer: number | undefined;
    function onToast(e: Event) {
      const detail = (e as CustomEvent<string>).detail;
      if (typeof detail !== "string") return;
      window.clearTimeout(hideTimer);
      setMessage(detail);
      hideTimer = window.setTimeout(() => setMessage(null), DURATION_MS);
    }
    window.addEventListener(EVENT, onToast);
    return () => {
      window.removeEventListener(EVENT, onToast);
      window.clearTimeout(hideTimer);
    };
  }, []);

  if (!message) return null;
  return <div className="toaster">{message}</div>;
}
