import { useEffect, useMemo, useState } from "react";
import { searchADByMakeModel, searchTCDS } from "../api";
import { useScrollResetOnChange } from "../hooks";
import type { ADSummary, TCDSummary } from "../types";
import { ADRow } from "./ADRow";
import { useAppData } from "../state";

interface Props {
  tcdsNumber: string | null;
  onSelectAD: (adNumber: string) => void;
}

/// TCDS detail — mirrors iOS `TCDSDetailView` + `ADsForTCDSView`.
/// Header / models / specifications panel (parsed from the JSON blob)
/// plus an inline list of ADs that reference this aircraft.
export function TCDSDetailView({ tcdsNumber, onSelectAD }: Props) {
  const [tcds, setTcds] = useState<TCDSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [ads, setAds] = useState<ADSummary[]>([]);
  const [adsLoading, setAdsLoading] = useState(false);
  const { isFavorite, toggleFavorite } = useAppData();
  const rootRef = useScrollResetOnChange<HTMLDivElement>(tcdsNumber);

  // Load the TCDS row by hitting the search endpoint with the number.
  useEffect(() => {
    if (!tcdsNumber) {
      setTcds(null);
      setAds([]);
      return;
    }
    let active = true;
    setLoading(true);
    searchTCDS(tcdsNumber, 5)
      .then((hits) => {
        if (!active) return;
        setTcds(hits.find((h) => h.tcdsNumber === tcdsNumber) ?? null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [tcdsNumber]);

  // Load applicable ADs: query needle = first word of manufacturer +
  // first model. Mirrors iOS `ADsForTCDSView` heuristic.
  useEffect(() => {
    if (!tcds) {
      setAds([]);
      return;
    }
    const firstModel = tcds.models.split(",")[0]?.trim() ?? "";
    const mfrShort = tcds.manufacturer.split(" ")[0] ?? tcds.manufacturer;
    const needle = `${mfrShort} ${firstModel}`.trim();
    if (!needle) {
      setAds([]);
      return;
    }
    let active = true;
    setAdsLoading(true);
    searchADByMakeModel(needle, 500)
      .then((rows) => { if (active) setAds(rows); })
      .finally(() => { if (active) setAdsLoading(false); });
    return () => { active = false; };
  }, [tcds]);

  const specs = useMemo(() => parseSpecs(tcds?.specifications), [tcds]);

  if (!tcdsNumber) {
    return (
      <div className="detail-pane detail-pane--empty">
        <p>Select a type certificate to see its details.</p>
      </div>
    );
  }
  if (loading) {
    return <div className="detail-pane detail-pane--empty"><p>Loading…</p></div>;
  }
  if (!tcds) {
    return <div className="detail-pane detail-pane--empty"><p>Not found.</p></div>;
  }

  return (
    <div className="detail-pane" ref={rootRef}>
      <header className="detail-pane__head">
        <div className="detail-pane__top">
          <h2 className="detail-pane__id">TCDS {tcds.tcdsNumber}</h2>
        </div>
        <h3 className="detail-pane__title">{tcds.manufacturer}</h3>
        <div className="meta-chips">
          <span className="chip-static">{tcds.category}</span>
          {tcds.issueDate && (
            <span className="chip-static">Issued {tcds.issueDate}</span>
          )}
          {tcds.lastRevision && (
            <span className="chip-static">Revised {tcds.lastRevision}</span>
          )}
        </div>
      </header>

      <section className="detail-section">
        <h4 className="detail-section__title">Models</h4>
        <p className="detail-prose">{tcds.models}</p>
      </section>

      {specs.length > 0 && (
        <section className="detail-section">
          <h4 className="detail-section__title">Specifications</h4>
          <table className="spec-table">
            <tbody>
              {specs.map(({ label, value }) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="detail-section">
        <h4 className="detail-section__title">
          Applicable ADs {ads.length > 0 && `(${ads.length})`}
        </h4>
        {adsLoading && <p className="pane__status">Matching…</p>}
        {!adsLoading && ads.length === 0 && (
          <p className="detail-prose detail-prose--muted">
            No AD in the bundled corpus references {tcds.manufacturer}{" "}
            {tcds.models.split(",")[0]}.
          </p>
        )}
        <div className="result-list">
          {ads.slice(0, 50).map((ad) => (
            <ADRow
              key={ad.adNumber}
              ad={ad}
              selected={false}
              favorite={isFavorite(ad.adNumber)}
              onSelect={() => onSelectAD(ad.adNumber)}
              onToggleFavorite={() => toggleFavorite(ad)}
            />
          ))}
          {ads.length > 50 && (
            <p className="pane__status">
              Showing 50 of {ads.length}. Open the Search tab and filter
              for finer-grained results.
            </p>
          )}
        </div>
      </section>

      {tcds.pdfUrl && (
        <section className="detail-section">
          <h4 className="detail-section__title">References</h4>
          <ul className="references">
            <li>
              <a href={tcds.pdfUrl} target="_blank" rel="noreferrer">
                Open on FAA DRS
              </a>
            </li>
          </ul>
        </section>
      )}
    </div>
  );
}

// ----- spec JSON parser -----
//
// Same preferred-key ordering as iOS `TCDSDetailView.specs` for parity
// with the mobile app's display order. Unknown keys still render, just
// after the known ones, sorted alphabetically.
const PREFERRED_KEYS = [
  "common_name", "family",
  "engine", "engine_options",
  "category", "notable",
  "seats", "mtow_lbs",
];
const PRETTY_LABELS: Record<string, string> = {
  common_name:    "Common name",
  family:         "Family",
  engine:         "Engine",
  engine_options: "Engine options",
  category:       "Airworthiness category",
  notable:        "Notable",
  seats:          "Seats",
  mtow_lbs:       "MTOW (lbs)",
};

function parseSpecs(json: string | undefined): Array<{ label: string; value: string }> {
  if (!json) return [];
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (typeof raw !== "object" || raw === null) return [];
  const out: Array<{ label: string; value: string }> = [];
  const seen = new Set<string>();
  for (const key of PREFERRED_KEYS) {
    if (key in raw) {
      out.push({ label: PRETTY_LABELS[key] ?? key, value: String(raw[key]) });
      seen.add(key);
    }
  }
  for (const key of Object.keys(raw).sort()) {
    if (!seen.has(key)) {
      const pretty = key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      out.push({ label: pretty, value: String(raw[key]) });
    }
  }
  return out;
}
