import type { ADSummary } from "../types";

interface Props {
  ad: ADSummary;
  selected: boolean;
  favorite: boolean;
  onSelect: () => void;
  onToggleFavorite: () => void;
  /** Hide the inline ★ button. Used by Favorites tab where every row is
   *  by definition starred — the redundant icon adds noise without
   *  giving the user a new affordance. The detail-pane keeps its own
   *  star toggle so unfavoriting is still one click away. */
  hideStar?: boolean;
}

/// Compact AD list row used by Search / Favorites / Collections.
/// Mirrors the iOS `ADRow.swift` field set (number + EAD badge + ATA
/// + title + effective date) and the LOINC desktop `CodeRow` ergonomics
/// (full-row click to select + star button on the right + keyboard nav).
export function ADRow({
  ad,
  selected,
  favorite,
  onSelect,
  onToggleFavorite,
  hideStar = false,
}: Props) {
  return (
    <div
      className={`code-row${selected ? " code-row--selected" : ""}`}
      data-ad-number={ad.adNumber}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      aria-label={a11yLabel(ad)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="code-row__main">
        <div className="code-row__top">
          <span className="code-row__code">AD {ad.adNumber}</span>
          {ad.isEmergency && (
            <span className="badge badge--nonbillable" title="Emergency AD">
              EAD
            </span>
          )}
          {ad.ataChapter && (
            <span className="badge" title={`ATA chapter ${ad.ataChapter}`}>
              ATA {ad.ataChapter}
            </span>
          )}
        </div>
        <div className="code-row__desc">{ad.title}</div>
        {ad.effectiveDate && (
          <div className="code-row__chapter">Effective {ad.effectiveDate}</div>
        )}
      </div>
      {!hideStar && (
        <button
          className={`star-btn${favorite ? " star-btn--on" : ""}`}
          title={favorite ? "Remove from favorites" : "Add to favorites"}
          aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
        >
          {favorite ? "★" : "☆"}
        </button>
      )}
    </div>
  );
}

function a11yLabel(ad: ADSummary): string {
  const parts = [`Airworthiness Directive ${ad.adNumber}`];
  if (ad.isEmergency) parts.push("emergency");
  parts.push(ad.title);
  if (ad.ataChapter) parts.push(`ATA chapter ${ad.ataChapter}`);
  if (ad.effectiveDate) parts.push(`effective ${ad.effectiveDate}`);
  return parts.join(", ");
}
