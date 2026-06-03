import { useEffect, useState } from "react";
import { searchADByNumber } from "../api";
import { exportFavoritesCSV, exportFavoritesPDF } from "../export";
import { useAppData } from "../state";
import type { ADSummary } from "../types";
import { ADDetailView } from "./ADDetailView";
import { ADRow } from "./ADRow";

/// Two-pane Favorites tab — list on the left, detail on the right.
/// `FavoriteAD` is slim (`adNumber + savedAt`) so the summaries are
/// re-fetched from SQLite on mount. The fetch is one round-trip per
/// favorite (each tries the `adNumber` as a prefix and takes the
/// exact match) so the latency at 25-ish favorites is negligible.
export function FavoritesPane() {
  const { favorites, isFavorite, toggleFavorite, removeFavorite } = useAppData();
  const [selected, setSelected] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<Record<string, ADSummary>>({});
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  // Delete / Backspace on the selected row removes it. Skipped when
  // focus is in an input/textarea so the search box's delete still
  // edits text instead of dropping the highlighted favorite.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName.toLowerCase() ?? "";
      if (tag === "input" || tag === "textarea" || target?.isContentEditable) return;
      if (!selected) return;
      e.preventDefault();
      removeFavorite(selected);
      setSelected(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, removeFavorite]);

  // Re-fetch summaries whenever the favorites list changes.
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all(
      favorites.map(async (f) => {
        const hits = await searchADByNumber(f.adNumber, 1).catch(() => []);
        return hits.find((h) => h.adNumber === f.adNumber) ?? null;
      }),
    )
      .then((rows) => {
        if (!active) return;
        const map: Record<string, ADSummary> = {};
        for (const r of rows) if (r) map[r.adNumber] = r;
        setSummaries(map);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [favorites]);

  function flash(msg: string) {
    setStatus(msg);
    setTimeout(() => setStatus((s) => (s === msg ? null : s)), 2000);
  }

  const orderedAds = favorites
    .map((f) => summaries[f.adNumber])
    .filter((s): s is ADSummary => !!s);

  return (
    <div className="split">
      <div className="split__left">
        <section className="pane">
          <header className="pane__head pane__head--row">
            <div>
              <h1 className="pane__title">Favorites</h1>
              <p className="pane__sub">
                {favorites.length} starred AD{favorites.length === 1 ? "" : "s"}
                {loading && favorites.length > 0 && " — loading…"}
              </p>
            </div>
            {orderedAds.length > 0 && (
              <ExportMenu
                onCSV={async () => {
                  try { if (await exportFavoritesCSV(orderedAds)) flash("CSV saved"); }
                  catch (e) { flash(`Export failed: ${e}`); }
                }}
                onPDF={async () => {
                  try { if (await exportFavoritesPDF(orderedAds)) flash("PDF saved"); }
                  catch (e) { flash(`Export failed: ${e}`); }
                }}
              />
            )}
          </header>

          {favorites.length === 0 && (
            <div className="state-msg">
              <p className="state-msg__title">No favorites yet</p>
              <p>Tap the ☆ on any AD to save it here for one-tap recall.</p>
            </div>
          )}

          {status && <p className="pane__status">{status}</p>}

          <div className="result-list">
            {orderedAds.map((ad) => (
              <ADRow
                key={ad.adNumber}
                ad={ad}
                selected={selected === ad.adNumber}
                favorite={isFavorite(ad.adNumber)}
                onSelect={() => setSelected(ad.adNumber)}
                onToggleFavorite={() => {
                  toggleFavorite(ad);
                  // If we just removed the currently selected favorite, clear
                  // the detail pane so it doesn't show a stale ☆ icon.
                  if (selected === ad.adNumber) setSelected(null);
                }}
              />
            ))}
            {favorites.length > 0 && orderedAds.length === 0 && !loading && (
              <div className="state-msg">
                <p className="state-msg__title">Couldn't resolve favorites</p>
                <p>
                  {favorites.length} favorite{favorites.length === 1 ? " is" : "s are"} stored,
                  but the AD number{favorites.length === 1 ? "" : "s"} wasn't found in the
                  current bundled corpus. The dataset may have changed since the
                  favorite was added.
                </p>
                <button
                  className="btn"
                  onClick={() => {
                    for (const f of favorites) removeFavorite(f.adNumber);
                  }}
                >
                  Clear orphaned favorites
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
      <div className="split__right">
        <ADDetailView adNumber={selected} />
      </div>
    </div>
  );
}

function ExportMenu({ onCSV, onPDF }: { onCSV: () => void; onPDF: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    window.addEventListener("click", dismiss);
    return () => window.removeEventListener("click", dismiss);
  }, [open]);

  return (
    <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
      <button
        className="btn"
        onClick={() => setOpen((v) => !v)}
        title="Export"
      >
        Export ▾
      </button>
      {open && (
        <div className="menu" role="menu">
          <button className="menu__item" onClick={() => { setOpen(false); onCSV(); }}>
            <span>Export as CSV</span>
          </button>
          <button className="menu__item" onClick={() => { setOpen(false); onPDF(); }}>
            <span>Export as PDF</span>
          </button>
        </div>
      )}
    </div>
  );
}
