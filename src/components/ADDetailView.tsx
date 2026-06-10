import { useEffect, useState } from "react";
import { getADDetail, getApplicability } from "../api";
import { useScrollResetOnChange } from "../hooks";
import { useAppData } from "../state";
import type { ADApplicability, ADDetail, ADSummary } from "../types";
import { NoteEditorModal } from "./NoteEditorModal";

interface Props {
  adNumber: string | null;
}

/// Mirrors iOS `ADDetailView.swift`. Sections, in order:
///   1. Header (title + meta chips)
///   2. Summary
///   3. Applies to (applicability matrix)
///   4. Notes (user-written, yellow card)
///   5. Full text (body — or "body dropped" notice with FR link)
///   6. References (Federal Register URL, official PDF, CFR amendment)
export function ADDetailView({ adNumber }: Props) {
  const [detail, setDetail] = useState<ADDetail | null>(null);
  const [applicability, setApplicability] = useState<ADApplicability[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [showNoteEditor, setShowNoteEditor] = useState(false);
  const rootRef = useScrollResetOnChange<HTMLDivElement>(adNumber);

  const {
    isFavorite, toggleFavorite,
    setNote, deleteNote, notes,
    collections, addToCollection, isInCollection,
    pushRecent,
  } = useAppData();

  useEffect(() => {
    if (!adNumber) {
      setDetail(null);
      setApplicability([]);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([getADDetail(adNumber), getApplicability(adNumber)])
      .then(([d, a]) => {
        if (!active) return;
        setDetail(d);
        setApplicability(a);
        if (!d) setError(`AD ${adNumber} was not found in the bundled corpus.`);
        // Phase A — push to recents only when the detail actually
        // resolved. Browsing past a row that 404s shouldn't pollute
        // the recents list.
        if (d) pushRecent(d.summary);
      })
      .catch((e) => {
        if (active) setError(String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [adNumber]);

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied((c) => (c === label ? null : c)), 1600);
    } catch (e) {
      console.error("copy failed:", e);
    }
  }

  if (!adNumber) {
    return <EmptyDetail />;
  }
  if (loading) {
    return (
      <div className="detail-pane detail-pane--empty">
        <p>Loading…</p>
      </div>
    );
  }
  if (error || !detail) {
    return (
      <div className="detail-pane detail-pane--empty">
        <p>{error ?? "Not found."}</p>
      </div>
    );
  }

  const s = detail.summary;
  // Materialise an ADSummary for the favorite toggle (the row component
  // expects a summary, the detail view holds a full detail).
  const asSummary: ADSummary = s;
  const note = notes[s.adNumber] ?? null;
  const fav = isFavorite(s.adNumber);

  const fullDetail = composeFullDetail(detail, applicability);

  return (
    <div className="detail-pane" ref={rootRef}>
      {/* ===== Header ===== */}
      <header className="detail-pane__head">
        <div className="detail-pane__top">
          <h2 className="detail-pane__id">AD {s.adNumber}</h2>
          <div className="detail-pane__actions">
            <button
              className={`star-btn${fav ? " star-btn--on" : ""}`}
              title={fav ? "Remove from favorites" : "Add to favorites"}
              onClick={() => toggleFavorite(asSummary)}
            >
              {fav ? "★" : "☆"}
            </button>
            <PinMenu
              ad={asSummary}
              collections={collections}
              addToCollection={addToCollection}
              isInCollection={isInCollection}
            />
            <CopyMenu
              onCopy={copy}
              short={s.adNumber}
              withTitle={`${s.adNumber} — ${s.title}`}
              full={fullDetail}
              copied={copied}
            />
          </div>
        </div>

        <h3 className="detail-pane__title">{s.title}</h3>

        <div className="meta-chips">
          {s.effectiveDate && <Chip>Effective {s.effectiveDate}</Chip>}
          {s.ataChapter && <Chip>ATA {s.ataChapter}</Chip>}
          {s.isEmergency && <Chip color="red">Emergency AD</Chip>}
          {detail.cfrAmendment && (
            <Chip>Amendment 39-{detail.cfrAmendment}</Chip>
          )}
        </div>

        {(detail.supersededBy || detail.supersedes) && (
          <div className="supersede-row">
            {detail.supersededBy && (
              <span className="supersede supersede--by">
                ↳ Superseded by AD {detail.supersededBy}
              </span>
            )}
            {detail.supersedes && (
              <span className="supersede">
                ↰ Supersedes AD {detail.supersedes}
              </span>
            )}
          </div>
        )}

        {detail.complianceTime && (
          <p className="detail-pane__compliance">
            ⏱ {detail.complianceTime}
          </p>
        )}
      </header>

      {/* ===== Summary ===== */}
      <Section title="Summary">
        <p className="detail-prose">{s.summary}</p>
      </Section>

      {/* ===== Applies to ===== */}
      {applicability.length > 0 && (
        <Section title={`Applies to (${applicability.length})`}>
          <ul className="applicability-list">
            {applicability.map((a, i) => (
              <li key={`${a.adNumber}-${i}`} className="applicability-row">
                <span className="applicability-row__mfr">{a.manufacturer}</span>
                <span className="applicability-row__model">{a.model}</span>
                {a.partType && (
                  <span className="applicability-row__part">[{a.partType}]</span>
                )}
                {a.serialRangeStart && a.serialRangeEnd && (
                  <span className="applicability-row__sn">
                    S/N {a.serialRangeStart}–{a.serialRangeEnd}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* ===== Notes (user-written) ===== */}
      <Section title="Notes">
        {note ? (
          <button
            className="note-card"
            onClick={() => setShowNoteEditor(true)}
            title="Edit note"
          >
            <p className="note-card__body">{note.body}</p>
            <p className="note-card__meta">
              Updated {new Date(note.updatedAt * 1000).toLocaleString()}
            </p>
          </button>
        ) : (
          <button
            className="link-btn"
            onClick={() => setShowNoteEditor(true)}
          >
            + Add a note
          </button>
        )}
      </Section>

      {/* ===== Full text ===== */}
      <Section title="Full text">
        {detail.body ? (
          <pre className="detail-prose detail-prose--mono">{detail.body}</pre>
        ) : (
          <p className="detail-prose detail-prose--muted">
            No body text in the bundle. Open the AD on Federal Register for the
            full document.
          </p>
        )}
      </Section>

      {/* ===== References ===== */}
      <Section title="References">
        <ul className="references">
          {detail.frUrl && (
            <li>
              <a href={detail.frUrl} target="_blank" rel="noreferrer">
                Federal Register entry
              </a>
            </li>
          )}
          {detail.pdfUrl && (
            <li>
              <a href={detail.pdfUrl} target="_blank" rel="noreferrer">
                Official PDF
              </a>
            </li>
          )}
          {detail.cfrAmendment && (
            <li className="references__static">
              Amendment 39-{detail.cfrAmendment} (14 CFR Part 39)
            </li>
          )}
        </ul>
      </Section>

      {showNoteEditor && (
        <NoteEditorModal
          adNumber={s.adNumber}
          initialBody={note?.body ?? ""}
          onSave={(b) => setNote(s.adNumber, b)}
          onDelete={note ? () => deleteNote(s.adNumber) : undefined}
          onClose={() => setShowNoteEditor(false)}
        />
      )}
    </div>
  );
}

// ===================== bits =====================

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="detail-section">
      <h4 className="detail-section__title">{title}</h4>
      {children}
    </section>
  );
}

function Chip({ children, color }: { children: React.ReactNode; color?: "red" }) {
  return (
    <span className={`chip-static${color === "red" ? " chip-static--red" : ""}`}>
      {children}
    </span>
  );
}

function PinMenu({
  ad, collections, addToCollection, isInCollection,
}: {
  ad: ADSummary;
  collections: ReturnType<typeof useAppData>["collections"];
  addToCollection: ReturnType<typeof useAppData>["addToCollection"];
  isInCollection: ReturnType<typeof useAppData>["isInCollection"];
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    window.addEventListener("click", dismiss);
    return () => window.removeEventListener("click", dismiss);
  }, [open]);

  // Only `folder` collections accept manual pins. `aircraft` collections
  // auto-match from the model; pinning ADs there is a no-op confusion.
  const folders = collections.filter((c) => c.kind === "folder");

  return (
    <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
      <button
        className="icon-btn"
        title="Add to folder"
        aria-label="Add to folder"
        onClick={() => setOpen((v) => !v)}
      >
        🗂
      </button>
      {open && (
        <div className="menu" role="menu">
          {folders.length === 0 ? (
            <div className="menu__empty">
              No folders yet. Create one in <strong>Collections</strong> first.
            </div>
          ) : (
            folders.map((f) => {
              const already = isInCollection(f.id, ad.adNumber);
              return (
                <button
                  key={f.id}
                  className="menu__item"
                  disabled={already}
                  onClick={() => { addToCollection(f.id, ad); setOpen(false); }}
                >
                  <span>{f.name}</span>
                  {already && <span className="menu__hint">In folder</span>}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

function CopyMenu({
  short, withTitle, full, copied, onCopy,
}: {
  short: string;
  withTitle: string;
  full: string;
  copied: string | null;
  onCopy: (label: string, text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    function dismiss() { setOpen(false); }
    window.addEventListener("click", dismiss);
    return () => window.removeEventListener("click", dismiss);
  }, [open]);

  return (
    <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
      <button
        className="icon-btn"
        title="Copy"
        aria-label="Copy"
        onClick={() => setOpen((v) => !v)}
      >
        ⧉
      </button>
      {open && (
        <div className="menu" role="menu">
          <MenuItem
            label="AD number"
            hint={copied === "ad" ? "Copied!" : undefined}
            onClick={() => { onCopy("ad", short); setOpen(false); }}
          />
          <MenuItem
            label="AD number + title"
            hint={copied === "title" ? "Copied!" : undefined}
            onClick={() => { onCopy("title", withTitle); setOpen(false); }}
          />
          <MenuItem
            label="Full detail"
            hint={copied === "full" ? "Copied!" : undefined}
            onClick={() => { onCopy("full", full); setOpen(false); }}
          />
        </div>
      )}
    </div>
  );
}

function MenuItem({
  label, hint, onClick,
}: {
  label: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button className="menu__item" role="menuitem" onClick={onClick}>
      <span>{label}</span>
      {hint && <span className="menu__hint">{hint}</span>}
    </button>
  );
}

// ===================== Copy composition =====================

/// Same shape as the iOS `AeroCopier.copyFullDetail(_:applicability:)` —
/// multi-line text suitable for pasting into a logbook entry.
function composeFullDetail(d: ADDetail, app: ADApplicability[]): string {
  const lines: string[] = [];
  lines.push(`AD ${d.summary.adNumber} — ${d.summary.title}`);
  if (d.summary.effectiveDate) lines.push(`Effective: ${d.summary.effectiveDate}`);
  if (d.summary.ataChapter)   lines.push(`ATA chapter: ${d.summary.ataChapter}`);
  if (d.summary.isEmergency)  lines.push(`Emergency AD`);
  if (d.cfrAmendment)         lines.push(`14 CFR Part 39 amendment: 39-${d.cfrAmendment}`);
  if (d.complianceTime)       lines.push(`Compliance: ${d.complianceTime}`);
  if (d.supersededBy)         lines.push(`Superseded by: AD ${d.supersededBy}`);
  if (d.supersedes)           lines.push(`Supersedes: AD ${d.supersedes}`);
  lines.push("");
  lines.push("Summary:");
  lines.push(d.summary.summary);
  if (app.length) {
    lines.push("");
    lines.push(`Applies to (${app.length}):`);
    for (const a of app) {
      const sn = a.serialRangeStart && a.serialRangeEnd
        ? `  S/N ${a.serialRangeStart}–${a.serialRangeEnd}`
        : "";
      const pt = a.partType ? ` [${a.partType}]` : "";
      lines.push(`  • ${a.manufacturer} ${a.model}${pt}${sn}`);
    }
  }
  if (d.frUrl) {
    lines.push("");
    lines.push(`Federal Register: ${d.frUrl}`);
  }
  if (d.pdfUrl) lines.push(`Official PDF:    ${d.pdfUrl}`);
  return lines.join("\n");
}

function EmptyDetail() {
  const isMac =
    typeof navigator !== "undefined" &&
    /Mac/i.test(navigator.platform || navigator.userAgent);
  const mod = isMac ? "⌘" : "Ctrl";
  return (
    <div className="detail-pane detail-pane--empty detail-empty">
      <div className="detail-empty__title">Select an AD</div>
      <div className="detail-empty__hint">
        Use the list on the left, or try these shortcuts:
      </div>
      <ul className="detail-empty__keys">
        <li><kbd>↑</kbd> <kbd>↓</kbd> Browse results and recents</li>
        <li><kbd>↵</kbd> Open the focused AD</li>
        <li><kbd>Esc</kbd> Return focus to the search box</li>
        <li><kbd>{mod}K</kbd> Command palette — jump to any AD</li>
        <li><kbd>{mod}F</kbd> Go to Search and focus the input</li>
        <li><kbd>{mod}C</kbd> Copy the selected AD number</li>
        <li><kbd>{mod}D</kbd> Star or unstar the selected AD</li>
        <li><kbd>{mod}B</kbd> Toggle the list pane</li>
        <li><kbd>{mod}1</kbd> Search</li>
        <li><kbd>{mod}2</kbd> Browse</li>
        <li><kbd>{mod}3</kbd> FAR — Federal Aviation Regulations</li>
        <li><kbd>{mod}4</kbd> TCDS — Type Certificate Data Sheets</li>
        <li><kbd>{mod}5</kbd> Favourites</li>
        <li><kbd>{mod}6</kbd> Collections</li>
        <li><kbd>{mod}7</kbd> Settings</li>
      </ul>
    </div>
  );
}

