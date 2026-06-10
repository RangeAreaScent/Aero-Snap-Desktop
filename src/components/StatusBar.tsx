import { useEffect, useState } from "react";
import { databaseMeta } from "../api";

/** Phase D (SNAP_DESKTOP_IMPROVEMENT_PLAN.md §11.4) — bottom status bar.
 *
 * Single fixed-height strip at the bottom of the window. Left: dataset
 * metadata (AD count, snapshot version, source name) so the user always
 * knows what bundle is loaded. Right: a quiet hint that ⌘K opens the
 * command palette.
 *
 * Styles use CSS variables (var(--pane-2), var(--text-faint), …) so the
 * status bar follows whichever of the 7 themes is active — no per-theme
 * branching needed. Same shape as Tariff UK reference.
 *
 * Stats are pulled from the SQLite `meta` table at mount; the values
 * survive a soft reload because the bundle is read-only and the call
 * is cheap.
 */
export function StatusBar() {
  const [meta, setMeta] = useState<Record<string, string>>({});

  useEffect(() => {
    databaseMeta().then(setMeta).catch(() => {});
  }, []);

  const adCount = parseInt(meta.count_airworthiness_directives ?? "0", 10);
  const adLabel = Number.isNaN(adCount) || adCount === 0
    ? "Loading…"
    : `${adCount.toLocaleString()} ADs`;
  const version = meta.dataset_version ?? "v1";
  const source = "FAA Federal Register + DRS";

  return (
    <div className="status-bar" aria-label="Status">
      <div className="status-bar__left">
        <span className="status-bar__dot" aria-hidden />
        <span className="status-bar__text">
          {adLabel} · {version} · {source}
        </span>
      </div>
      <div className="status-bar__right">
        <span className="status-bar__hint">
          Press <kbd className="status-bar__kbd">⌘K</kbd> for commands
        </span>
      </div>
    </div>
  );
}
