import { useEffect, useMemo, useRef, useState } from "react";
import "./styles.css";
import {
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
import { BrowsePane } from "./components/BrowsePane";
import { CollectionsPane } from "./components/CollectionsPane";
import { FARDetailView } from "./components/FARDetailView";
import { FavoritesPane } from "./components/FavoritesPane";
import { CommandPalette } from "./components/CommandPalette";
import { OnboardingView } from "./components/OnboardingView";
import { StatusBar } from "./components/StatusBar";
import { PremiumUnlockModal } from "./components/PremiumUnlockModal";
import { SettingsPane } from "./components/SettingsPane";
import { SplitPane } from "./components/SplitPane";
import { TCDSDetailView } from "./components/TCDSDetailView";
import { Toaster, showToast } from "./components/Toaster";
import { useListKeyNav } from "./hooks/useListKeyNav";
import { AppDataProvider, useAppData } from "./state";
import { SettingsProvider } from "./settings";
import { ask } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";

type Tab = "search" | "browse" | "far" | "tcds" | "favorites" | "collections" | "settings";
const TAB_ORDER: Tab[] = ["search", "browse", "far", "tcds", "favorites", "collections", "settings"];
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
  // Search state is lifted to AppShell so it survives sidebar tab switches.
  // Mirrors the iOS pattern where SearchViewModel is bound to the scene,
  // not the SearchView, and persists across tab navigation.
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<SearchMode>("all");
  const [farQuery, setFarQuery] = useState("");
  const [tcdsQuery, setTcdsQuery] = useState("");
  // Which collection is open in the Collections tab. Lifted here so
  // switching to Search/FAR/TCDS and back keeps the detail view open.
  const [openCollectionId, setOpenCollectionId] = useState<string | null>(null);
  // Phase C — ⌘K command palette.
  const [paletteOpen, setPaletteOpen] = useState(false);
  const {
    premiumPrompt, clearPremiumPrompt,
    favorites, toggleFavorite, isFavorite,
  } = useAppData();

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

  // Phase A (SNAP_DESKTOP_IMPROVEMENT_PLAN.md §11.1 Step A-4) — global
  // keyboard shortcuts. The contract matches Tariff UK reference:
  //
  //   ⌘F           Search tab + focus input
  //   ⌘1..7        Direct tab nav
  //   ⌘,           Settings
  //   ⌘N           Collections (where "New" lives)
  //   ⌘B           Toggle list pane collapse (existing splitter feature)
  //   ⌘C          Copy selected AD number (when nothing else is selected)
  //   ⌘D          Toggle favorite on the selected AD
  //   ⌘E          Export — delegated to CollectionsPane (its own listener)
  //
  // ⌘C / ⌘D skip when an input/textarea is focused so the native browser
  // copy and the user's typed text aren't hijacked.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const inEditable = tag === "input" || tag === "textarea";

      if (k === "k") {
        // Phase C — ⌘K toggles the command palette from anywhere.
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (k === "f") {
        e.preventDefault();
        setTab("search");
        // After React commits the Search tab, focus the search input.
        setTimeout(() => {
          const input = document.querySelector<HTMLInputElement>(
            ".pane .search-input",
          );
          input?.focus();
          input?.select();
        }, 0);
        return;
      }
      if (k === "n") { e.preventDefault(); setTab("collections"); return; }
      if (k === ",") { e.preventDefault(); setTab("settings"); return; }
      if (k === "b") {
        e.preventDefault();
        const current = localStorage.getItem("aero.split.collapsed") === "1";
        localStorage.setItem("aero.split.collapsed", current ? "0" : "1");
        window.dispatchEvent(new CustomEvent("aero:split-toggle"));
        return;
      }
      if (k === "c" && !inEditable && selectedAd) {
        e.preventDefault();
        navigator.clipboard.writeText(selectedAd).then(
          () => showToast(`Copied AD ${selectedAd}`),
          () => showToast("Clipboard write failed"),
        );
        return;
      }
      if (k === "d" && !inEditable && selectedAd) {
        e.preventDefault();
        const already = isFavorite(selectedAd);
        if (already) {
          // Toggle by reusing the existing summary if we already have it.
          const existing = favorites.find((f) => f.adNumber === selectedAd);
          // We only know the AD number; reconstruct just enough of an
          // ADSummary that the favorites store accepts it. toggleFavorite
          // treats it as a remove when one already exists.
          toggleFavorite({
            adNumber: selectedAd,
            adYear: parseInt(selectedAd.slice(0, 4), 10) || 0,
            title: "",
            effectiveDate: null,
            ataChapter: null,
            isEmergency: false,
            summary: "",
          });
          showToast(`Removed AD ${selectedAd} from favorites`);
          void existing; // silence unused warning
        } else {
          // Fetch the summary so the favorite carries the right metadata.
          searchADByNumber(selectedAd, 1)
            .then((rows) => {
              const hit = rows.find((r) => r.adNumber === selectedAd);
              if (hit) {
                toggleFavorite(hit);
                showToast(`Added AD ${selectedAd} to favorites`);
              }
            })
            .catch(() => showToast("Couldn't add to favorites"));
        }
        return;
      }
      const n = parseInt(k, 10);
      if (!Number.isNaN(n) && n >= 1 && n <= TAB_ORDER.length) {
        e.preventDefault();
        setTab(TAB_ORDER[n - 1]);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedAd, favorites, isFavorite, toggleFavorite]);

  // Cross-tab navigation: when a TCDS detail surfaces an applicable AD
  // and the user wants to inspect it, jump to Search with that AD selected.
  function jumpToAD(adNumber: string) {
    setSelectedAd(adNumber);
    setTab("search");
  }

  // Phase D — wire native menu items to the same actions the keyboard
  // handler uses. Every menu emits `menu:<id>` from Rust (see menu.rs);
  // we route here so the menu is purely a discoverable surface over the
  // existing behavior. External URLs (help.faa_drs etc.) are handled by
  // Rust's tauri_plugin_opener — no React round-trip needed.
  //
  // selectedAdRef lets the mount-once effect close over a stable ref instead
  // of re-registering all listeners on every row selection (listener race fix).
  const selectedAdRef = useRef<string | null>(null);
  useEffect(() => { selectedAdRef.current = selectedAd; }, [selectedAd]);

  useEffect(() => {
    const unlistens: Array<Promise<() => void>> = [];
    function on(id: string, fn: () => void) {
      // menu.rs replaces '.' with '_' before emit — mirror that here.
      unlistens.push(listen(`menu:${id.replace(/\./g, "_")}`, fn));
    }
    on("file.new_search", () => {
      setTab("search");
      setTimeout(() => {
        const input = document.querySelector<HTMLInputElement>(".pane .search-input");
        input?.focus();
        input?.select();
      }, 0);
    });
    on("file.command_palette", () => setPaletteOpen(true));
    on("file.export_collection", () => {
      // Defer to CollectionsPane's own ⌘E listener via a synthetic event.
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "e", metaKey: true, ctrlKey: true }),
      );
    });
    on("edit.copy_ad", () => {
      const ad = selectedAdRef.current;
      if (!ad) return;
      navigator.clipboard
        .writeText(ad)
        .then(() => showToast(`Copied AD ${ad}`))
        .catch(() => showToast("Clipboard write failed"));
    });
    on("edit.find", () => {
      setTab("search");
      setTimeout(() => {
        const input = document.querySelector<HTMLInputElement>(".pane .search-input");
        input?.focus();
        input?.select();
      }, 0);
    });
    on("view.tab_search", () => setTab("search"));
    on("view.tab_browse", () => setTab("browse"));
    on("view.tab_far", () => setTab("far"));
    on("view.tab_tcds", () => setTab("tcds"));
    on("view.tab_favorites", () => setTab("favorites"));
    on("view.tab_collections", () => setTab("collections"));
    on("view.tab_settings", () => setTab("settings"));
    on("view.toggle_split", () => {
      const cur = localStorage.getItem("aero.split.collapsed") === "1";
      localStorage.setItem("aero.split.collapsed", cur ? "0" : "1");
      window.dispatchEvent(new CustomEvent("aero:split-toggle"));
    });
    on("view.reset_splitter", () => {
      localStorage.removeItem("aero.split.leftWidth");
      localStorage.setItem("aero.split.collapsed", "0");
      window.dispatchEvent(new CustomEvent("aero:split-toggle"));
      window.dispatchEvent(new CustomEvent("aero:split-toggle"));
      showToast("List pane reset");
    });
    on("help.how_to_use", () => {
      setTab("settings");
      window.dispatchEvent(new CustomEvent("aero:open-info-panel", { detail: "howToUse" }));
    });
    on("help.database_details", () => {
      setTab("settings");
      window.dispatchEvent(new CustomEvent("aero:open-info-panel", { detail: "database" }));
    });
    return () => {
      unlistens.forEach((p) => p.then((fn) => fn()).catch(() => {}));
    };
  }, []); // mount-once — selectedAd accessed via selectedAdRef to avoid re-register

  return (
    <div className="app">
      <div className="app__main">
      <nav className="rail">
        <div className="rail__brand">Aero</div>
        <RailTab label="Search"      icon="⌕"  active={tab === "search"}      onClick={() => setTab("search")} />
        <RailTab label="Browse"      icon="◫"  active={tab === "browse"}      onClick={() => setTab("browse")} />
        <RailTab label="FAR"         icon="§"  active={tab === "far"}         onClick={() => setTab("far")} />
        <RailTab label="TCDS"        icon="✈"  active={tab === "tcds"}        onClick={() => setTab("tcds")} />
        <RailTab label="Favorites"   icon="★"  active={tab === "favorites"}   onClick={() => setTab("favorites")} />
        <RailTab label="Collections" icon="🗂" active={tab === "collections"} onClick={() => setTab("collections")} />
        <div className="rail__spacer" />
        <RailTab label="Settings"    icon="⚙"  active={tab === "settings"}    onClick={() => setTab("settings")} />
      </nav>

      <main className="content">
        {tab === "search" && (
          <SplitPane
            left={
              <SearchPane
                selectedAd={selectedAd}
                onSelect={setSelectedAd}
                query={searchQuery}
                setQuery={setSearchQuery}
                mode={searchMode}
                setMode={setSearchMode}
                onJumpToFAR={(sectionId) => { setSelectedFar(sectionId); setTab("far"); }}
              />
            }
            right={<ADDetailView adNumber={selectedAd} />}
          />
        )}
        {tab === "far" && (
          <SplitPane
            left={
              <FARPane
                selected={selectedFar}
                onSelect={setSelectedFar}
                query={farQuery}
                setQuery={setFarQuery}
              />
            }
            right={<FARDetailView sectionId={selectedFar} />}
          />
        )}
        {tab === "tcds" && (
          <SplitPane
            left={
              <TCDSPane
                selected={selectedTcds}
                onSelect={setSelectedTcds}
                query={tcdsQuery}
                setQuery={setTcdsQuery}
              />
            }
            right={<TCDSDetailView tcdsNumber={selectedTcds} onSelectAD={jumpToAD} />}
          />
        )}
        {tab === "browse"      && <BrowsePane />}
        {tab === "favorites"   && <FavoritesPane />}
        {tab === "collections" && (
          <CollectionsPane
            openId={openCollectionId}
            setOpenId={setOpenCollectionId}
          />
        )}
        {tab === "settings"    && <SettingsPane />}
      </main>
      </div>
      <StatusBar />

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
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onJumpToAD={(adNumber) => {
          setSelectedAd(adNumber);
          setTab("search");
        }}
        onJumpToTab={(t) => setTab(t)}
      />
      <Toaster />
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

// SplitPane lives in ./components/SplitPane.tsx — shared by every
// list+detail tab (Search / FAR / TCDS / Favorites / Collections).

// ===================== Search pane =====================

interface SearchPaneProps {
  selectedAd: string | null;
  onSelect: (adNumber: string | null) => void;
  query: string;
  setQuery: (v: string) => void;
  mode: SearchMode;
  setMode: (m: SearchMode) => void;
  onJumpToFAR: (sectionId: string) => void;
}

function SearchPane({
  selectedAd, onSelect, query, setQuery, mode, setMode, onJumpToFAR,
}: SearchPaneProps) {
  const [results, setResults] = useState<ADSummary[]>([]);
  const { recents, clearRecents } = useAppData();

  // Phase A fix (Tariff UK reference §11.1) — freeze the displayed
  // recents order during ↑↓ navigation. Without this, picking a row
  // triggers ADDetailView → pushRecent, which reorders recents so the
  // picked AD jumps to the top, making ArrowDown look like it
  // ping-pongs between rows 0 and 1. We re-snapshot only when the
  // *set* of AD numbers changes (a new one was viewed, or recents was
  // cleared) — pure reorder is ignored.
  const [stableRecents, setStableRecents] = useState<ADSummary[]>(recents);
  useEffect(() => {
    setStableRecents((prev) => {
      if (prev.length !== recents.length) return recents;
      const prevSet = new Set(prev.map((r) => r.adNumber));
      const hasNew = recents.some((r) => !prevSet.has(r.adNumber));
      return hasNew ? recents : prev;
    });
  }, [recents]);

  // Phase A — ↑↓ navigate either results (typing) or recents (idle).
  const navItems = useMemo<ADSummary[]>(
    () => (query.trim() ? results : stableRecents),
    [query, results, stableRecents],
  );
  useListKeyNav(navItems, selectedAd, onSelect);
  // Cross-reference hint — when the query looks like a 14 CFR citation,
  // surface a one-click jump to the FAR tab. AD search doesn't index CFR
  // text, so without this users typing "43.13" would see only ADs that
  // happen to mention it in passing (or nothing at all).
  const [cfrHint, setCfrHint] = useState<FARSection | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Multi-select is opt-in (iOS Photos-style). Default is single-tap-to-open,
  // which keeps the row layout clean. Tapping "Select multiple" reveals the
  // checkbox gutter + bulk-action bar.
  const [multiSelect, setMultiSelect] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkMenuOpen, setBulkMenuOpen] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<string | null>(null);
  const { isFavorite, toggleFavorite, collections, addToCollection } = useAppData();

  // Reset selection when the query/mode changes, OR when the user exits
  // multi-select mode — the picked-set would otherwise survive invisibly.
  useEffect(() => { setPicked(new Set()); }, [query, mode]);
  useEffect(() => { if (!multiSelect) setPicked(new Set()); }, [multiSelect]);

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
      setResults([]); setError(null); setLoading(false); setCfrHint(null);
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

  // 14 CFR cross-reference. If the query looks like a section number
  // (digits.digits or digits.digits.digits) and the FAR table has an
  // exact match, surface it above the AD results so the user doesn't
  // have to switch tabs to find "14 CFR § 43.13".
  useEffect(() => {
    const trimmed = query.trim();
    if (!/^\d+\.\d+(?:\.\d+)?$/.test(trimmed)) {
      setCfrHint(null);
      return;
    }
    let active = true;
    searchFAR(trimmed, 1)
      .then((rows) => { if (active) setCfrHint(rows[0] ?? null); })
      .catch(() => { if (active) setCfrHint(null); });
    return () => { active = false; };
  }, [query]);

  return (
    <section className="pane">
      <header className="pane__head">
        <h1 className="pane__title">Search</h1>
      </header>

      <input
        autoFocus
        className="search-input"
        placeholder="Search AD #, Make/Model, ATA, or full text"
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
      {!loading && !error && query.trim() && results.length === 0 && !cfrHint && (
        <p className="pane__status">No matches.</p>
      )}
      {bulkStatus && <p className="pane__status">{bulkStatus}</p>}

      {cfrHint && (
        <button
          className="xref-card"
          onClick={() => onJumpToFAR(cfrHint.id)}
          title="Open this section on the 14 CFR tab"
        >
          <span className="xref-card__label">14 CFR</span>
          <div className="xref-card__body">
            <div className="xref-card__cite">{cfrHint.citation}</div>
            <div className="xref-card__heading">{cfrHint.heading}</div>
          </div>
          <span className="xref-card__chevron">›</span>
        </button>
      )}

      {/* Multi-select toggle + bulk-action bar. The toggle sits where the
          bulk bar would otherwise pop in cold; the bar only renders once
          at least one row is picked. */}
      {results.length > 0 && (
        <div className="select-row">
          <button
            className={`btn btn--ghost${multiSelect ? " btn--ghost-on" : ""}`}
            onClick={() => setMultiSelect((v) => !v)}
            title={multiSelect ? "Exit multi-select" : "Select multiple ADs for bulk action"}
          >
            {multiSelect ? "✓ Selecting" : "Select multiple"}
          </button>
          {multiSelect && (
            <span className="select-row__hint">
              Tick rows to enable bulk add. Tap a row to open it as usual.
            </span>
          )}
        </div>
      )}

      {multiSelect && picked.size > 0 && (
        <div className="bulk-bar">
          <span className="bulk-bar__count">{picked.size} selected</span>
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
          <button className="btn" onClick={() => setPicked(new Set())}>Clear</button>
        </div>
      )}

      {!query.trim() && !loading && stableRecents.length === 0 && (
        <div className="empty-state">
          <p className="empty-state__title">Search the FAA AD library</p>
          <p className="empty-state__hint">
            Type an AD number (<code>2024-17-05</code>), a make/model
            (<code>boeing 737-800</code>), a 14 CFR citation
            (<code>43.13</code>), or any keyword. Switch modes with the
            chips above to narrow the search.
          </p>
        </div>
      )}

      {/* Phase A — Recent section. Renders when the query is empty and
          the user has opened at least one AD detail before. ↑↓ navigates
          this list just like a results list (via navItems). */}
      {!query.trim() && !loading && stableRecents.length > 0 && (
        <div className="recent-section">
          <div className="recent-section__head">
            <h2 className="recent-section__title">Recent</h2>
            <button
              className="recent-section__clear"
              onClick={async () => {
                // Tauri 2 webview silently swallows window.confirm; use
                // the plugin-dialog ask() Promise instead (Tariff UK pattern).
                const ok = await ask("Clear all recent ADs? This can't be undone.", {
                  title: "Clear Recent",
                  kind: "warning",
                });
                if (ok) {
                  clearRecents();
                  onSelect(null);
                }
              }}
            >
              Clear
            </button>
          </div>
          {/* Tariff UK Recent pattern — bare ADRow per item, the only
              affordance is the row click (open) and the inline star
              toggle. Bulk removal lives in the "Clear" button on the
              section header. */}
          <div className="result-list">
            {stableRecents.map((ad) => (
              <ADRow
                key={ad.adNumber}
                ad={ad}
                selected={selectedAd === ad.adNumber}
                favorite={isFavorite(ad.adNumber)}
                onSelect={() => onSelect(ad.adNumber)}
                onToggleFavorite={() => toggleFavorite(ad)}
              />
            ))}
          </div>
        </div>
      )}

      <div className="result-list">
        {results.map((r) => (
          <div
            key={r.adNumber}
            className={`search-row-wrap${multiSelect ? " search-row-wrap--multi" : ""}`}
          >
            {multiSelect && (
              <input
                type="checkbox"
                className="search-row__check"
                title="Select for bulk action"
                aria-label={`Select AD ${r.adNumber} for bulk action`}
                checked={picked.has(r.adNumber)}
                onChange={() => togglePicked(r.adNumber)}
              />
            )}
            <div className="search-row-wrap__row">
              <ADRow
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
  query: string;
  setQuery: (v: string) => void;
}

function FARPane({ selected, onSelect, query, setQuery }: FARPaneProps) {
  const [results, setResults] = useState<FARSection[]>([]);
  const [loading, setLoading] = useState(false);
  // Phase A — ↑↓ on the FAR list. useListKeyNav expects `adNumber`; we
  // adapt by projecting the FAR section's primary key (`id`) into that
  // field shape. The keyboard handler doesn't know it's not actually
  // an AD number, and the row's `data-ad-number` attribute matches.
  const navItems = useMemo(() => results.map((s) => ({ adNumber: s.id })), [results]);
  useListKeyNav(navItems, selected, onSelect);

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
      </header>
      <input
        className="search-input"
        placeholder="Section, heading, or citation"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {loading && <p className="pane__status">Loading…</p>}
      {!query.trim() && !loading && (
        <div className="empty-state">
          <p className="empty-state__title">14 CFR — Federal Aviation Regulations</p>
          <p className="empty-state__hint">
            Search a section number (<code>43.13</code>, <code>91.7</code>),
            a heading (<code>maintenance records</code>), or any citation
            text. Parts 39, 43, 65, 91, 121, 135, 145, and 147 are bundled.
          </p>
        </div>
      )}
      <div className="result-list">
        {results.map((s) => (
          <div key={s.id} className="search-row-wrap">
            <div className="search-row-wrap__row">
              <div
                role="button"
                tabIndex={0}
                data-ad-number={s.id}
                className={`code-row${selected === s.id ? " code-row--selected" : ""}`}
                onClick={() => onSelect(s.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(s.id);
                  }
                }}
              >
                <div className="code-row__main">
                  <div className="code-row__top">
                    <span className="code-row__code">{s.citation}</span>
                    <span className="badge">Part {s.partNumber}</span>
                  </div>
                  <div className="code-row__desc">{s.heading}</div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ===================== TCDS pane =====================

interface TCDSPaneProps {
  selected: string | null;
  onSelect: (tcdsNumber: string | null) => void;
  query: string;
  setQuery: (v: string) => void;
}

function TCDSPane({ selected, onSelect, query, setQuery }: TCDSPaneProps) {
  const [results, setResults] = useState<TCDSummary[]>([]);
  // Phase A — ↑↓ on the TCDS list, same projection trick as FAR.
  const navItems = useMemo(() => results.map((t) => ({ adNumber: t.tcdsNumber })), [results]);
  useListKeyNav(navItems, selected, onSelect);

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
        <h1 className="pane__title">Type Certificates</h1>
      </header>
      <input
        className="search-input"
        placeholder="Manufacturer, model, or TCDS number"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!query.trim() && (
        <div className="empty-state">
          <p className="empty-state__title">FAA Type Certificate Data Sheets</p>
          <p className="empty-state__hint">
            Type a manufacturer (<code>Cessna</code>), a model
            (<code>172</code>), or a TCDS number (<code>3A12</code>) to look
            up engine options, MTOW, applicable ADs, and the PDF on FAA DRS.
          </p>
        </div>
      )}
      <div className="result-list">
        {results.map((t) => (
          <div key={t.tcdsNumber} className="search-row-wrap">
            <div className="search-row-wrap__row">
              <div
                role="button"
                tabIndex={0}
                data-ad-number={t.tcdsNumber}
                className={`code-row${selected === t.tcdsNumber ? " code-row--selected" : ""}`}
                onClick={() => onSelect(t.tcdsNumber)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(t.tcdsNumber);
                  }
                }}
              >
                <div className="code-row__main">
                  <div className="code-row__top">
                    <span className="code-row__code">TCDS {t.tcdsNumber}</span>
                    <span className="badge">{t.category}</span>
                  </div>
                  <div className="code-row__desc">{t.manufacturer}</div>
                  <div className="code-row__chapter">{t.models}</div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}


export default App;
