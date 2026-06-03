import { useEffect, useRef, useState } from "react";
import { searchADByMakeModel, searchADByNumber } from "../api";
import { exportFolderCSV, exportFolderPDF } from "../export";
import { useAppData } from "../state";
import type { ADSummary, AircraftCollection } from "../types";
import { ADDetailView } from "./ADDetailView";
import { ADRow } from "./ADRow";
import { CollectionFormModal } from "./CollectionFormModal";

/// Collections tab — list / detail toggle.
/// Mirrors iOS `AircraftCollectionsView` and the ICD/LOINC desktop
/// `CollectionsView` (list state with create button → drill into a
/// detail that holds either auto-matched aircraft ADs or a manual
/// folder of items + per-item compliance ticks).
export function CollectionsPane() {
  const { collections } = useAppData();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = collections.find((c) => c.id === openId) ?? null;

  // The open collection got deleted somewhere — fall back to the list.
  useEffect(() => {
    if (openId && !open) setOpenId(null);
  }, [openId, open]);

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
    setItemCompliance,
  } = useAppData();

  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Auto-matched ADs for aircraft kind (broad query on the model).
  const [autoAds, setAutoAds] = useState<ADSummary[]>([]);
  const [autoLoading, setAutoLoading] = useState(false);

  // For folder kind: re-fetch summaries for each pinned item (slim store).
  const [pinnedSummaries, setPinnedSummaries] = useState<Record<string, ADSummary>>({});

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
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

  function confirmDelete() {
    setMenuOpen(false);
    if (window.confirm(`Delete "${collection.name}"? This cannot be undone.`)) {
      deleteCollection(collection.id);
      onBack();
    }
  }

  async function exportCSV() {
    setMenuOpen(false);
    try { if (await exportFolderCSV(collection)) flash("CSV saved"); }
    catch (e) { flash(`Export failed: ${e}`); }
  }
  async function exportPDF() {
    setMenuOpen(false);
    try { if (await exportFolderPDF(collection)) flash("PDF saved"); }
    catch (e) { flash(`Export failed: ${e}`); }
  }

  // The list source depends on kind:
  //  - aircraft + model set → auto-matched ADs
  //  - folder OR aircraft without model → manually pinned items only
  const showAuto = collection.kind === "aircraft" && !!collection.model;
  const pinnedAds = collection.items
    .map((i) => pinnedSummaries[i.adNumber])
    .filter((s): s is ADSummary => !!s);
  const listAds = showAuto ? autoAds : pinnedAds;

  return (
    <div className="split">
      <div className="split__left">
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
            <div className="menu-wrap" ref={menuRef}>
              <button className="icon-btn" title="Actions" onClick={() => setMenuOpen((o) => !o)}>⋯</button>
              {menuOpen && (
                <div className="menu" role="menu">
                  <button className="menu__item" onClick={() => { setMenuOpen(false); setRenameOpen(true); }}>
                    <span>Rename / edit</span>
                  </button>
                  <button className="menu__item" disabled={collection.items.length === 0 && !showAuto} onClick={exportCSV}>
                    <span>Export as CSV</span>
                  </button>
                  <button className="menu__item" disabled={collection.items.length === 0 && !showAuto} onClick={exportPDF}>
                    <span>Export as PDF</span>
                  </button>
                  <button className="menu__item menu__item--danger" onClick={confirmDelete}>
                    <span>Delete collection</span>
                  </button>
                </div>
              )}
            </div>
          </header>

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
            {listAds.map((ad) => {
              const item = collection.items.find((i) => i.adNumber === ad.adNumber);
              return (
                <div key={ad.adNumber} className="collection-row">
                  {!showAuto && (
                    <input
                      type="checkbox"
                      className="compliance-tick"
                      title={item?.complied ? "Mark not complied" : "Mark complied"}
                      checked={item?.complied ?? false}
                      onChange={(e) => setItemCompliance(collection.id, ad.adNumber, e.target.checked)}
                    />
                  )}
                  <div className="collection-row__main">
                    <ADRow
                      ad={ad}
                      selected={selected === ad.adNumber}
                      favorite={isFavorite(ad.adNumber)}
                      onSelect={() => setSelected(ad.adNumber)}
                      onToggleFavorite={() => toggleFavorite(ad)}
                    />
                    {!showAuto && item?.complied && item.compliedAt && (
                      <p className="collection-row__compliance">
                        ✓ Complied {new Date(item.compliedAt * 1000).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                  {!showAuto && (
                    <button
                      className="icon-btn"
                      title="Remove from folder"
                      onClick={() => removeFromCollection(collection.id, ad.adNumber)}
                    >
                      ✕
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
      <div className="split__right">
        <ADDetailView adNumber={selected} />
      </div>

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
    </div>
  );
}
