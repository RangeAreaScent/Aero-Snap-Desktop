import { openUrl } from "@tauri-apps/plugin-opener";
import { useState } from "react";
import { Modal } from "./Modal";

interface Props {
  message?: string;
  onClose: () => void;
}

/// Desktop checkout page. Set once the Lemon Squeezy product is
/// published; until then the CTA still tries to open it so we'll see
/// the 404 immediately if the URL drifts. Override via the
/// `VITE_AERO_CHECKOUT_URL` env at build time without touching code.
const CHECKOUT_URL =
  (import.meta.env?.VITE_AERO_CHECKOUT_URL as string | undefined)
  ?? "https://rangeareascent.lemonsqueezy.com/checkout/aero-snap-supporter";

/// Pitched off any premium-gated action (locked-theme tap, hitting
/// favorite/collection cap). Mirrors iOS `PremiumUnlockSheet.swift`
/// — benefits + one-time purchase framing + Restore.
export function PremiumUnlockModal({ message, onClose }: Props) {
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);

  async function openCheckout() {
    setOpening(true);
    setOpenError(null);
    try {
      await openUrl(CHECKOUT_URL);
      // Keep the modal open — the user comes back here to paste their
      // freshly-issued key under Settings → License.
    } catch (e) {
      setOpenError(String(e));
    } finally {
      setOpening(false);
    }
  }

  return (
    <Modal
      title="Unlock Premium"
      onClose={onClose}
      footer={
        <div className="modal-footer-row">
          <div className="modal-footer-row__spacer" />
          <button className="btn" onClick={onClose}>Maybe later</button>
          <button
            className="btn btn--primary"
            onClick={openCheckout}
            disabled={opening}
          >
            {opening ? "Opening…" : "Buy supporter ☕"}
          </button>
        </div>
      }
    >
      <div className="premium-pitch">
        <div className="premium-pitch__hero">☕</div>
        <h3 className="premium-pitch__title">Support Aero Snap</h3>
        {message && <p className="premium-pitch__msg">{message}</p>}

        <ul className="premium-pitch__benefits">
          <Benefit
            icon="🎨"
            title="All 7 themes"
            sub="Sky Blue, Peach Pink, Deep Charcoal, Blueberry — plus the free three."
          />
          <Benefit
            icon="∞"
            title="Unlimited favorites + collections"
            sub="The free plan caps at 25 starred ADs and 10 aircraft / folders; supporters get no cap."
          />
          <Benefit
            icon="📄"
            title="Future Pro features"
            sub="Bulk import, deeper TCDS coverage, fleet templates — first in line."
          />
        </ul>

        <p className="premium-pitch__line">
          One-time purchase · No subscription · Yours forever
        </p>

        <p className="premium-pitch__hint">
          After purchase you'll get a license key by email — paste it
          in <strong>Settings → License → Activate</strong> to unlock
          this install. One key activates a few machines; release a
          slot in Settings before installing on a new one.
        </p>

        {openError && (
          <p className="premium-pitch__error">
            Couldn't open the checkout page: {openError}
          </p>
        )}
      </div>
    </Modal>
  );
}

function Benefit({
  icon, title, sub,
}: { icon: string; title: string; sub: string }) {
  return (
    <li className="premium-pitch__benefit">
      <span className="premium-pitch__benefit-icon">{icon}</span>
      <div>
        <div className="premium-pitch__benefit-title">{title}</div>
        <div className="premium-pitch__benefit-sub">{sub}</div>
      </div>
    </li>
  );
}
