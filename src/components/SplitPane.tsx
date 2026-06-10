import { useEffect, useRef, useState, type ReactNode } from "react";

/// Two-column layout — left = list, right = detail.
///
/// Mac-app conventions: the left pane is **collapsible** (toggle button
/// floating over the panes, like Finder/Mail's sidebar) and the divider
/// is **draggable** within hard min/max bounds. Width + collapsed flag
/// persist in localStorage so the layout survives reload.
///
/// One width is shared across all tabs that use SplitPane
/// (Search / FAR / TCDS / Favorites / Collections-detail) — that
/// mirrors how Mail/Finder treat the sidebar as one global setting
/// rather than per-folder.

const SPLIT_MIN = 280;
// Past ~520px the detail pane gets uncomfortably narrow on typical
// macbook widths. Pick the point where Boeing titles still wrap clean.
const SPLIT_MAX = 520;
const SPLIT_DEFAULT = 380;
const LS_WIDTH = "aero.split.leftWidth";
const LS_COLLAPSED = "aero.split.collapsed";

function readStoredWidth(): number {
  const raw = Number.parseInt(localStorage.getItem(LS_WIDTH) ?? "", 10);
  if (Number.isNaN(raw)) return SPLIT_DEFAULT;
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, raw));
}

export function SplitPane({ left, right }: { left: ReactNode; right: ReactNode }) {
  const [leftWidth, setLeftWidth] = useState<number>(readStoredWidth);
  const [collapsed, setCollapsed] = useState<boolean>(
    () => localStorage.getItem(LS_COLLAPSED) === "1",
  );
  const draggingRef = useRef(false);

  useEffect(() => {
    localStorage.setItem(LS_COLLAPSED, collapsed ? "1" : "0");
  }, [collapsed]);

  // ⌘B (dispatched by AppShell) flips the flag in localStorage; we
  // sync local state to whatever the flag is at dispatch time. This
  // lets the shortcut live in AppShell without lifting collapsed up.
  useEffect(() => {
    function onToggle() {
      setCollapsed(localStorage.getItem(LS_COLLAPSED) === "1");
    }
    window.addEventListener("aero:split-toggle", onToggle);
    return () => window.removeEventListener("aero:split-toggle", onToggle);
  }, []);

  function onDragStart(e: React.MouseEvent) {
    if (collapsed) return;
    e.preventDefault();
    draggingRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    function onMove(ev: MouseEvent) {
      if (!draggingRef.current) return;
      // ev.clientX is the cursor's viewport-X. The grid sits to the
      // right of the 84px rail, so subtract that to get the desired
      // left-column width. Clamp into [MIN, MAX].
      const rail = 84;
      const next = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, ev.clientX - rail));
      setLeftWidth(next);
    }
    function onUp() {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      setLeftWidth((w) => {
        localStorage.setItem(LS_WIDTH, String(w));
        return w;
      });
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  // Three grid tracks: left | divider | right. The divider IS a grid
  // item, so the template needs an explicit track for it — otherwise
  // CSS Grid wraps the right pane onto a second row.
  const gridStyle: React.CSSProperties = collapsed
    ? { gridTemplateColumns: "0 0 1fr" }
    : { gridTemplateColumns: `${leftWidth}px 6px 1fr` };

  return (
    <div className="split" style={gridStyle}>
      <div className={`split__left${collapsed ? " split__left--collapsed" : ""}`}>
        {left}
      </div>
      <div
        className={`split__divider${collapsed ? " split__divider--hidden" : ""}`}
        onMouseDown={onDragStart}
        title="Drag to resize"
        role="separator"
        aria-orientation="vertical"
        aria-hidden={collapsed}
      />
      <div className="split__right">{right}</div>
    </div>
  );
}
