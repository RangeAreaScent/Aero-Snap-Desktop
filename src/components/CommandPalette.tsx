import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { searchADByNumber } from "../api";
import { useAppData } from "../state";
import type { ADSummary } from "../types";

/** Phase C (SNAP_DESKTOP_IMPROVEMENT_PLAN.md §11.3) — ⌘K command palette.
 *
 * Aero variant of the Tariff UK reference palette. Same five-group layout,
 * same noise-prevention rules, same cmdk-driven fuzzy filter.
 *
 *   1. AD search (query ≥ 2)           — top 5, debounced 150ms
 *   2. Recent (idle / empty query)     — top 3
 *   3. Favorites (idle / empty query)  — top 3
 *   4. Go to (always)                  — sidebar tab jumps, ⌘1~⌘6 hints
 *   5. Actions (always)                — Bluebook citation toggle,
 *                                        Collapse list pane
 *
 * cmdk hides empty groups via `[hidden]`, so the user never sees a heading
 * with no items beneath it.
 */

type Tab = "search" | "far" | "tcds" | "favorites" | "collections" | "settings";

interface Props {
  open: boolean;
  onClose: () => void;
  onJumpToAD: (adNumber: string) => void;
  onJumpToTab: (tab: Tab) => void;
}

export function CommandPalette({ open, onClose, onJumpToAD, onJumpToTab }: Props) {
  const [query, setQuery] = useState("");
  const [adResults, setAdResults] = useState<ADSummary[]>([]);
  const { recents, favorites } = useAppData();

  // Reset query whenever the palette opens or closes so re-opening starts
  // from a clean state.
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  // Debounced AD-number search. Two-character minimum matches Tariff UK's
  // noise rule — single-letter prefixes flood the palette with unrelated
  // matches and aren't actionable here.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setAdResults([]);
      return;
    }
    let active = true;
    const t = setTimeout(() => {
      searchADByNumber(q, 5)
        .then((r) => { if (active) setAdResults(r); })
        .catch(() => { if (active) setAdResults([]); });
    }, 150);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [query]);

  if (!open) return null;

  const trimmed = query.trim();
  const showIdleSuggestions = trimmed.length === 0;
  const showADs = trimmed.length >= 2 && adResults.length > 0;

  function jumpAD(adNumber: string) {
    onJumpToAD(adNumber);
    onClose();
  }
  function jumpTab(tab: Tab) {
    onJumpToTab(tab);
    onClose();
  }
  function toggleSplitCollapse() {
    const current = localStorage.getItem("aero.split.collapsed") === "1";
    localStorage.setItem("aero.split.collapsed", current ? "0" : "1");
    window.dispatchEvent(new CustomEvent("aero:split-toggle"));
    onClose();
  }

  return (
    <Command.Dialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      label="Command palette"
      className="cmdk-root"
    >
      <Command.Input
        placeholder="Type an AD number, command, or action…"
        value={query}
        onValueChange={setQuery}
        className="cmdk-input"
        autoFocus
      />
      <Command.List className="cmdk-list">
        <Command.Empty className="cmdk-empty">No matches</Command.Empty>

        {showADs && (
          <Command.Group heading="Airworthiness Directives" className="cmdk-group">
            {adResults.map((r) => (
              <Command.Item
                key={`ad-${r.adNumber}`}
                value={`ad ${r.adNumber} ${r.title}`}
                onSelect={() => jumpAD(r.adNumber)}
                className="cmdk-item"
              >
                <span className="cmdk-item__code">AD {r.adNumber}</span>
                <span className="cmdk-item__desc">{r.title || "—"}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {showIdleSuggestions && recents.length > 0 && (
          <Command.Group heading="Recent" className="cmdk-group">
            {recents.slice(0, 3).map((r) => (
              <Command.Item
                key={`recent-${r.adNumber}`}
                value={`recent ${r.adNumber} ${r.title}`}
                onSelect={() => jumpAD(r.adNumber)}
                className="cmdk-item"
              >
                <span className="cmdk-item__code">AD {r.adNumber}</span>
                <span className="cmdk-item__desc">{r.title || "—"}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {showIdleSuggestions && favorites.length > 0 && (
          <Command.Group heading="Favorites" className="cmdk-group">
            {favorites.slice(0, 3).map((f) => (
              <Command.Item
                key={`fav-${f.adNumber}`}
                value={`favorite ${f.adNumber}`}
                onSelect={() => jumpAD(f.adNumber)}
                className="cmdk-item"
              >
                <span className="cmdk-item__code">AD {f.adNumber}</span>
                <span className="cmdk-item__desc">Saved favorite</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}

        <Command.Group heading="Go to" className="cmdk-group">
          <Command.Item
            value="go to search find ad"
            onSelect={() => jumpTab("search")}
            className="cmdk-item"
          >
            <span className="cmdk-item__icon">⌕</span>
            <span className="cmdk-item__label">Search</span>
            <span className="cmdk-item__hint">⌘1</span>
          </Command.Item>
          <Command.Item
            value="go to far 14 cfr regulations sections"
            onSelect={() => jumpTab("far")}
            className="cmdk-item"
          >
            <span className="cmdk-item__icon">§</span>
            <span className="cmdk-item__label">14 CFR (FAR)</span>
            <span className="cmdk-item__hint">⌘2</span>
          </Command.Item>
          <Command.Item
            value="go to tcds type certificate data sheet aircraft"
            onSelect={() => jumpTab("tcds")}
            className="cmdk-item"
          >
            <span className="cmdk-item__icon">✈</span>
            <span className="cmdk-item__label">Type Certificates</span>
            <span className="cmdk-item__hint">⌘3</span>
          </Command.Item>
          <Command.Item
            value="go to favorites favourites starred"
            onSelect={() => jumpTab("favorites")}
            className="cmdk-item"
          >
            <span className="cmdk-item__icon">★</span>
            <span className="cmdk-item__label">Favorites</span>
            <span className="cmdk-item__hint">⌘4</span>
          </Command.Item>
          <Command.Item
            value="go to collections folders lists aircraft"
            onSelect={() => jumpTab("collections")}
            className="cmdk-item"
          >
            <span className="cmdk-item__icon">🗂</span>
            <span className="cmdk-item__label">Collections</span>
            <span className="cmdk-item__hint">⌘5</span>
          </Command.Item>
          <Command.Item
            value="go to settings preferences about help"
            onSelect={() => jumpTab("settings")}
            className="cmdk-item"
          >
            <span className="cmdk-item__icon">⚙</span>
            <span className="cmdk-item__label">Settings</span>
            <span className="cmdk-item__hint">⌘,</span>
          </Command.Item>
        </Command.Group>

        <Command.Group heading="Actions" className="cmdk-group">
          <Command.Item
            value="toggle collapse list pane sidebar split layout"
            onSelect={toggleSplitCollapse}
            className="cmdk-item"
          >
            <span className="cmdk-item__icon">⇆</span>
            <span className="cmdk-item__label">Toggle List Pane</span>
            <span className="cmdk-item__hint">⌘B</span>
          </Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
