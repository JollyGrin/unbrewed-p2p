/**
 * Prompt options are never hidden below the fold (issue #1744).
 *
 * A prompt's option buttons render in the decision dock's scroll area (desktop
 * ACTIONS panel, phone sheet, landscape rail) under the combat panel and the
 * prompt's context card, so the last options could sit below the fold with no
 * sign they were there (Harry Dresden's four-option SOULFIRE prompt hid its
 * Bob's Advice option at 1440x900). Nothing about the layout changes; instead:
 *
 * - once, when a prompt for this seat opens, the scroll area scrolls itself just
 *   far enough that the whole option list is in view (keeping as much of the
 *   context card above it as fits). When the list is taller than the scroll area
 *   it starts at the options instead, and the cue says more is below;
 * - while any option is below the visible bottom, the dock shows a "more options"
 *   cue that scrolls to them.
 *
 * The option list is found by `PROMPT_OPTIONS_ATTR`, which PromptPanel puts on its
 * card-face row and its button row only for a prompt the seat answers with them —
 * not for the opponent's prompt, a board-target prompt, or a multi-pick, which
 * therefore behave exactly as before (the mulligan has its own panel). Only the scroll area's own `scrollTop` is
 * set, never `scrollIntoView`, so the page and the board never move.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export const PROMPT_OPTIONS_ATTR = "data-prompt-options";

/** Spread on each option container (card faces, buttons) when `on`; `{}` otherwise. */
export const promptOptionsMark = (on: boolean): Record<string, string> => (on ? { [PROMPT_OPTIONS_ATTR]: "" } : {});

/** Geometry in the scroll area's content coordinates (px). */
export type OptionsGeometry = {
  scrollTop: number;
  /** visible height of the scroll area (clientHeight) */
  viewH: number;
  /** scrollHeight - clientHeight */
  maxScroll: number;
  /** option list top / bottom, measured from the top of the scrolled content */
  top: number;
  bottom: number;
};

/** Breathing room kept between the option list and the scroll area's edge. */
export const OPTIONS_EDGE_PAD = 8;

/**
 * The scrollTop that brings the option list into view, or null when it is already
 * fully visible (or the scroll would not move). A list that fits is scrolled the
 * least distance that shows all of it; one that does not fit starts at its top.
 */
export const optionsScrollTop = (g: OptionsGeometry, pad = OPTIONS_EDGE_PAD): number | null => {
  const viewBottom = g.scrollTop + g.viewH;
  if (g.top >= g.scrollTop && g.bottom <= viewBottom) return null;
  const fits = g.bottom - g.top + 2 * pad <= g.viewH;
  const raw = !fits || g.top < g.scrollTop ? g.top - pad : g.bottom + pad - g.viewH;
  const target = Math.round(Math.min(Math.max(raw, 0), Math.max(g.maxScroll, 0)));
  return Math.abs(target - g.scrollTop) < 1 ? null : target;
};

/** True while part of the option list is below the visible bottom (1px slack for rounding). */
export const optionsBelowFold = (g: OptionsGeometry): boolean => g.bottom > g.scrollTop + g.viewH + 1;

/**
 * Where the cue's tap scrolls: the least scroll that shows the list's bottom, but
 * never further than one screen less a little overlap, so a list taller than the
 * scroll area is paged through rather than jumped past.
 */
export const moreOptionsScrollTop = (g: OptionsGeometry, pad = OPTIONS_EDGE_PAD): number => {
  const toBottom = g.bottom + pad - g.viewH;
  const onePage = g.scrollTop + Math.max(g.viewH - 48, g.viewH / 2);
  return Math.round(Math.min(Math.max(Math.min(toBottom, onePage), 0), Math.max(g.maxScroll, 0)));
};

export const measureOptions = (scroller: HTMLElement): OptionsGeometry | null => {
  // The card faces and the buttons are two marked containers; measure their union.
  const opts = Array.from(scroller.querySelectorAll<HTMLElement>(`[${PROMPT_OPTIONS_ATTR}]`));
  if (opts.length === 0) return null;
  const rects = opts.map((o) => o.getBoundingClientRect());
  const s = scroller.getBoundingClientRect();
  const origin = s.top + scroller.clientTop - scroller.scrollTop;
  return {
    scrollTop: scroller.scrollTop,
    viewH: scroller.clientHeight,
    maxScroll: scroller.scrollHeight - scroller.clientHeight,
    top: Math.min(...rects.map((r) => r.top)) - origin,
    bottom: Math.max(...rects.map((r) => r.bottom)) - origin,
  };
};

/**
 * Wire a scroll area to the rule above. `promptKey` names the open prompt (null
 * when none): the auto-scroll runs once per key, the first time that prompt's
 * option list is on screen, so a re-render, a new view of the same prompt or the
 * player's own scrolling never triggers it again.
 *
 * Returns the scroll area's callback ref, whether the cue should show, and the
 * cue's action.
 */
export const usePromptOptionsInView = (promptKey: string | null) => {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const scrolledFor = useRef<string | null>(null);
  const pending = useRef<number | null>(null);

  const refresh = useCallback(() => {
    if (!scroller) return;
    const g = measureOptions(scroller);
    setMoreBelow(!!g && optionsBelowFold(g));
  }, [scroller]);

  // Every render: the option list mounts and moves with the content above it
  // (the combat panel, the context card), none of which this hook owns. The
  // setState in here settles: it is a boolean, and an unchanged value bails out.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!scroller) return;
    if (!promptKey) {
      scrolledFor.current = null;
      setMoreBelow(false);
      return;
    }
    if (scrolledFor.current !== promptKey && pending.current == null && measureOptions(scroller)) {
      // One frame later, once the panels above have laid out. Not cancelled by the
      // next render (a view update can land inside that frame): it is marked done
      // only when it has run.
      const key = promptKey;
      pending.current = requestAnimationFrame(() => {
        pending.current = null;
        scrolledFor.current = key;
        const g = measureOptions(scroller);
        const target = g ? optionsScrollTop(g) : null;
        if (target != null) scroller.scrollTop = target;
        refresh();
      });
    }
    refresh();
  });

  // Drop a pending scroll with its scroll area (layout switch or unmount).
  useEffect(
    () => () => {
      if (pending.current != null) cancelAnimationFrame(pending.current);
      pending.current = null;
    },
    [scroller],
  );

  useEffect(() => {
    if (!scroller) return;
    scroller.addEventListener("scroll", refresh, { passive: true });
    window.addEventListener("resize", refresh);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => refresh());
    ro?.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", refresh);
      window.removeEventListener("resize", refresh);
      ro?.disconnect();
    };
  }, [scroller, refresh]);

  const showMore = useCallback(() => {
    if (!scroller) return;
    const g = measureOptions(scroller);
    if (!g) return;
    const top = moreOptionsScrollTop(g);
    if (typeof scroller.scrollTo === "function") scroller.scrollTo({ top, behavior: "smooth" });
    else scroller.scrollTop = top;
  }, [scroller]);

  return { scrollRef: setScroller, moreBelow, showMore };
};
