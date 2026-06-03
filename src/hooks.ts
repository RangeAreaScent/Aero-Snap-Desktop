import { useEffect, useRef, type RefObject } from "react";

/**
 * When `key` changes, scroll the nearest ancestor with class
 * `scrollClass` back to the top. Used by every detail pane so a long
 * previous body doesn't leave a new detail view mid-scrolled.
 *
 * Returns a ref the caller attaches to the root element of the
 * detail. The walk is bounded — if no ancestor matches we give up
 * silently, keeping this safe to drop in anywhere.
 */
export function useScrollResetOnChange<E extends HTMLElement>(
  key: unknown,
  scrollClass = "split__right",
): RefObject<E | null> {
  const ref = useRef<E | null>(null);
  useEffect(() => {
    let el: HTMLElement | null = ref.current;
    while (el && !el.classList.contains(scrollClass)) el = el.parentElement;
    if (el) el.scrollTop = 0;
  }, [key, scrollClass]);
  return ref;
}
