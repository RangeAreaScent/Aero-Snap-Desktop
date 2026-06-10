import { useEffect, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { searchADByMakeModel, searchADByNumber } from "../api";
import { exportFolderCSV, exportFolderPDF } from "../export";
import { useAppData } from "../state";
import type { ADSummary, AircraftCollection } from "../types";
import { useListKeyNav } from "../hooks/useListKeyNav";
import { ADDetailView } from "./ADDetailView";
import { ADRow } from "./ADRow";
import { CollectionFormModal } from "./CollectionFormModal";
import { SplitPane } from "./SplitPane";

/// Collections tab — list / detail toggle.
/// Mirrors iOS `AircraftCollectionsView` and the ICD/LOINC desktop
/// `CollectionsView` (list state with create button → drill into a
/// detail that holds either auto-matched aircraft ADs or a manual
/// folder of items + per-item compliance ticks).
interface CollectionsPaneProps {
  // Controlled from AppShell so the open collection survives sidebar
  // tab navigation — switching to Search and back used to dump the
  // user out of the detail view.
  openId: string | null;
  setOpenId: (id: string | null) => void;
}

export function CollectionsPane({ openId, setOpenId }: CollectionsPaneProps) {
  const { collections } = useAppData();
  const open = collections.find((c) => c.id === openId) ?? null;

  // The open collection got deleted somewhere — fall back to the list.
  useEffect(() => {
    if (openId && !open) setOpenId(null);
  }, [openId, open, setOpenId]);

  if (open) {
    return <CollectionDetail collection={open} onBack={() => setOpenId(null)} />;
  }
  return <CollectionList onOpen={setOpenId} />;
}

// ===================== List =====================

function CollectionList({ onOpen }: { onOpen: (id: string) => void }) {
  const { collections, createCollection, collectionsMax, promptPremium } = useAppData();
  const [creating, setCreating] = useState(false);

  const atLimit = collections.length >= collectionsMax;
  function startNew() {
    if (atLimit) {
      promptPremium(
        `The free plan keeps up to ${collectionsMax} aircraft / folders. ` +
          `Unlock unlimited with the supporter purchase.`,
      );
    } else {
      setCreating(true);
    }
  }

  return (
    <section className="pane">
      <header className="pane__head pane__head--row">
        <div>
          <h1 className="pane__title">Collections</h1>
          <p className="pane__sub">
            One folder per tail number (auto-matches applicable ADs) or a
            generic folder you populate by hand.
          </p>
        </div>
        <button className="btn btn--primary" onClick={startNew}>＋ New</button>
      </header>

      {collections.length === 0 && (
        <div className="state-msg">
          <p className="state-msg__title">No collections yet</p>
          <p>
            Create one per aircraft you maintain — set the model, and applicable
            ADs auto-populate. Or use a plain folder for ad-hoc groupings
            (annuals, recurring inspections, customer hand-offs).
          </p>
        </div>
      )}

      <div className="collection-grid">
        {collections.map((c) => (
          <button
            key={c.id}
            className="collection-card"
            onClick={() => onOpen(c.id)}
          >
            <div className="collection-card__top">
              <span className="collection-card__icon">
                {c.kind === "aircraft" ? "✈" : "🗂"}
              </span>
              <span className="collection-card__name">{c.name}</span>
            </div>
            {c.kind === "aircraft" && c.model && (
              <div className="collection-card__meta">{c.model}</div>
            )}
            <div className="collection-card__count">
              {c.kind === "aircraft"
                ? c.items.length > 0
                  ? `${c.items.length} pinned AD${c.items.length === 1 ? "" : "s"}`
                  : "Auto-matches by model"
                : `${c.items.length} item${c.items.length === 1 ? "" : "s"}`}
            </div>
          </button>
        ))}
      </div>

      {creating && (
        <CollectionFormModal
          title="New collection"
          submitLabel="Create"
          onClose={() => setCreating(false)}
          onSubmit={(form) => createCollection(form.name, form.kind, form)}
        />
      )}
    </section>
  );
}

// ===================== Detail =====================

interface DetailProps {
  collection: AircraftCollection;
  onBack: () => void;
}

function CollectionDetail({ collection, onBack }: DetailProps) {
  const {
    isFavorite, toggleFavorite,
    renameCollection, deleteCollection,
    addToCollection, removeFromCollection,
  } = useAppData();

  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Multi-select mode — same UX as Favorites: header "Select" button
  // toggles the mode, rows show a checkbox, and a bulk-action bar
  // appears with PDF / CSV / Remove (folder-only) / Cancel.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  // Auto-matched ADs for aircraft kind (broad query on the model).
  const [autoAds, setAutoAds] = useState<ADSummary[]>([]);
  const [autoLoading, setAutoLoading] = useState(false);

  // For folder kind: re-fetch summaries for each pinned item (slim store).
  const [pinnedSummaries, setPinnedSummaries] = useState<Record<string, ADSummary>>({});

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setExportMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // Aircraft kind: auto-match ADs by model.
  useEffect(() => {
    if (collection.kind !== "aircraft" || !collection.model) {
      setAutoAds([]);
      return;
    }
    let active = true;
    setAutoLoading(true);
    searchADByMakeModel(collection.model, 500)
      .then((rows) => { if (active) setAutoAds(rows); })
      .finally(() => { if (active) setAutoLoading(false); });
    return () => { active = false; };
  }, [collection.kind, collection.model]);

  // Folder + aircraft (manual pins): fetch summaries for each item.
  useEffect(() => {
    let active = true;
    Promise.all(
      collection.items.map(async (i) => {
        const hits = await searchADByNumber(i.adNumber, 1).catch(() => []);
        return hits.find((h) => h.adNumber === i.adNumber) ?? null;
      }),
    ).then((rows) => {
      if (!active) return;
      const map: Record<string, ADSummary> = {};
      for (const r of rows) if (r) map[r.adNumber] = r;
      setPinnedSummaries(map);
    });
    return () => { active = false; };
  }, [collection.items]);

  function flash(msg: string) {
    setStatus(msg);
    setTimeout(() => setStatus((s) => (s === msg ? null : s)), 2000);
  }

  async function confirmDelete() {
    setMenuOpen(false);
    // Tauri 2 webview silently swallows window.confirm; use ask() from
    // the plugin-dialog so the native OS dialog actually fires.
    const ok = await ask(`Delete "${collection.name}"? This cannot be undone.`, {
      title: "Delete Collection",
      kind: "warning",
    });
    if (ok) {
      deleteCollection(collection.id);
      onBack();
    }
  }

  async function exportCSV() {
    setExportMenuOpen(false);
    try { if (await exportFolderCSV(collection)) flash("CSV saved"); }
    catch (e) { flash(`Export failed: ${e}`); }
  }
  async function exportPDF() {
    setExportMenuOpen(false);
    try { if (await exportFolderPDF(collection)) flash("PDF saved"); }
    catch (e) { flash(`Export failed: ${e}`); }
  }

  // The Export and ⋯ menus are mutually exclusive — opening one closes
  // the other so they never overlap visually.
  function toggleExportMenu() {
    setMenuOpen(false);
    setExportMenuOpen((o) => !o);
  }
  function toggleMoreMenu() {
    setExportMenuOpen(false);
    setMenuOpen((o) => !o);
  }

  // The list source depends on kind:
  //  - aircraft + model set → auto-matched ADs
  //  - folder OR aircraft without model → manually pinned items only
  const showAuto = collection.kind === "aircraft" && !!collection.model;
  const pinnedAds = collection.items
    .map((i) => pinnedSummaries[i.adNumber])
    .filter((s): s is ADSummary => !!s);
  const listAds = showAuto ? autoAds : pinnedAds;

  // Auto-exit Select mode when the list empties.
  useEffect(() => {
    if (listAds.length === 0 && selecting) {
      setSelecting(false);
      setPicked(new Set());
    }
  }, [listAds.length, selecting]);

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
    return listAds.filter((a) => picked.has(a.adNumber));
  }
  async function bulkRemove() {
    if (picked.size === 0) return;
    const n = picked.size;
    const ok = await ask(
      `Remove ${n} AD${n === 1 ? "" : "s"} from "${collection.name}"?`,
      { title: "Remove from Collection", kind: "warning" },
    );
    if (!ok) return;
    picked.forEach((adNumber) => removeFromCollection(collection.id, adNumber));
    if (selected && picked.has(selected)) setSelected(null);
    cancelSelect();
    flash(`Removed ${n} AD${n === 1 ? "" : "s"}`);
  }
  async function bulkExportPDF() {
    const items = pickedAds();
    if (items.length === 0) return;
    // Reuse the existing folder export; the temporary AircraftCollection
    // shape is the same so we can build an ad-hoc one to feed the pipeline.
    const adHoc: AircraftCollection = {
      ...collection,
      items: collection.items.filter((i) => picked.has(i.adNumber)),
    };
    try {
      if (await exportFolderPDF(adHoc)) {
        flash(`Exported ${items.length} as PDF`);
        cancelSelect();
      }
    } catch (e) {
      flash(`Export failed: ${e}`);
    }
  }
  async function bulkExportCSV() {
    const items = pickedAds();
    if (items.length === 0) return;
    const adHoc: AircraftCollection = {
      ...collection,
      items: collection.items.filter((i) => picked.has(i.adNumber)),
    };
    try {
      if (await exportFolderCSV(adHoc)) {
        flash(`Exported ${items.length} as CSV`);
        cancelSelect();
      }
    } catch (e) {
      flash(`Export failed: ${e}`);
    }
  }

  // Phase A — ↑↓ navigate ADs inside the open collection (disabled in select mode).
  useListKeyNav(selecting ? [] : listAds, selected, setSelected);

  return (
    <>
      <SplitPane
        left={
          <section className="pane">
          <header className="pane__head pane__head--row">
            <button className="icon-btn" title="Back" onClick={onBack}>‹</button>
            <div className="collection-head">
              <span className="collection-head__icon">
                {collection.kind === "aircraft" ? "✈" : "🗂"}
              </span>
              <div>
                <div className="collection-head__name">{collection.name}</div>
                <div className="collection-head__meta">
                  {collection.kind === "aircraft"
                    ? collection.model
                      ? `${collection.model} · ${listAds.length} applicable AD${listAds.length === 1 ? "" : "s"}`
                      : "No model set — set one to auto-match ADs"
                    : `${collection.items.length} item${collection.items.length === 1 ? "" : "s"}`}
                </div>
              </div>
            </div>
            {!selecting && (
              <div className="collection-actions" ref={menuRef}>
                {listAds.length > 0 && (
                  <button
                    className="icon-btn"
                    onClick={() => setSelecting(true)}
                    title="Select items"
                  >
                    ☐
                  </button>
                )}
                {/* Export is its own visible button — the most frequent action
                    in audit/turnover workflows, so it shouldn't be buried
                    inside the kebab. PDF / CSV chooser is a small dropdown. */}
                <div className="menu-wrap">
                  <button
                    className="icon-btn"
                    title="Export this collection"
                    onClick={toggleExportMenu}
                    disabled={collection.items.length === 0 && !showAuto}
                  >
                    ⬆
                  </button>
                  {exportMenuOpen && (
                    <div className="menu" role="menu">
                      <button className="menu__item" onClick={exportPDF}>
                        <span>Export as PDF</span>
                      </button>
                      <button className="menu__item" onClick={exportCSV}>
                        <span>Export as CSV</span>
                      </button>
                    </div>
                  )}
                </div>
                <div className="menu-wrap">
                  <button className="icon-btn" title="Actions" onClick={toggleMoreMenu}>⋯</button>
                  {menuOpen && (
                    <div className="menu" role="menu">
                      <button className="menu__item" onClick={() => { setMenuOpen(false); setRenameOpen(true); }}>
                        <span>Rename / edit</span>
                      </button>
                      <button className="menu__item menu__item--danger" onClick={confirmDelete}>
                        <span>Delete collection</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </header>

          {/* Multi-select action bar — folder collections expose Remove
              (you pinned them, you can unpin them); aircraft auto-match
              collections show only Export (the row → AD link is derived,
              not user-owned). */}
          {selecting && (
            <div className="multi-bar">
              <span className="multi-bar__count">
                {picked.size} of {listAds.length} selected
              </span>
              <button className="icon-btn" title="Export as PDF" disabled={picked.size === 0} onClick={bulkExportPDF}>📄</button>
              <button className="icon-btn" title="Export as CSV" disabled={picked.size === 0} onClick={bulkExportCSV}>📊</button>
              {!showAuto && (
                <button className="icon-btn icon-btn--danger" title="Remove from folder" disabled={picked.size === 0} onClick={bulkRemove}>🗑</button>
              )}
              <button className="icon-btn" title="Cancel" onClick={cancelSelect}>✕</button>
            </div>
          )}

          {collection.notes && (
            <p className="collection-notes">{collection.notes}</p>
          )}

          {status && <p className="pane__status">{status}</p>}

          {showAuto && autoLoading && <p className="pane__status">Matching ADs…</p>}

          {!showAuto && collection.items.length === 0 && (
            <div className="state-msg">
              <p className="state-msg__title">Empty folder</p>
              <p>Open an AD in Search and pin it from the detail view's folder menu.</p>
            </div>
          )}

          {showAuto && !collection.model && (
            <div className="state-msg">
              <p className="state-msg__title">No model set</p>
              <p>Set an aircraft model on this collection to see applicable ADs.</p>
            </div>
          )}

          {showAuto && collection.model && listAds.length === 0 && !autoLoading && (
            <div className="state-msg">
              <p className="state-msg__title">No matching ADs</p>
              <p>
                No AD references "{collection.model}" in the bundled corpus.
                Try a broader designation (e.g. "172" instead of "172S") —
                applicability rows are keyed to the model as published in the AD.
              </p>
            </div>
          )}

          <div className="result-list">
            {listAds.map((ad) => (
                <div key={ad.adNumber} className="search-row-wrap">
                  {/* Multi-select checkbox replaces the compliance tick
                      while we're in selecting mode; once the user cancels
                      the bar, the compliance tick returns. */}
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
                      onSelect={() => {
                        if (selecting) togglePick(ad.adNumber);
                        else setSelected(ad.adNumber);
                      }}
                      onToggleFavorite={() => toggleFavorite(ad)}
                    />
                  </div>
                </div>
            ))}
          </div>
          </section>
        }
        right={<ADDetailView adNumber={selected} />}
      />

      {renameOpen && (
        <CollectionFormModal
          title="Edit collection"
          submitLabel="Save"
          initial={{
            name: collection.name,
            kind: collection.kind,
            model: collection.model,
            manufacturer: collection.manufacturer,
            notes: collection.notes,
          }}
          onClose={() => setRenameOpen(false)}
          onSubmit={(form) => {
            // Kind changes mid-flight aren't supported (would require
            // dropping items); only name updates land here for v1.
            renameCollection(collection.id, form.name);
          }}
        />
      )}

      {/* Unused-import quiet for `addToCollection` until the Detail-side
          "add to folder" menu lands in stage 3. */}
      {false && <span>{addToCollection.length}</span>}
    </>
  );
}
