import { useEffect, useMemo, useRef, useState } from "react";
import "./styles.css";
import {
  databaseMeta,
  searchADByATA,
  searchADByMakeModel,
  searchADByNumber,
  searchADBodyFTS,
  searchFAR,
  searchTCDS,
  storeRead,
  storeWrite,
} from "./api";
import type { ADSummary, FARSection, TCDSummary } from "./types";
import { ADDetailView } from "./components/ADDetailView";
import { ADRow } from "./components/ADRow";
import { CollectionsPane } from "./components/CollectionsPane";
import { FARDetailView } from "./components/FARDetailView";
import { FavoritesPane } from "./components/FavoritesPane";
import { OnboardingView } from "./components/OnboardingView";
import { PremiumUnlockModal } from "./components/PremiumUnlockModal";
import { SettingsPane } from "./components/SettingsPane";
import { TCDSDetailView } from "./components/TCDSDetailView";
import { useSecretTapDetector } from "./secret-tap";
import { AppDataProvider, useAppData } from "./state";
import { SettingsProvider, useSettings } from "./settings";

type Tab = "search" | "far" | "tcds" | "favorites" | "collections" | "settings" | "about";
const TAB_ORDER: Tab[] = ["search", "far", "tcds", "favorites", "collections", "settings", "about"];
type SearchMode = "all" | "adNumber" | "makeModel" | "ata" | "fts";

function App() {
  return (
    <SettingsProvider>
      <AppDataProvider>
        <AppShell />
      </AppDataProvider>
    </SettingsProvider>
  );
}

function AppShell() {
  const [tab, setTab] = useState<Tab>("search");
  const [selectedAd, setSelectedAd] = useState<string | null>(null);
  const [selectedFar, setSelectedFar] = useState<string | null>(null);
  const [selectedTcds, setSelectedTcds] = useState<string | null>(null);
  const { premiumPrompt, clearPremiumPrompt } = useAppData();

  // Onboarding gate — show on first launch (no flag yet in `store`),
  // hide after the user taps Get Started. Persisted via the same JSON-KV
  // command set as everything else, so it survives relaunch.
  const [seenOnboarding, setSeenOnboarding] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    storeRead<{ done: boolean }>("onboarding")
      .then((v) => { if (active) setSeenOnboarding(v?.done === true); })
      .catch(() => { if (active) setSeenOnboarding(true); });
    return () => { active = false; };
  }, []);

  // ⌘F → Search, ⌘N → Collections (where + New lives),
  // ⌘1..7 → direct tab nav (mirrors common Mac apps).
  // We skip when the user is typing in an input / textarea so single-key
  // shortcuts inside `<input>` don't get swallowed — modifier combos
  // still fire (Cmd/Ctrl is always a meta intention, not body text).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === "f") { e.preventDefault(); setTab("search"); return; }
      if (k === "n") { e.preventDefault(); setTab("collections"); return; }
      const n = parseInt(k, 10);
      if (!Number.isNaN(n) && n >= 1 && n <= TAB_ORDER.length) {
        e.preventDefault();
        setTab(TAB_ORDER[n - 1]);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Cross-tab navigation: when a TCDS detail surfaces an applicable AD
  // and the user wants to inspect it, jump to Search with that AD selected.
  function jumpToAD(adNumber: string) {
    setSelectedAd(adNumber);
    setTab("search");
  }

  return (
    <div className="app">
      <nav className="rail">
        <div className="rail__brand">Aero</div>
        <RailTab label="Search"      icon="⌕"  active={tab === "search"}      onClick={() => setTab("search")} />
        <RailTab label="FAR"         icon="§"  active={tab === "far"}         onClick={() => setTab("far")} />
        <RailTab label="TCDS"        icon="✈"  active={tab === "tcds"}        onClick={() => setTab("tcds")} />
        <RailTab label="Favorites"   icon="★"  active={tab === "favorites"}   onClick={() => setTab("favorites")} />
        <RailTab label="Collections" icon="🗂" active={tab === "collections"} onClick={() => setTab("collections")} />
        <div className="rail__spacer" />
        <RailTab label="Settings"    icon="⚙"  active={tab === "settings"}    onClick={() => setTab("settings")} />
        <RailTab label="About"       icon="ⓘ"  active={tab === "about"}       onClick={() => setTab("about")} />
      </nav>

      <main className="content">
        {tab === "search" && (
          <SplitPane
            left={<SearchPane selectedAd={selectedAd} onSelect={setSelectedAd} />}
            right={<ADDetailView adNumber={selectedAd} />}
          />
        )}
        {tab === "far" && (
          <SplitPane
            left={<FARPane selected={selectedFar} onSelect={setSelectedFar} />}
            right={<FARDetailView sectionId={selectedFar} />}
          />
        )}
        {tab === "tcds" && (
          <SplitPane
            left={<TCDSPane selected={selectedTcds} onSelect={setSelectedTcds} />}
            right={<TCDSDetailView tcdsNumber={selectedTcds} onSelectAD={jumpToAD} />}
          />
        )}
        {tab === "favorites"   && <FavoritesPane />}
        {tab === "collections" && <CollectionsPane />}
        {tab === "settings"    && <SettingsPane />}
        {tab === "about"       && <AboutPane />}
      </main>

      {seenOnboarding === false && (
        <OnboardingView
          onDismiss={() => {
            setSeenOnboarding(true);
            storeWrite("onboarding", { done: true }).catch(() => {});
          }}
        />
      )}

      {/* Global — any pane can call `promptPremium(...)` and the modal
          surfaces here. Before this lift the modal lived inside
          SettingsPane only, so prompts fired from Favorites/Collections
          set state but never showed UI. */}
      {premiumPrompt && (
        <PremiumUnlockModal
          message={premiumPrompt}
          onClose={clearPremiumPrompt}
        />
      )}
    </div>
  );
}

function RailTab({
  label, icon, active, onClick,
}: { label: string; icon: string; active: boolean; onClick: () => void }) {
  return (
    <button
      className={`rail__tab${active ? " rail__tab--active" : ""}`}
      onClick={onClick}
      title={label}
    >
      <span className="rail__icon">{icon}</span>
      <span className="rail__label">{label}</span>
    </button>
  );
}

/// Two-column layout — left = list, right = detail. Same idiom as the
/// LOINC desktop base. Lets the user keep a results list anchored on
/// the left while scrolling through long AD bodies on the right.
function SplitPane({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  return (
    <div className="split">
      <div className="split__left">{left}</div>
      <div className="split__right">{right}</div>
    </div>
  );
}

// ===================== Search pane =====================

interface SearchPaneProps {
  selectedAd: string | null;
  onSelect: (adNumber: string | null) => void;
}

function SearchPane({ selectedAd, onSelect }: SearchPaneProps) {
  const [mode, setMode] = useState<SearchMode>("all");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ADSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkMenuOpen, setBulkMenuOpen] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<string | null>(null);
  const { isFavorite, toggleFavorite, collections, addToCollection } = useAppData();

  // Reset selection when the search query or mode changes — the rows
  // about to render are a different set, so the picked-set is stale.
  useEffect(() => { setPicked(new Set()); }, [query, mode]);

  // Dismiss the bulk menu on outside click.
  useEffect(() => {
    if (!bulkMenuOpen) return;
    const dismiss = () => setBulkMenuOpen(false);
    window.addEventListener("click", dismiss);
    return () => window.removeEventListener("click", dismiss);
  }, [bulkMenuOpen]);

  function togglePicked(adNumber: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(adNumber)) next.delete(adNumber);
      else next.add(adNumber);
      return next;
    });
  }

  // Only `folder` collections accept manual additions — same gate
  // as the AD-detail PinMenu.
  const folders = collections.filter((c) => c.kind === "folder");

  function bulkAdd(folderId: string) {
    const adsToAdd = results.filter((r) => picked.has(r.adNumber));
    for (const ad of adsToAdd) addToCollection(folderId, ad);
    const folder = folders.find((c) => c.id === folderId);
    setBulkStatus(`Added ${adsToAdd.length} AD${adsToAdd.length === 1 ? "" : "s"} to ${folder?.name ?? "folder"}`);
    setPicked(new Set());
    setBulkMenuOpen(false);
    setTimeout(() => setBulkStatus((s) => (s?.startsWith("Added ") ? null : s)), 2400);
  }

  const debounceRef = useRef<number | null>(null);
  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]); setError(null); setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = window.setTimeout(async () => {
      try {
        const hits = await runSearch(mode, trimmed);
        setResults(hits);
        setError(null);
      } catch (e) {
        setError(String(e)); setResults([]);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [query, mode]);

  return (
    <section className="pane">
      <header className="pane__head">
        <h1 className="pane__title">Search</h1>
        <p className="pane__sub">
          AD #, Make/Model, ATA, 14 CFR citation, or full text — pick a
          mode or let "All" decide.
        </p>
      </header>

      <input
        autoFocus
        className="search-input"
        placeholder='Try "boeing 737-800", "2024-17-05", "43.13", or "corrosion"'
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="mode-row">
        {(["all", "adNumber", "makeModel", "ata", "fts"] as const).map((m) => (
          <button
            key={m}
            className={`chip${mode === m ? " chip--active" : ""}`}
            onClick={() => setMode(m)}
          >
            {modeLabel(m)}
          </button>
        ))}
      </div>

      {loading && <p className="pane__status">Searching…</p>}
      {error && <p className="pane__status pane__status--error">{error}</p>}
      {!loading && !error && query.trim() && results.length === 0 && (
        <p className="pane__status">No matches.</p>
      )}
      {bulkStatus && <p className="pane__status">{bulkStatus}</p>}

      {picked.size > 0 && (
        <div className="bulk-bar">
          <span className="bulk-bar__count">
            {picked.size} selected
          </span>
          <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
            <button
              className="btn btn--primary"
              onClick={() => setBulkMenuOpen((v) => !v)}
              disabled={folders.length === 0}
              title={folders.length === 0 ? "Create a folder in Collections first" : "Add selected ADs to a folder"}
            >
              Add to folder ▾
            </button>
            {bulkMenuOpen && (
              <div className="menu" role="menu">
                {folders.map((f) => (
                  <button key={f.id} className="menu__item" onClick={() => bulkAdd(f.id)}>
                    <span>{f.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="btn" onClick={() => setPicked(new Set())}>
            Clear
          </button>
        </div>
      )}

      <div className="result-list">
        {results.map((r) => (
          <div key={r.adNumber} className="search-row-wrap">
            <input
              type="checkbox"
              className="search-row__check"
              title="Select for bulk action"
              aria-label={`Select AD ${r.adNumber} for bulk action`}
              checked={picked.has(r.adNumber)}
              onChange={() => togglePicked(r.adNumber)}
            />
            <div className="search-row-wrap__row">
              <ADRow
            key={r.adNumber}
                ad={r}
                selected={selectedAd === r.adNumber}
                favorite={isFavorite(r.adNumber)}
                onSelect={() => onSelect(r.adNumber)}
                onToggleFavorite={() => toggleFavorite(r)}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function modeLabel(m: SearchMode): string {
  switch (m) {
    case "all":       return "All";
    case "adNumber":  return "AD #";
    case "makeModel": return "Make/Model";
    case "ata":       return "ATA";
    case "fts":       return "Full text";
  }
}

async function runSearch(mode: SearchMode, q: string): Promise<ADSummary[]> {
  switch (mode) {
    case "adNumber":  return searchADByNumber(q);
    case "makeModel": return searchADByMakeModel(q);
    case "ata":       return searchADByATA(q);
    case "fts":       return searchADBodyFTS(q);
    case "all": {
      const byNumber = await searchADByNumber(q, 25);
      if (byNumber.length) return byNumber;
      const byMM = await searchADByMakeModel(q, 25);
      if (byMM.length) return byMM;
      return searchADBodyFTS(q, 25);
    }
  }
}

// ===================== FAR pane =====================

interface FARPaneProps {
  selected: string | null;
  onSelect: (id: string | null) => void;
}

function FARPane({ selected, onSelect }: FARPaneProps) {
  const [query, setQuery] = useState("43.13");
  const [results, setResults] = useState<FARSection[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(async () => {
      const trimmed = query.trim();
      if (!trimmed) { setResults([]); return; }
      setLoading(true);
      try { setResults(await searchFAR(trimmed)); }
      finally { setLoading(false); }
    }, 220);
    return () => window.clearTimeout(t);
  }, [query]);

  return (
    <section className="pane">
      <header className="pane__head">
        <h1 className="pane__title">14 CFR</h1>
        <p className="pane__sub">Search by section number, heading, or citation.</p>
      </header>
      <input
        className="search-input"
        placeholder='Try "43.13" or "maintenance records"'
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {loading && <p className="pane__status">Loading…</p>}
      <div className="result-list">
        {results.map((s) => (
          <button
            key={s.id}
            className={`code-row${selected === s.id ? " code-row--selected" : ""}`}
            onClick={() => onSelect(s.id)}
          >
            <div className="code-row__main">
              <div className="code-row__top">
                <span className="code-row__code">{s.citation}</span>
                <span className="badge">Part {s.partNumber}</span>
              </div>
              <div className="code-row__desc">{s.heading}</div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

// ===================== TCDS pane =====================

interface TCDSPaneProps {
  selected: string | null;
  onSelect: (tcdsNumber: string | null) => void;
}

function TCDSPane({ selected, onSelect }: TCDSPaneProps) {
  const [query, setQuery] = useState("Cessna");
  const [results, setResults] = useState<TCDSummary[]>([]);

  useEffect(() => {
    const t = window.setTimeout(async () => {
      const trimmed = query.trim();
      if (!trimmed) { setResults([]); return; }
      setResults(await searchTCDS(trimmed));
    }, 220);
    return () => window.clearTimeout(t);
  }, [query]);

  return (
    <section className="pane">
      <header className="pane__head">
        <h1 className="pane__title">Type Certificate Data Sheets</h1>
        <p className="pane__sub">Search by manufacturer, model, or TCDS number.</p>
      </header>
      <input
        className="search-input"
        placeholder='Try "Cessna", "172", or "3A12"'
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="result-list">
        {results.map((t) => (
          <button
            key={t.tcdsNumber}
            className={`code-row${selected === t.tcdsNumber ? " code-row--selected" : ""}`}
            onClick={() => onSelect(t.tcdsNumber)}
          >
            <div className="code-row__main">
              <div className="code-row__top">
                <span className="code-row__code">TCDS {t.tcdsNumber}</span>
                <span className="badge">{t.category}</span>
              </div>
              <div className="code-row__desc">{t.manufacturer}</div>
              <div className="code-row__chapter">{t.models}</div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

// ===================== About pane =====================

function AboutPane() {
  const [meta, setMeta] = useState<Record<string, string>>({});
  const [secretToast, setSecretToast] = useState<string | null>(null);
  const { togglePremiumOverride, unlocked } = useSettings();

  useEffect(() => {
    databaseMeta().then(setMeta).catch(() => {});
  }, []);

  // 6-tap pattern on the version row toggles the supporter override.
  // Mirrors the iOS `SecretTapDetector` → `PurchaseManager.debugToggleUnlock()`.
  const registerTap = useSecretTapDetector(async () => {
    await togglePremiumOverride();
    // `unlocked` reads the value at hook-create time; the toast text uses
    // the *new* state by inverting the snapshot. Settings re-renders on
    // the next state push so the rest of the UI converges.
    setSecretToast(unlocked ? "🔒 Supporter relocked (debug)" : "🛠 Supporter unlocked (debug)");
    window.setTimeout(() => setSecretToast(null), 1800);
  });

  const counts = useMemo(() => [
    { label: "Airworthiness Directives",       key: "count_airworthiness_directives" },
    { label: "AD ↔ Make/Model rows",           key: "count_ad_applicability" },
    { label: "14 CFR sections",                key: "count_far_sections" },
    { label: "Type Certificate Data Sheets",   key: "count_type_certificates" },
    { label: "Advisory Circulars",             key: "count_advisory_circulars" },
    { label: "ADs with body dropped (15-yr)",  key: "count__body_dropped" },
  ], []);

  return (
    <section className="pane">
      {secretToast && (
        <div className="secret-toast">{secretToast}</div>
      )}

      <header className="pane__head">
        <h1 className="pane__title">Aero Snap — Desktop</h1>
        <p className="pane__sub">
          Offline FAA AD / 14 CFR / TCDS / AC reference for A&amp;P mechanics,
          IAs, and aircraft owners. Same bundled corpus as the iOS app.
        </p>
        <p
          className="pane__version"
          title="6-tap pattern (3 double-tap pairs with ~2s gaps) toggles the supporter override for debug / review"
          onClick={() => registerTap()}
        >
          Version 1.0.0
        </p>
      </header>

      <h2 className="section-title">Database</h2>
      <table className="meta-table">
        <tbody>
          {counts.map(({ label, key }) => (
            <tr key={key}>
              <td>{label}</td>
              <td className="meta-table__count">{formatCount(meta[key])}</td>
            </tr>
          ))}
          <tr><td>Dataset version</td><td className="meta-table__count">{meta.dataset_version ?? "—"}</td></tr>
          <tr><td>Build date</td>     <td className="meta-table__count">{meta.build_date ?? "—"}</td></tr>
        </tbody>
      </table>

      <h2 className="section-title">Disclaimer</h2>
      <p className="pane__note">
        Reference only — not the controlled document. For any compliance
        decision, return-to-service signoff, or signed maintenance record,
        consult the official FAA document via the in-app link or via
        drs.faa.gov. Snapshots age; verify currency on safety-critical work.
      </p>

      <h2 className="section-title">Source</h2>
      <p className="pane__note">
        FAA Airworthiness Directives (Federal Register), 14 CFR (eCFR),
        Type Certificate Data Sheets (FAA DRS), Advisory Circulars (FAA).
        Public-domain U.S. federal records under 17 U.S.C. § 105.
      </p>
    </section>
  );
}

function formatCount(raw: string | undefined): string {
  if (raw == null) return "—";
  const n = parseInt(raw, 10);
  if (Number.isNaN(n)) return raw;
  return n.toLocaleString();
}

export default App;
