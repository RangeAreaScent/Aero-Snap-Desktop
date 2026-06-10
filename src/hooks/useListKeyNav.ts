import { useEffect } from "react";

/** Phase A (SNAP_DESKTOP_IMPROVEMENT_PLAN.md §11.1) — list keyboard navigation.
 *
 * Aero Snap variant — the identifying field is `adNumber` instead of the
 * Tariff `code`, but the contract is otherwise identical: parent owns
 * `selected`, the list passes raw items, the hook fires `onSelect` on
 * ↑↓.
 *
 * Behaviour (matches Tariff UK reference):
 *  - When a text input/textarea is focused, ↓ jumps to the first row and
 *    blurs the input so subsequent arrows keep navigating the list.
 *  - On the list, ↑↓ moves selection. No wrap-around (top/bottom stop).
 *  - When `selectedId` changes, the matching row is scrolled into view
 *    via `[data-ad-number="..."]` selector. FAR / TCDS rows reuse the
 *    same attribute (Tariff's `data-code` → Aero's `data-ad-number`)
 *    because the convention is "one focusable id per row, full stop".
 *  - Modifier-key shortcuts (⌘/Ctrl/Alt + arrow) are never consumed.
 *  - When the ⌘K palette is open ([cmdk-root] exists in DOM), we yield
 *    keyboard handling to cmdk entirely.
 */
export function useListKeyNav<T extends { adNumber: string }>(
  items: T[],
  selectedId: string | null,
  onSelect: (id: string) => void,
) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (items.length === 0) return;

      // Phase C: cmdk owns the keyboard when its palette is open.
      if (document.querySelector("[cmdk-root]")) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const inEditable = tag === "input" || tag === "textarea";

      if (e.key === "ArrowDown") {
        if (inEditable) {
          e.preventDefault();
          target?.blur();
          onSelect(items[0].adNumber);
          return;
        }
        e.preventDefault();
        const idx = items.findIndex((i) => i.adNumber === selectedId);
        const next = idx < 0 ? 0 : Math.min(idx + 1, items.length - 1);
        onSelect(items[next].adNumber);
      } else if (e.key === "ArrowUp") {
        if (inEditable) return;
        e.preventDefault();
        const idx = items.findIndex((i) => i.adNumber === selectedId);
        const next = idx <= 0 ? 0 : idx - 1;
        onSelect(items[next].adNumber);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, selectedId, onSelect]);

  // Scroll selected row into view when it changes.
  useEffect(() => {
    if (!selectedId) return;
    const el = document.querySelector(`[data-ad-number="${CSS.escape(selectedId)}"]`);
    if (el) {
      (el as HTMLElement).scrollIntoView({ block: "nearest" });
    }
  }, [selectedId]);
}
