import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { databaseMeta } from "../api";
import {
  FONT_FAMILIES, FONT_LABELS, FONT_SIZES, FONT_SIZE_LABELS,
  FREE_THEMES, PREMIUM_THEMES, THEME_LABELS,
  type FontFamily, type Theme,
  useSettings,
} from "../settings";
import { useAppData } from "../state";

// Font-face stacks for the "Aa" preview card.
const FONT_PREVIEW_STACK: Record<FontFamily, string> = {
  system:   '-apple-system, "Segoe UI", Roboto, sans-serif',
  inter:    '"Inter Variable", "Inter", sans-serif',
  atkinson: '"Atkinson Hyperlegible", sans-serif',
  quattro:  '"iA Writer Quattro", sans-serif',
};

/** Detects the hidden unlock rhythm: tap-tap · pause · tap-tap · pause · tap-tap.
 *  Mirrors the iOS app's SecretTapDetector. */
function useSecretRhythm(onTrigger: () => void) {
  const taps = useRef<number[]>([]);
  return useCallback(() => {
    const now = Date.now();
    const t = taps.current;
    if (t.length > 0 && now - t[t.length - 1] > 6000) t.length = 0;
    t.push(now);
    if (t.length > 6) t.splice(0, t.length - 6);
    if (t.length === 6) {
      const g = [t[1]-t[0], t[2]-t[1], t[3]-t[2], t[4]-t[3], t[5]-t[4]];
      const pair = (x: number) => x < 700;
      const gap  = (x: number) => x >= 700 && x <= 4500;
      if (pair(g[0]) && gap(g[1]) && pair(g[2]) && gap(g[3]) && pair(g[4])) {
        taps.current = [];
        onTrigger();
      }
    }
  }, [onTrigger]);
}

/// Settings tab — ICD-style layout (section cards, theme grid, font preview, segmented size).
export function SettingsPane() {
  const {
    theme, setTheme,
    fontFamily, setFontFamily,
    fontSize, setFontSize,
    citationStyle, setCitationStyle,
    unlocked, licenseKey,
    activateLicense, deactivateLicense,
    togglePremiumOverride,
  } = useSettings();
  const { promptPremium } = useAppData();

  const [flash, setFlash] = useState<string | null>(null);
  const secretTap = useSecretRhythm(() => {
    togglePremiumOverride().then(() => {
      setFlash("Premium override toggled");
      setTimeout(() => setFlash(null), 2500);
    });
  });

  function onThemeTap(t: Theme) {
    if (PREMIUM_THEMES.includes(t) && !unlocked) {
      promptPremium(
        `"${THEME_LABELS[t]}" is a premium theme. Support Aero Snap with a one-time purchase to unlock all four.`,
      );
      return;
    }
    setTheme(t);
  }

  return (
    <section className="pane settings-pane">
      <div className="settings-scroll">
        <h1 className="settings-title">Settings</h1>

        {/* ===== Appearance ===== */}
        <section className="settings-section">
          <h2 className="settings-heading">Appearance</h2>

          <p className="settings-sub">Free themes</p>
          <div className="theme-grid">
            {FREE_THEMES.map((t) => (
              <ThemeCard
                key={t}
                theme={t}
                selected={theme === t}
                locked={false}
                onClick={() => onThemeTap(t)}
              />
            ))}
          </div>

          <p className="settings-sub">Premium themes {unlocked ? "" : "🔒"}</p>
          <div className="theme-grid">
            {PREMIUM_THEMES.map((t) => (
              <ThemeCard
                key={t}
                theme={t}
                selected={theme === t}
                locked={!unlocked}
                onClick={() => onThemeTap(t)}
              />
            ))}
          </div>
          {!unlocked && (
            <p className="settings-hint">Unlock premium themes below.</p>
          )}

          <p className="settings-sub">Font</p>
          <div className="theme-grid theme-grid--4">
            {FONT_FAMILIES.map((f) => (
              <button
                key={f}
                className={`theme-card${fontFamily === f ? " theme-card--selected" : ""}`}
                onClick={() => setFontFamily(f)}
              >
                <span
                  className="font-preview"
                  style={{ fontFamily: FONT_PREVIEW_STACK[f] }}
                >
                  Aa
                </span>
                <span className="theme-card__label">{FONT_LABELS[f]}</span>
                {fontFamily === f && <span className="theme-card__check">✓</span>}
              </button>
            ))}
          </div>

          <p className="settings-sub">Text size</p>
          <div className="segmented">
            {FONT_SIZES.map((s) => (
              <button
                key={s}
                className={`segmented__opt${fontSize === s ? " segmented__opt--on" : ""}`}
                onClick={() => setFontSize(s)}
              >
                {FONT_SIZE_LABELS[s]}
              </button>
            ))}
          </div>
        </section>

        {/* ===== Copy format ===== */}
        <section className="settings-section">
          <h2 className="settings-heading">Copy format</h2>
          <p className="settings-sub">14 CFR citations</p>
          <div className="segmented">
            {(["plain", "bluebook"] as const).map((s) => (
              <button
                key={s}
                className={`segmented__opt${citationStyle === s ? " segmented__opt--on" : ""}`}
                onClick={() => setCitationStyle(s)}
              >
                {s === "plain" ? "Plain  (14 CFR § 43.13)" : "Bluebook  (14 C.F.R. § 43.13)"}
              </button>
            ))}
          </div>
        </section>

        {/* ===== License ===== */}
        <PremiumSection
          unlocked={unlocked}
          licenseKey={licenseKey}
          activateLicense={activateLicense}
          deactivateLicense={deactivateLicense}
        />

        {/* ===== Help / Data / About (Tariff UK pattern — modals inside Settings) ===== */}
        <AboutSections flash={flash} secretTap={secretTap} />
      </div>
    </section>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function ThemeCard({
  theme, selected, locked, onClick,
}: { theme: Theme; selected: boolean; locked: boolean; onClick: () => void }) {
  return (
    <button
      className={[
        "theme-card",
        selected ? "theme-card--selected" : "",
        locked   ? "theme-card--locked"   : "",
      ].filter(Boolean).join(" ")}
      onClick={onClick}
      title={locked ? `${THEME_LABELS[theme]} — premium` : THEME_LABELS[theme]}
    >
      <span className={`theme-swatch theme-swatch--${theme}`}>
        {locked && <span className="theme-swatch__lock">🔒</span>}
      </span>
      <span className="theme-card__label">{THEME_LABELS[theme]}</span>
      {selected && !locked && <span className="theme-card__check">✓</span>}
    </button>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="info-row">
      <span className="info-row__label">{label}</span>
      <span className="info-row__value">{value}</span>
    </div>
  );
}

function PremiumSection({
  unlocked, licenseKey, activateLicense, deactivateLicense,
}: {
  unlocked: boolean;
  licenseKey: string | null;
  activateLicense: (key: string) => Promise<void>;
  deactivateLicense: () => Promise<void>;
}) {
  const [keyInput, setKeyInput] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onActivate() {
    if (!keyInput.trim()) return;
    setBusy(true); setStatus(null);
    try {
      await activateLicense(keyInput.trim());
      setKeyInput("");
      setStatus("✓ License activated.");
    } catch (e) {
      setStatus(`Activation failed: ${e}`);
    } finally { setBusy(false); }
  }

  async function onDeactivate() {
    const ok = await ask("Release this machine's license slot?", {
      title: "Deactivate License",
      kind: "warning",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await deactivateLicense();
      setStatus("License deactivated on this machine.");
    } catch (e) {
      setStatus(`Deactivation failed: ${e}`);
    } finally { setBusy(false); }
  }

  return (
    <section className="settings-section">
      <h2 className="settings-heading">License</h2>
      <div className={`premium-box${unlocked ? " premium-box--on" : ""}`}>
        <p className="premium-box__title">
          {unlocked ? "✓ Premium unlocked" : "Aero Snap Supporter"}
        </p>
        {unlocked ? (
          <>
            {licenseKey && (
              <p className="premium-box__key">{maskKey(licenseKey)}</p>
            )}
            <p className="premium-box__text">
              All premium themes are unlocked on this machine. Thank you!
            </p>
            <div className="license-row">
              <button className="btn dev-btn" onClick={onDeactivate} disabled={busy}>
                {busy ? "…" : "Release this machine"}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="premium-box__text">
              Unlock Sky Blue, Peach Pink, Deep Charcoal, and Blueberry themes
              with a one-time purchase. One license, up to 2 machines.
            </p>
            <div className="license-row">
              <input
                className="text-input"
                placeholder="Paste your license key…"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                disabled={busy}
              />
              <button
                className="btn btn--primary"
                onClick={onActivate}
                disabled={busy || !keyInput.trim()}
              >
                {busy ? "Activating…" : "Activate"}
              </button>
            </div>
          </>
        )}
        {status && (
          <p className={`settings-hint${status.startsWith("✓") ? "" : " license-error"}`}>
            {status}
          </p>
        )}
      </div>
    </section>
  );
}

function maskKey(key: string): string {
  if (key.length <= 8) return key;
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

function formatCount(raw: string | undefined): string {
  if (raw == null) return "—";
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? raw : n.toLocaleString();
}

// ─── Help / Data / About (Tariff UK §SettingsView pattern) ──────────────────

type InfoPanel = "howToUse" | "database" | "about" | null;

function AboutSections({
  flash,
  secretTap,
}: {
  flash: string | null;
  secretTap: () => void;
}) {
  const [open, setOpen] = useState<InfoPanel>(null);
  const close = () => setOpen(null);

  // Phase D — let the native Help menu open these modals directly.
  // App.tsx dispatches `aero:open-info-panel` with the panel id when the
  // user clicks Help → How to Use / Database Details.
  useEffect(() => {
    function onOpen(e: Event) {
      const detail = (e as CustomEvent<InfoPanel>).detail;
      if (detail === "howToUse" || detail === "database" || detail === "about") {
        setOpen(detail);
      }
    }
    window.addEventListener("aero:open-info-panel", onOpen as EventListener);
    return () => window.removeEventListener("aero:open-info-panel", onOpen as EventListener);
  }, []);

  return (
    <>
      <section className="settings-section">
        <h2 className="settings-heading">Help</h2>
        <NavRow label="How to Use" onClick={() => setOpen("howToUse")} />
      </section>

      <section className="settings-section">
        <h2 className="settings-heading">Data</h2>
        <InfoRow label="Source" value="FAA Federal Register + DRS + eCFR" />
        <InfoRow label="Snapshot" value="v1 · 2026-06-01" />
        <InfoRow label="Coverage" value="9,408 Airworthiness Directives" />
        <InfoRow label="License" value="Public domain (17 U.S.C. § 105)" />
        <NavRow label="Database Details" onClick={() => setOpen("database")} />
      </section>

      <section className="settings-section">
        <h2 className="settings-heading">About</h2>
        <div className="info-row">
          <span className="info-row__label">Aero Snap</span>
          <span
            className="info-row__value"
            onClick={secretTap}
            style={{ cursor: "default" }}
          >
            Version 1.0.0
          </span>
        </div>
        {flash && <p className="settings-hint">{flash}</p>}
        <NavRow label="About This App" onClick={() => setOpen("about")} />
      </section>

      {open === "howToUse" && <HowToUseModal onClose={close} />}
      {open === "database" && <DatabaseModal onClose={close} />}
      {open === "about" && <AboutModal onClose={close} />}
    </>
  );
}

function NavRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="nav-row" onClick={onClick}>
      <span className="nav-row__label">{label}</span>
      <span className="nav-row__chevron">›</span>
    </button>
  );
}

// ─── Info modal shell + helpers ─────────────────────────────────────────────

function InfoModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="info-modal" onClick={(e) => e.stopPropagation()}>
        <div className="info-modal__header">
          <h3 className="info-modal__title">{title}</h3>
          <button className="modal__close" onClick={onClose}>✕</button>
        </div>
        <div className="info-modal__body">{children}</div>
      </div>
    </div>
  );
}

function ModalSection({
  heading,
  children,
}: {
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <div className="info-modal__section">
      <h4 className="info-modal__section-heading">{heading}</h4>
      {children}
    </div>
  );
}

// ─── How to Use modal ───────────────────────────────────────────────────────

function HowToUseModal({ onClose }: { onClose: () => void }) {
  const isMac =
    typeof navigator !== "undefined" &&
    /Mac/i.test(navigator.platform || navigator.userAgent);
  const mod = isMac ? "⌘" : "Ctrl";

  return (
    <InfoModal title="How to Use" onClose={onClose}>

      <ModalSection heading="Search — Airworthiness Directives">
        <p>
          The Search tab queries 9,400+ ADs offline. The default "All" mode
          cascades through AD number → make/model → full-text automatically,
          so you rarely need to switch modes.
        </p>
        <table className="howto-table">
          <tbody>
            <tr>
              <td>By AD number</td>
              <td>
                <code>2024-17-05</code> (exact), <code>2024-17</code> or{" "}
                <code>2024</code> (prefix). Single-digit segments auto-pad:{" "}
                <code>2024-7-5</code> → <code>2024-07-05</code>
              </td>
            </tr>
            <tr>
              <td>By make / model</td>
              <td>
                <code>boeing 737</code>, <code>A320</code>, <code>C172</code>.
                The C-prefix is aliased to the numeric model automatically.
              </td>
            </tr>
            <tr>
              <td>By ATA chapter</td>
              <td>
                <code>32</code> (landing gear), <code>27</code> (flight
                controls), <code>05</code> (time limits). Matches all ADs in
                that chapter.
              </td>
            </tr>
            <tr>
              <td>Full text</td>
              <td>
                <code>corrosion</code>, <code>fuel leak</code>,{" "}
                <code>spar cap</code> — FTS5 full-text search over the AD
                title, summary, and body text.
              </td>
            </tr>
          </tbody>
        </table>
        <p className="howto-note">
          Recent ADs you've viewed appear below the search box when the
          query is empty. ↑↓ navigates them like a results list.
        </p>
      </ModalSection>

      <ModalSection heading="FAR — 14 CFR (Federal Aviation Regulations)">
        <p>
          The FAR tab contains the full text of the 14 CFR Parts most
          relevant to airworthiness: Parts 39, 43, 65, 91, 121, 135, 145,
          and 147. Browse by part → subpart → section, or search by
          section number (<code>43.13</code>) or keyword (<code>return to
          service</code>).
        </p>
        <p className="howto-note">
          Cross-references from an AD's "References" section link directly
          into the FAR tab — tap the 14 CFR citation to jump there.
        </p>
      </ModalSection>

      <ModalSection heading="TCDS — Type Certificate Data Sheets">
        <p>
          The TCDS tab indexes FAA Type Certificate Data Sheets from the DRS
          catalog. Search by aircraft make/model (<code>Cessna 172</code>) or
          TC number (<code>3A12</code>). Each TCDS record links out to the
          official FAA PDF.
        </p>
      </ModalSection>

      <ModalSection heading="Browse">
        <p>
          The Browse tab lets you explore the AD corpus without knowing a
          specific AD number upfront. Choose a filter chip:
        </p>
        <table className="howto-table">
          <tbody>
            <tr>
              <td><strong>ATA Chapter</strong></td>
              <td>
                Lists every ATA 100 chapter that has at least one AD, sorted
                by chapter number. Click a chapter (e.g. ATA 32 — Landing
                Gear) to see all ADs in that system — useful when you're
                working a specific aircraft system and want to see the full
                directive landscape.
              </td>
            </tr>
            <tr>
              <td><strong>Make</strong></td>
              <td>
                Lists every manufacturer in the applicability table, ranked
                by AD count. Click a manufacturer to see all ADs that
                reference that make — handy for unfamiliar aircraft or
                checking a fleet at a new shop.
              </td>
            </tr>
            <tr>
              <td><strong>Emergency</strong></td>
              <td>
                Shows all ADs marked as Emergency ADs (EADs), sorted by
                effective date. Use this to quickly verify your fleet has no
                open emergency directives.
              </td>
            </tr>
          </tbody>
        </table>
        <p className="howto-note">
          Clicking any AD in Browse opens the full detail view on the right.
          ↑↓ keyboard navigation and the ☆ favorite button work as in Search.
        </p>
      </ModalSection>

      <ModalSection heading="Favorites">
        <p>
          Click the ☆ icon on any AD to save it to Favorites for instant
          recall. In the Favorites tab, use the ☐ button to enter select
          mode — pick multiple ADs, then export (PDF or CSV) or remove in
          one action.
        </p>
        <p className="howto-note">
          Delete or Backspace removes the currently highlighted favorite
          without entering select mode.
        </p>
      </ModalSection>

      <ModalSection heading="Collections">
        <p>
          Collections let you organise ADs around a task or a specific
          aircraft. Two kinds:
        </p>
        <table className="howto-table">
          <tbody>
            <tr>
              <td><strong>Aircraft folder</strong></td>
              <td>
                Set a make/model and applicable ADs auto-populate. Useful
                for tracking every directive that touches a specific tail.
              </td>
            </tr>
            <tr>
              <td><strong>Manual folder</strong></td>
              <td>
                Pin any AD from its detail view using the 🗂 button. Good
                for annual inspection checklists, audit packets, or
                customer hand-offs.
              </td>
            </tr>
          </tbody>
        </table>
        <p>
          Open a collection to mark individual ADs as complied (tick
          checkbox, date is recorded) or use the ☐ select button for bulk
          export or removal. Export the entire collection to PDF (A4,
          print-ready) or CSV for log-book reference.
        </p>
      </ModalSection>

      <ModalSection heading="Export">
        <table className="howto-table">
          <tbody>
            <tr>
              <td>Collection → PDF</td>
              <td>Open a collection → Export ▾ → Export as PDF</td>
            </tr>
            <tr>
              <td>Collection → CSV</td>
              <td>Open a collection → Export ▾ → Export as CSV</td>
            </tr>
            <tr>
              <td>Favorites → PDF / CSV</td>
              <td>Favorites tab → Export ▾ in the header</td>
            </tr>
            <tr>
              <td>Bulk export (selection)</td>
              <td>
                Favorites or Collection → ☐ → pick items → 📄 or 📊
              </td>
            </tr>
          </tbody>
        </table>
        <p className="howto-note">
          PDF output is A4, one AD per page-block with title, effective
          date, applicability, and compliance status. Designed to file
          alongside a maintenance record.
        </p>
      </ModalSection>

      <ModalSection heading="Layout">
        <p>
          The list and detail panes are <strong>resizable</strong> — drag
          the divider between them. The «/» button on the divider collapses
          the list entirely to give the detail pane full width. Both the
          width and the collapsed state persist between sessions.
        </p>
      </ModalSection>

      <ModalSection heading="Keyboard Shortcuts">
        <table className="howto-table howto-table--kbd">
          <tbody>
            <tr>
              <td><kbd>↑</kbd> <kbd>↓</kbd></td>
              <td>Move through results / recents / favorites</td>
            </tr>
            <tr>
              <td><kbd>Enter</kbd></td>
              <td>Open the focused AD in the detail pane</td>
            </tr>
            <tr>
              <td><kbd>Esc</kbd></td>
              <td>Return focus to the search box</td>
            </tr>
            <tr>
              <td><kbd>{mod}K</kbd></td>
              <td>Command palette — fuzzy-jump to any AD or tab</td>
            </tr>
            <tr>
              <td><kbd>{mod}F</kbd></td>
              <td>Focus the search input</td>
            </tr>
            <tr>
              <td><kbd>{mod}C</kbd></td>
              <td>Copy the selected AD number to clipboard</td>
            </tr>
            <tr>
              <td><kbd>{mod}D</kbd></td>
              <td>Star / unstar the selected AD</td>
            </tr>
            <tr>
              <td><kbd>{mod}B</kbd></td>
              <td>Collapse / expand the list pane</td>
            </tr>
            <tr>
              <td><kbd>{mod}1</kbd></td>
              <td>Search tab</td>
            </tr>
            <tr>
              <td><kbd>{mod}2</kbd></td>
              <td>Browse — ATA / Make / Emergency</td>
            </tr>
            <tr>
              <td><kbd>{mod}3</kbd></td>
              <td>FAR — 14 CFR</td>
            </tr>
            <tr>
              <td><kbd>{mod}4</kbd></td>
              <td>TCDS — Type Certificate Data Sheets</td>
            </tr>
            <tr>
              <td><kbd>{mod}5</kbd></td>
              <td>Favorites</td>
            </tr>
            <tr>
              <td><kbd>{mod}6</kbd></td>
              <td>Collections</td>
            </tr>
            <tr>
              <td><kbd>{mod}7</kbd> / <kbd>{mod}{","}</kbd></td>
              <td>Settings</td>
            </tr>
          </tbody>
        </table>
      </ModalSection>

      <ModalSection heading="Tips">
        <ul>
          <li>
            AD numbers with dashes (<code>2024-17-05</code>) and CFR
            citations with dots (<code>43.13</code>) both parse correctly
            — no escaping needed.
          </li>
          <li>
            Emergency ADs are tagged with a red "Emergency AD" chip in the
            detail view and are labelled <code>EAD</code> in full-text
            search.
          </li>
          <li>
            ATA chapters are stored zero-padded (<code>05</code>, not{" "}
            <code>5</code>). The search accepts either.
          </li>
          <li>
            The command palette (<kbd>{mod}K</kbd>) remembers your recent
            ADs and favorites — it's the fastest way to jump back to
            something you had open earlier.
          </li>
        </ul>
      </ModalSection>
    </InfoModal>
  );
}

// ─── Database modal ─────────────────────────────────────────────────────────

function DatabaseModal({ onClose }: { onClose: () => void }) {
  const [meta, setMeta] = useState<Record<string, string>>({});
  useEffect(() => { databaseMeta().then(setMeta).catch(() => {}); }, []);

  return (
    <InfoModal title="Database Details" onClose={onClose}>
      <ModalSection heading="Source">
        <p>
          Data is sourced from three U.S. federal services and bundled into a
          single offline SQLite file — the <strong>FAA Federal Register</strong>
          {" "}for Airworthiness Directives, the <strong>FAA Dynamic Regulatory
          System (DRS)</strong> for Type Certificate Data Sheets, and the{" "}
          <strong>eCFR</strong> for 14 CFR sections. No network call is made
          at runtime.
        </p>
        <table className="info-table">
          <tbody>
            <tr><td>AD source</td><td>FAA / Federal Register API</td></tr>
            <tr><td>14 CFR source</td><td>eCFR (Cornell LII mirror)</td></tr>
            <tr><td>TCDS source</td><td>FAA DRS catalog</td></tr>
            <tr><td>Format</td><td>SQLite + FTS5</td></tr>
            <tr><td>Snapshot</td><td>{meta.dataset_version ?? "v1"} · captured {meta.build_date ?? "2026-06-01"}</td></tr>
          </tbody>
        </table>
      </ModalSection>

      <ModalSection heading="Coverage">
        <table className="info-table">
          <tbody>
            <tr><td>Airworthiness Directives</td><td>{formatCount(meta.count_airworthiness_directives) || "9,408"}</td></tr>
            <tr><td>AD ↔ Make/Model rows</td><td>{formatCount(meta.count_ad_applicability) || "9,814"}</td></tr>
            <tr><td>14 CFR sections</td><td>{formatCount(meta.count_far_sections) || "—"}</td></tr>
            <tr><td>Type Certificate Data Sheets</td><td>{formatCount(meta.count_type_certificates) || "—"}</td></tr>
            <tr><td>Advisory Circulars</td><td>{formatCount(meta.count_advisory_circulars) || "—"}</td></tr>
            <tr><td>Bundled database size</td><td>86 MB</td></tr>
          </tbody>
        </table>
      </ModalSection>

      <ModalSection heading="What's Included">
        <ul>
          <li>Every AD issued between 2000-01-01 and the snapshot date</li>
          <li>Applicability rows joining ADs to manufacturer + model</li>
          <li>14 CFR Parts 39, 43, 65, 91, 121, 135, 145, 147 — full text</li>
          <li>Type Certificate Data Sheets from the FAA DRS catalog</li>
          <li>Advisory Circulars indexed by AC number + title</li>
          <li>FTS5 full-text index over AD body, summary, and title</li>
        </ul>
      </ModalSection>

      <ModalSection heading="What's Not Included">
        <ul>
          <li><strong>Service Bulletins</strong> — manufacturer-issued, not federal records</li>
          <li><strong>Live AD status</strong> — superseded chains reflect the snapshot date; verify against the FAA service for the current state</li>
          <li><strong>NPRMs / proposed rules</strong> — only final ADs are bundled</li>
          <li><strong>Foreign airworthiness directives</strong> — EASA, TCCA, CAA etc. are out of scope (see Aero Snap EU for EASA coverage)</li>
        </ul>
      </ModalSection>

      <ModalSection heading="Update Cadence">
        <p>
          The bundled database is refreshed on the same cadence as the iOS
          sister app. Out-of-band refreshes happen when the FAA publishes a
          large batch of emergency ADs or a schema change to the Federal
          Register API.
        </p>
      </ModalSection>

      <ModalSection heading="Licence — Public Domain">
        <p className="info-modal__ogl">
          FAA Airworthiness Directives, 14 CFR sections, and Type Certificate
          Data Sheets are U.S. federal records released into the public domain
          under <strong>17 U.S.C. § 105</strong>.<br />
          Sources: federalregister.gov · ecfr.gov · drs.faa.gov<br />
          Aero Snap is not affiliated with the FAA or the U.S. government.
          For any compliance decision, signed maintenance record, or return-to-
          service determination, always consult the official FAA source.
          Last bundle: {meta.build_date ?? "2026-06-01"}.
        </p>
      </ModalSection>
    </InfoModal>
  );
}

// ─── About modal ────────────────────────────────────────────────────────────

function AboutModal({ onClose }: { onClose: () => void }) {
  return (
    <InfoModal title="About Aero Snap" onClose={onClose}>
      <div className="info-modal__app-header">
        <div className="info-modal__app-name">Aero Snap</div>
        <div className="info-modal__app-version">Version 1.0.0</div>
        <div className="info-modal__app-tagline">
          FAA Airworthiness Directives, 14 CFR, and TCDS — offline, organised,
          and searchable in seconds.
        </div>
      </div>

      <ModalSection heading="Why This App Exists">
        <p>
          Looking up an Airworthiness Directive on the official FAA sites
          means navigating three separate services (Federal Register, DRS,
          eCFR), waiting for pages to load, and hoping the hangar Wi-Fi
          holds. For an A&P or IA doing an annual inspection, that friction
          compounds across dozens of lookups per job.
        </p>
        <p>
          Aero Snap puts all three sources — 9,400+ ADs, the relevant 14 CFR
          Parts, and the FAA TCDS catalog — into a single offline database on
          your computer. Every search returns in under 100 ms, whether you're
          at a desk, in a hangar with spotty cell service, or on the ramp
          with no network at all.
        </p>
        <p>
          Beyond fast lookup, Aero Snap is designed for <strong>AD
          management</strong>: star the directives that apply to your fleet,
          build an aircraft collection per tail number and let applicable ADs
          auto-populate, mark items complied with a date, and export a clean
          PDF or CSV for the maintenance record or a customer hand-off. The
          goal is to reduce the gap between "I need to know if this AD applies"
          and "I have it documented and filed."
        </p>
        <p>
          For situations where you don't have a specific AD number in mind —
          walking through an unfamiliar aircraft, auditing a fleet by make, or
          checking open emergency directives — the <strong>Browse tab</strong>{" "}
          lets you explore by ATA chapter, manufacturer, or emergency status
          without typing anything. It's the same offline corpus, just
          approached from the system or aircraft side rather than the document
          number side.
        </p>
      </ModalSection>

      <ModalSection heading="Free for Everyone">
        <p>
          Aero Snap is free to use with no ads, no subscription, and no
          account required. Every search, AD, 14 CFR section, TCDS lookup,
          favorite, and collection is available from day one.
        </p>
        <p>
          A one-time supporter purchase unlocks all premium themes and removes
          the free-plan limits on favorites (25) and collections (10). If the
          app saves you time, the supporter purchase is the way to say thanks.
        </p>
      </ModalSection>

      <ModalSection heading="Data & Offline">
        <p>
          The entire database is bundled with the app — no network request is
          made during normal use. AD content comes from the{" "}
          <strong>FAA / Federal Register API</strong>, 14 CFR sections from{" "}
          <strong>eCFR</strong>, and Type Certificate Data Sheets from the{" "}
          <strong>FAA Dynamic Regulatory System (DRS)</strong>. All are U.S.
          federal public-domain records (17 U.S.C. § 105).
        </p>
        <p className="info-modal__ogl">
          Aero Snap is not affiliated with the FAA or the U.S. government.
          Always verify final AD applicability, compliance status, and CFR
          citations with the official FAA service or a qualified Aviation
          Maintenance Technician before relying on them for any maintenance
          record, return-to-service determination, or compliance decision.
        </p>
      </ModalSection>

      <ModalSection heading="Privacy">
        <p>
          All data stays on your computer. Aero Snap does not collect,
          transmit, or share any personal information. The only outbound
          network request is an optional licence-key verification with the
          payment processor (Lemon Squeezy) when you enter a supporter key.
        </p>
      </ModalSection>

      <ModalSection heading="Open Source Licences">
        <p>
          Aero Snap is built on the following open-source components.
          Their authors' work made this app possible.
        </p>
        <div className="info-modal__oss-row">
          <strong>Tauri</strong>
          <span>Cross-platform desktop framework. MIT / Apache 2.0.</span>
        </div>
        <div className="info-modal__oss-row">
          <strong>React</strong>
          <span>UI framework by Meta Platforms. MIT License.</span>
        </div>
        <div className="info-modal__oss-row">
          <strong>TypeScript</strong>
          <span>Typed JavaScript by Microsoft. Apache 2.0.</span>
        </div>
        <div className="info-modal__oss-row">
          <strong>Vite</strong>
          <span>Frontend build tool by Evan You et al. MIT License.</span>
        </div>
        <div className="info-modal__oss-row">
          <strong>cmdk</strong>
          <span>Command palette component by Paco Coursey. MIT License.</span>
        </div>
        <div className="info-modal__oss-row">
          <strong>rusqlite</strong>
          <span>SQLite bindings for Rust. MIT License.</span>
        </div>
        <div className="info-modal__oss-row">
          <strong>serde / serde_json</strong>
          <span>Serialisation framework for Rust. MIT / Apache 2.0.</span>
        </div>
        <div className="info-modal__oss-row">
          <strong>rust_decimal</strong>
          <span>Decimal arithmetic for Rust. MIT License.</span>
        </div>
        <div className="info-modal__oss-row">
          <strong>printpdf</strong>
          <span>PDF generation for Rust. MIT License.</span>
        </div>
        <div className="info-modal__oss-row">
          <strong>Inter</strong>
          <span>Variable typeface by Rasmus Andersson. SIL OFL 1.1.</span>
        </div>
        <div className="info-modal__oss-row">
          <strong>SQLite</strong>
          <span>Embedded relational database. Public domain.</span>
        </div>
      </ModalSection>
    </InfoModal>
  );
}
