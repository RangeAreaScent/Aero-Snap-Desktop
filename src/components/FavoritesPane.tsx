import { useEffect, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { searchADByNumber } from "../api";
import { exportFavoritesCSV, exportFavoritesPDF } from "../export";
import { useAppData } from "../state";
import type { ADSummary } from "../types";
import { useListKeyNav } from "../hooks/useListKeyNav";
import { ADDetailView } from "./ADDetailView";
import { ADRow } from "./ADRow";
import { SplitPane } from "./SplitPane";
import { showToast } from "./Toaster";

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

  // Polish Pack §10.3 — multi-select mode for bulk remove / bulk export.
  // ↑↓ navigation is gated off while selecting so checkbox toggle and
  // arrow-key list nav don't fight each other.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());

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

  // Phase A — ↑↓ navigate the favorites list. Disabled in multi-select
  // mode so the row click/checkbox owns interaction.
  useListKeyNav(selecting ? [] : orderedAds, selected, setSelected);

  // Exit multi-select if the list empties out (orphaned remove etc.).
  useEffect(() => {
    if (favorites.length === 0 && selecting) {
      setSelecting(false);
      setPicked(new Set());
    }
  }, [favorites.length, selecting]);

  function togglePick(adNumber: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(adNumber)) next.delete(adNumber);
      else next.add(adNumber);
      return next;
    });
  }
  function cancelSelect() {
    setSelecting(false);
    setPicked(new Set());
  }
  function pickedAds(): ADSummary[] {
    return orderedAds.filter((a) => picked.has(a.adNumber));
  }

  async function bulkRemove() {
    if (picked.size === 0) return;
    const n = picked.size;
    const ok = await ask(
      `Remove ${n} favorite${n === 1 ? "" : "s"}? This cannot be undone.`,
      { title: "Remove Favorites", kind: "warning" },
    );
    if (!ok) return;
    picked.forEach((c) => removeFavorite(c));
    if (selected && picked.has(selected)) setSelected(null);
    cancelSelect();
    showToast(`Removed ${n} favorite${n === 1 ? "" : "s"}`);
  }

  async function bulkExportPDF() {
    const items = pickedAds();
    if (items.length === 0) return;
    try {
      if (await exportFavoritesPDF(items)) {
        showToast(`Exported ${items.length} as PDF`);
        cancelSelect();
      }
    } catch (e) {
      flash(`Export failed: ${e}`);
    }
  }
  async function bulkExportCSV() {
    const items = pickedAds();
    if (items.length === 0) return;
    try {
      if (await exportFavoritesCSV(items)) {
        showToast(`Exported ${items.length} as CSV`);
        cancelSelect();
      }
    } catch (e) {
      flash(`Export failed: ${e}`);
    }
  }

  return (
    <SplitPane
      left={
        <section className="pane">
          <header className="pane__head pane__head--row">
            <div>
              <h1 className="pane__title">Favorites</h1>
              <p className="pane__sub">
                {selecting
                  ? `${picked.size} of ${orderedAds.length} selected`
                  : `${favorites.length} starred AD${favorites.length === 1 ? "" : "s"}${loading && favorites.length > 0 ? " — loading…" : ""}`}
              </p>
            </div>
            {!selecting && orderedAds.length > 0 && (
              <div style={{ display: "flex", gap: 8 }}>
                <button className="icon-btn" onClick={() => setSelecting(true)} title="Select items">
                  ☐
                </button>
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
              </div>
            )}
          </header>

          {/* Multi-select action bar — visible only in selecting mode. */}
          {selecting && (
            <div className="multi-bar">
              <span style={{ flex: 1 }} />
              <button className="icon-btn" title="Export as PDF" disabled={picked.size === 0} onClick={bulkExportPDF}>📄</button>
              <button className="icon-btn" title="Export as CSV" disabled={picked.size === 0} onClick={bulkExportCSV}>📊</button>
              <button className="icon-btn icon-btn--danger" title="Remove" disabled={picked.size === 0} onClick={bulkRemove}>🗑</button>
              <button className="icon-btn" title="Cancel" onClick={cancelSelect}>✕</button>
            </div>
          )}

          {favorites.length === 0 && (
            <div className="state-msg">
              <p className="state-msg__title">No favorites yet</p>
              <p>Tap the ☆ on any AD to save it here for one-tap recall.</p>
            </div>
          )}

          {status && <p className="pane__status">{status}</p>}

          <div className="result-list">
            {orderedAds.map((ad) => (
              <div key={ad.adNumber} className="search-row-wrap">
                {selecting && (
                  <input
                    type="checkbox"
                    className="search-row__check"
                    checked={picked.has(ad.adNumber)}
                    onChange={() => togglePick(ad.adNumber)}
                    aria-label={`Select AD ${ad.adNumber}`}
                  />
                )}
                <div className="search-row-wrap__row">
                  <ADRow
                    ad={ad}
                    selected={!selecting && selected === ad.adNumber}
                    favorite={isFavorite(ad.adNumber)}
                    hideStar
                    onSelect={() => {
                      if (selecting) togglePick(ad.adNumber);
                      else setSelected(ad.adNumber);
                    }}
                    onToggleFavorite={() => {
                      toggleFavorite(ad);
                      if (selected === ad.adNumber) setSelected(null);
                    }}
                  />
                </div>
              </div>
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
      }
      right={<ADDetailView adNumber={selected} />}
    />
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
        className="icon-btn"
        onClick={() => setOpen((v) => !v)}
        title="Export"
      >
        ⬆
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
