import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { storeRead, storeWrite } from "./api";
import { useSettings } from "./settings";
import type {
  ADNote,
  ADSummary,
  AircraftCollection,
  AircraftCollectionItem,
  FavoriteAD,
} from "./types";

/** Free-tier capacity. Premium unlocks unlimited. */
export const FREE_FAVORITES_MAX = 25;
export const FREE_COLLECTIONS_MAX = 10;
/** Cap on the recents list. Tariff UK uses 50 — Aero matches for series parity. */
export const RECENT_MAX = 50;

/** Loads a JSON document once, then persists every change atomically. */
function usePersistentState<T>(
  name: string,
  initial: T,
): [T, (updater: (prev: T) => T) => void, boolean] {
  const [value, setValue] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    storeRead<T>(name)
      .then((data) => {
        if (data != null) setValue(data);
      })
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, [name]);

  useEffect(() => {
    if (!loaded.current) return;
    storeWrite(name, value).catch((e) =>
      console.error(`failed to persist ${name}:`, e),
    );
  }, [name, value]);

  const update = useCallback((updater: (prev: T) => T) => {
    setValue((prev) => updater(prev));
  }, []);

  return [value, update, ready];
}

/** Map of AD number → note for O(1) lookup in row rendering. */
type NoteMap = Record<string, ADNote>;

interface AppData {
  ready: boolean;

  // Favorites
  favorites: FavoriteAD[];
  isFavorite: (adNumber: string) => boolean;
  toggleFavorite: (ad: ADSummary) => void;
  removeFavorite: (adNumber: string) => void;

  // Collections (aircraft folders + plain folders)
  collections: AircraftCollection[];
  createCollection: (
    name: string,
    kind: AircraftCollection["kind"],
    opts?: { model?: string | null; manufacturer?: string | null; notes?: string | null },
  ) => string | null;
  renameCollection: (id: string, name: string) => void;
  deleteCollection: (id: string) => void;
  addToCollection: (id: string, ad: ADSummary) => void;
  removeFromCollection: (id: string, adNumber: string) => void;
  isInCollection: (id: string, adNumber: string) => boolean;
  setItemCompliance: (
    id: string,
    adNumber: string,
    complied: boolean,
    notes?: string | null,
  ) => void;

  // Notes (per AD)
  notes: NoteMap;
  noteText: (adNumber: string) => string | null;
  setNote: (adNumber: string, body: string) => void;
  deleteNote: (adNumber: string) => void;

  // Recents — LRU of last 50 ADs the user opened in the detail pane.
  // Surfaced in the Search empty-state and in the ⌘K palette so the user
  // can pop back to whatever they were looking at without re-typing.
  // Persists to disk via the same store pipeline as favorites/notes.
  recents: ADSummary[];
  pushRecent: (ad: ADSummary) => void;
  removeRecent: (adNumber: string) => void;
  clearRecents: () => void;

  /** Effective caps — Infinity when premium is unlocked. */
  favoritesMax: number;
  collectionsMax: number;
  /** A pending "this needs premium" message, or null. */
  premiumPrompt: string | null;
  promptPremium: (message: string) => void;
  clearPremiumPrompt: () => void;
}

const AppDataContext = createContext<AppData | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const { unlocked } = useSettings();
  const [favorites, updateFavorites, favReady] = usePersistentState<FavoriteAD[]>(
    "favorites",
    [],
  );
  const [collections, updateCollections, colReady] = usePersistentState<
    AircraftCollection[]
  >("collections", []);
  const [notes, updateNotes, notesReady] = usePersistentState<NoteMap>(
    "notes",
    {},
  );
  const [recents, updateRecents, recentsReady] = usePersistentState<ADSummary[]>(
    "recents",
    [],
  );
  const [premiumPrompt, setPremiumPrompt] = useState<string | null>(null);

  const favoritesMax = unlocked ? Infinity : FREE_FAVORITES_MAX;
  const collectionsMax = unlocked ? Infinity : FREE_COLLECTIONS_MAX;

  const promptPremium = useCallback((m: string) => setPremiumPrompt(m), []);
  const clearPremiumPrompt = useCallback(() => setPremiumPrompt(null), []);

  // ===== Favorites =====

  const isFavorite = useCallback(
    (adNumber: string) => favorites.some((f) => f.adNumber === adNumber),
    [favorites],
  );

  const toggleFavorite = useCallback(
    (ad: ADSummary) => {
      const exists = favorites.some((f) => f.adNumber === ad.adNumber);
      if (!exists && favorites.length >= favoritesMax) {
        setPremiumPrompt(
          `The free plan keeps up to ${FREE_FAVORITES_MAX} starred ADs. ` +
            `Unlock unlimited favorites with the supporter purchase.`,
        );
        return;
      }
      updateFavorites((prev) => {
        if (prev.some((f) => f.adNumber === ad.adNumber)) {
          return prev.filter((f) => f.adNumber !== ad.adNumber);
        }
        return [
          { adNumber: ad.adNumber, savedAt: Math.floor(Date.now() / 1000) },
          ...prev,
        ];
      });
    },
    [favorites, favoritesMax, updateFavorites],
  );

  const removeFavorite = useCallback(
    (adNumber: string) => {
      updateFavorites((prev) => prev.filter((f) => f.adNumber !== adNumber));
    },
    [updateFavorites],
  );

  // ===== Collections =====

  const createCollection = useCallback(
    (
      name: string,
      kind: AircraftCollection["kind"],
      opts?: { model?: string | null; manufacturer?: string | null; notes?: string | null },
    ): string | null => {
      if (!name.trim()) return null;
      if (collections.length >= collectionsMax) {
        setPremiumPrompt(
          `The free plan keeps up to ${FREE_COLLECTIONS_MAX} aircraft / folders. ` +
            `Unlock unlimited with the supporter purchase.`,
        );
        return null;
      }
      const id = crypto.randomUUID();
      updateCollections((prev) => [
        ...prev,
        {
          id,
          name: name.trim(),
          kind,
          model: opts?.model ?? null,
          manufacturer: opts?.manufacturer ?? null,
          notes: opts?.notes ?? null,
          createdAt: Math.floor(Date.now() / 1000),
          items: [],
        },
      ]);
      return id;
    },
    [collections, collectionsMax, updateCollections],
  );

  const renameCollection = useCallback(
    (id: string, name: string) => {
      updateCollections((prev) =>
        prev.map((c) => (c.id === id ? { ...c, name: name.trim() } : c)),
      );
    },
    [updateCollections],
  );

  const deleteCollection = useCallback(
    (id: string) => {
      updateCollections((prev) => prev.filter((c) => c.id !== id));
    },
    [updateCollections],
  );

  const addToCollection = useCallback(
    (id: string, ad: ADSummary) => {
      updateCollections((prev) =>
        prev.map((c) => {
          if (c.id !== id || c.items.some((i) => i.adNumber === ad.adNumber)) {
            return c;
          }
          const next: AircraftCollectionItem = {
            adNumber: ad.adNumber,
            complied: false,
            compliedAt: null,
            notes: null,
          };
          return { ...c, items: [...c.items, next] };
        }),
      );
    },
    [updateCollections],
  );

  const removeFromCollection = useCallback(
    (id: string, adNumber: string) => {
      updateCollections((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, items: c.items.filter((i) => i.adNumber !== adNumber) }
            : c,
        ),
      );
    },
    [updateCollections],
  );

  const isInCollection = useCallback(
    (id: string, adNumber: string) =>
      collections.find((c) => c.id === id)?.items.some((i) => i.adNumber === adNumber) ?? false,
    [collections],
  );

  const setItemCompliance = useCallback(
    (id: string, adNumber: string, complied: boolean, itemNotes?: string | null) => {
      updateCollections((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          return {
            ...c,
            items: c.items.map((i) =>
              i.adNumber === adNumber
                ? {
                    ...i,
                    complied,
                    compliedAt: complied ? Math.floor(Date.now() / 1000) : null,
                    notes: itemNotes !== undefined ? itemNotes : i.notes,
                  }
                : i,
            ),
          };
        }),
      );
    },
    [updateCollections],
  );

  // ===== Notes =====

  const noteText = useCallback(
    (adNumber: string) => notes[adNumber]?.body ?? null,
    [notes],
  );

  const setNote = useCallback(
    (adNumber: string, body: string) => {
      const trimmed = body.trim();
      if (!trimmed) {
        updateNotes((prev) => {
          const { [adNumber]: _, ...rest } = prev;
          return rest;
        });
        return;
      }
      updateNotes((prev) => ({
        ...prev,
        [adNumber]: {
          adNumber,
          body: trimmed,
          updatedAt: Math.floor(Date.now() / 1000),
        },
      }));
    },
    [updateNotes],
  );

  const deleteNote = useCallback(
    (adNumber: string) => {
      updateNotes((prev) => {
        const { [adNumber]: _, ...rest } = prev;
        return rest;
      });
    },
    [updateNotes],
  );

  // ===== Recents =====
  // Most-recently-viewed AD goes to position 0. If the AD is already in
  // the list, we promote (filter+prepend) rather than insert a duplicate.
  // Capped at RECENT_MAX (50, same as Tariff UK) so the persisted JSON
  // stays small.
  const pushRecent = useCallback(
    (ad: ADSummary) => {
      updateRecents((prev) => {
        const without = prev.filter((r) => r.adNumber !== ad.adNumber);
        return [ad, ...without].slice(0, RECENT_MAX);
      });
    },
    [updateRecents],
  );

  const removeRecent = useCallback(
    (adNumber: string) => {
      updateRecents((prev) => prev.filter((r) => r.adNumber !== adNumber));
    },
    [updateRecents],
  );

  const clearRecents = useCallback(() => {
    updateRecents(() => []);
  }, [updateRecents]);

  return (
    <AppDataContext.Provider
      value={{
        ready: favReady && colReady && notesReady && recentsReady,
        favorites,
        isFavorite,
        toggleFavorite,
        removeFavorite,
        collections,
        createCollection,
        renameCollection,
        deleteCollection,
        addToCollection,
        removeFromCollection,
        isInCollection,
        setItemCompliance,
        notes,
        noteText,
        setNote,
        deleteNote,
        recents,
        pushRecent,
        removeRecent,
        clearRecents,
        favoritesMax,
        collectionsMax,
        premiumPrompt,
        promptPremium,
        clearPremiumPrompt,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData(): AppData {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData must be used within AppDataProvider");
  return ctx;
}
