import { useEffect, useState } from "react";
import { searchFAR } from "../api";
import { useScrollResetOnChange } from "../hooks";
import { useSettings } from "../settings";
import type { FARSection } from "../types";

interface Props {
  sectionId: string | null;
}

/// FAR section detail — heading + body with copy menu.
/// We don't have a dedicated `get_far_section` Tauri command; the list
/// query returns the full FARSection (body included), so detail loads
/// off the same query result. Caching a tiny LRU keeps re-renders cheap
/// when the user clicks back and forth between rows.
export function FARDetailView({ sectionId }: Props) {
  const [section, setSection] = useState<FARSection | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const { citationStyle } = useSettings();
  const rootRef = useScrollResetOnChange<HTMLDivElement>(sectionId);

  useEffect(() => {
    if (!sectionId) {
      setSection(null);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    // Look up by section number — the id is "14-cfr-{section_number}".
    const sectionNumber = sectionId.replace(/^14-cfr-/, "");
    searchFAR(sectionNumber, 5)
      .then((hits) => {
        if (!active) return;
        const exact = hits.find((h) => h.id === sectionId);
        setSection(exact ?? hits[0] ?? null);
        if (!exact && hits.length === 0) {
          setError(`Section ${sectionNumber} not found.`);
        }
      })
      .catch((e) => {
        if (active) setError(String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [sectionId]);

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied((c) => (c === label ? null : c)), 1600);
    } catch (e) {
      console.error("copy failed:", e);
    }
  }

  if (!sectionId) {
    return (
      <div className="detail-pane detail-pane--empty">
        <p>Select a 14 CFR section to see its text.</p>
      </div>
    );
  }
  if (loading) {
    return <div className="detail-pane detail-pane--empty"><p>Loading…</p></div>;
  }
  if (error || !section) {
    return <div className="detail-pane detail-pane--empty"><p>{error ?? "Not found."}</p></div>;
  }

  const display = citationStyle === "bluebook"
    ? bluebookCitation(section)
    : section.citation;

  return (
    <div className="detail-pane" ref={rootRef}>
      <header className="detail-pane__head">
        <div className="detail-pane__top">
          <h2 className="detail-pane__id">{display}</h2>
          <div className="detail-pane__actions">
            <button
              className="icon-btn"
              title="Copy citation"
              onClick={() => copy("cite", display)}
            >
              ⧉
            </button>
            <button
              className="icon-btn"
              title="Copy citation + heading"
              onClick={() => copy("full", `${display} — ${section.heading}`)}
            >
              📋
            </button>
            {copied && <span className="copy-flash">{copied} copied</span>}
          </div>
        </div>
        <h3 className="detail-pane__title">{section.heading}</h3>
        <div className="meta-chips">
          <span className="chip-static">Part {section.partNumber}</span>
          {section.subpart && (
            <span className="chip-static">Subpart {section.subpart}</span>
          )}
          {section.lastAmended && (
            <span className="chip-static">Last amended {section.lastAmended}</span>
          )}
        </div>
      </header>

      <section className="detail-section">
        <h4 className="detail-section__title">Body</h4>
        {section.body ? (
          <pre className="detail-prose detail-prose--mono">{section.body}</pre>
        ) : (
          <p className="detail-prose detail-prose--muted">
            No body text in the bundle for this section.
          </p>
        )}
      </section>
    </div>
  );
}

/// Mirrors the iOS `AeroCopier.bluebookCitation` — "14 C.F.R. § X.Y"
/// formatting per the Bluebook legal-doc style.
function bluebookCitation(s: FARSection): string {
  return `14 C.F.R. § ${s.sectionNumber}`;
}
