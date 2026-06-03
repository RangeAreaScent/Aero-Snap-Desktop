import { useEffect, useState } from "react";
import { databaseMeta } from "../api";
import {
  FONT_FAMILIES, FONT_LABELS, FONT_SIZES, FONT_SIZE_LABELS,
  FREE_THEMES, PREMIUM_THEMES, THEME_LABELS,
  type FontFamily, type FontSize, type Theme,
  useSettings,
} from "../settings";
import { useAppData } from "../state";

/// Settings tab — mirrors iOS `SettingsView.swift` section structure
/// (Appearance / Copy format / License / Data) with one omission:
/// the in-app App Icon picker is iOS-only (Tauri doesn't expose
/// alternate-icon switching on macOS / Windows the way UIKit does).
export function SettingsPane() {
  const {
    theme, setTheme,
    fontFamily, setFontFamily,
    fontSize, setFontSize,
    citationStyle, setCitationStyle,
    unlocked, licenseKey,
    activateLicense, deactivateLicense,
  } = useSettings();
  const { promptPremium } = useAppData();

  const [keyInput, setKeyInput] = useState("");
  const [licenseStatus, setLicenseStatus] = useState<string | null>(null);
  const [licenseBusy, setLicenseBusy] = useState(false);

  async function onActivate() {
    if (!keyInput.trim()) return;
    setLicenseBusy(true);
    setLicenseStatus(null);
    try {
      await activateLicense(keyInput.trim());
      setKeyInput("");
      setLicenseStatus("License activated.");
    } catch (e) {
      setLicenseStatus(`Activation failed: ${e}`);
    } finally {
      setLicenseBusy(false);
    }
  }

  async function onDeactivate() {
    if (!window.confirm("Release this machine's license slot?")) return;
    setLicenseBusy(true);
    try {
      await deactivateLicense();
      setLicenseStatus("License deactivated on this machine.");
    } catch (e) {
      setLicenseStatus(`Deactivation failed: ${e}`);
    } finally {
      setLicenseBusy(false);
    }
  }

  function onThemeTap(t: Theme) {
    const isPremium = PREMIUM_THEMES.includes(t);
    if (isPremium && !unlocked) {
      promptPremium(
        `"${THEME_LABELS[t]}" is a premium theme. Support Aero Snap with a one-time purchase to unlock all four.`,
      );
      return;
    }
    setTheme(t);
  }

  return (
    <section className="pane settings-pane">
      <header className="pane__head">
        <h1 className="pane__title">Settings</h1>
        <p className="pane__sub">
          Appearance, copy format, license, and dataset info.
        </p>
      </header>

      {/* ===== Appearance ===== */}
      <h2 className="section-title">Appearance</h2>

      <SettingsRow label="Theme">
        <div className="theme-grid">
          {[...FREE_THEMES, ...PREMIUM_THEMES].map((t) => {
            const isPremium = PREMIUM_THEMES.includes(t);
            const locked = isPremium && !unlocked;
            const active = theme === t;
            return (
              <button
                key={t}
                className={`theme-chip${active ? " theme-chip--active" : ""}${locked ? " theme-chip--locked" : ""}`}
                onClick={() => onThemeTap(t)}
                title={locked ? `${THEME_LABELS[t]} — premium` : THEME_LABELS[t]}
              >
                <span className={`theme-swatch theme-swatch--${t}`} aria-hidden />
                <span className="theme-chip__label">{THEME_LABELS[t]}</span>
                {locked && <span className="theme-chip__lock">🔒</span>}
                {active && !locked && <span className="theme-chip__check">✓</span>}
              </button>
            );
          })}
        </div>
      </SettingsRow>

      <SettingsRow label="UI font">
        <SegmentedPicker<FontFamily>
          options={FONT_FAMILIES}
          value={fontFamily}
          onChange={setFontFamily}
          render={(f) => FONT_LABELS[f]}
        />
      </SettingsRow>

      <SettingsRow label="Text size">
        <SegmentedPicker<FontSize>
          options={FONT_SIZES}
          value={fontSize}
          onChange={setFontSize}
          render={(s) => FONT_SIZE_LABELS[s]}
        />
      </SettingsRow>

      {/* ===== Copy format ===== */}
      <h2 className="section-title">Copy format</h2>

      <SettingsRow label="14 CFR citations">
        <SegmentedPicker
          options={["plain", "bluebook"] as const}
          value={citationStyle}
          onChange={setCitationStyle}
          render={(s) =>
            s === "plain" ? "Plain (14 CFR § 43.13)" : "Bluebook (14 C.F.R. § 43.13)"
          }
        />
      </SettingsRow>

      {/* ===== License ===== */}
      <h2 className="section-title">License</h2>

      <SettingsRow label="Status">
        <div className="license-status">
          {unlocked ? (
            <span className="license-status__badge license-status__badge--unlocked">
              ✓ Premium unlocked
            </span>
          ) : (
            <span className="license-status__badge">Free</span>
          )}
          {licenseKey && (
            <code className="license-status__key">{maskKey(licenseKey)}</code>
          )}
        </div>
      </SettingsRow>

      {!unlocked && (
        <SettingsRow label="Activate">
          <div className="license-form">
            <input
              className="search-input"
              placeholder="Paste your Lemon Squeezy license key"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              disabled={licenseBusy}
            />
            <button
              className="btn btn--primary"
              onClick={onActivate}
              disabled={licenseBusy || !keyInput.trim()}
            >
              {licenseBusy ? "Activating…" : "Activate"}
            </button>
          </div>
        </SettingsRow>
      )}

      {unlocked && (
        <SettingsRow label="Deactivate">
          <button
            className="btn"
            onClick={onDeactivate}
            disabled={licenseBusy}
          >
            {licenseBusy ? "…" : "Release this machine"}
          </button>
        </SettingsRow>
      )}

      {licenseStatus && (
        <p className="pane__status">{licenseStatus}</p>
      )}

      <p className="pane__note">
        Buy a license at <a href="https://lemonsqueezy.com" target="_blank" rel="noreferrer">Lemon Squeezy</a>{" "}
        (link will point at the Aero Snap product page once the purchase
        flow is wired). One license activates up to N machines; release
        a slot above before installing on a new one.
      </p>

      {/* ===== Data ===== */}
      <DataSection />
    </section>
  );
}

// ---------- bits ----------

function SettingsRow({
  label, children,
}: { label: string; children: React.ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-row__label">{label}</div>
      <div className="settings-row__control">{children}</div>
    </div>
  );
}

function SegmentedPicker<T extends string>({
  options, value, onChange, render,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  render: (v: T) => string;
}) {
  return (
    <div className="mode-row">
      {options.map((o) => (
        <button
          key={o}
          className={`chip${value === o ? " chip--active" : ""}`}
          onClick={() => onChange(o)}
        >
          {render(o)}
        </button>
      ))}
    </div>
  );
}

function maskKey(key: string): string {
  if (key.length <= 8) return key;
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

function DataSection() {
  const [meta, setMeta] = useState<Record<string, string>>({});
  useEffect(() => {
    databaseMeta().then(setMeta).catch(() => {});
  }, []);
  const rows: Array<{ label: string; key: string }> = [
    { label: "Airworthiness Directives",      key: "count_airworthiness_directives" },
    { label: "AD ↔ Make/Model rows",          key: "count_ad_applicability" },
    { label: "14 CFR sections",               key: "count_far_sections" },
    { label: "Type Certificate Data Sheets",  key: "count_type_certificates" },
    { label: "Advisory Circulars",            key: "count_advisory_circulars" },
    { label: "ADs with body dropped (15-yr)", key: "count__body_dropped" },
  ];
  return (
    <>
      <h2 className="section-title">Data</h2>
      <table className="meta-table">
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>{r.label}</td>
              <td className="meta-table__count">{formatCount(meta[r.key])}</td>
            </tr>
          ))}
          <tr><td>Dataset version</td><td className="meta-table__count">{meta.dataset_version ?? "—"}</td></tr>
          <tr><td>Build date</td>     <td className="meta-table__count">{meta.build_date ?? "—"}</td></tr>
        </tbody>
      </table>
    </>
  );
}

function formatCount(raw: string | undefined): string {
  if (raw == null) return "—";
  const n = parseInt(raw, 10);
  if (Number.isNaN(n)) return raw;
  return n.toLocaleString();
}
