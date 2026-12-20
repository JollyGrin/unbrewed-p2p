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
 *   cue that scrolls to them. The cue is a strip of its own UNDER the scroll area,
 *   never over it, so it can never cover an option or hand a click to one;
 * - when the cue's own scroll (or the player's) leaves the first options above the
 *   visible top, the same strip also offers a way back up (#1747);
 * - the strip hides on the scroll area's strip-less height, so it cannot prop itself
 *   up, and when it hides at the end of the scroll range a spacer keeps the content
 *   where it is instead of the browser clamping it down (#1747);
 * - for `latchMs` (the dock's TAP_LATCH_MS) after any scroll this code makes, a
 *   click on an option is swallowed, judged by the click's own timeStamp: the option got under the pointer by our
 *   scroll, not by the player's aim (a double click on "Defend with …" used to
 *   answer the prompt the first click opened). Nothing is swallowed when nothing
 *   was scrolled, and keyboard activation (detail 0) is never swallowed.
 *
 * The option list is found by `PROMPT_OPTIONS_ATTR`, which PromptPanel puts on its
 * card-face row and its button row only for a prompt the seat answers with them —
 * not for the opponent's prompt, a board-target prompt, or a multi-pick, which
 * therefore behave exactly as before (the mulligan has its own panel). Only the
 * scroll area's own `scrollTop` is set, never `scrollIntoView`, so the page and the
 * board never move.
 *
 * The auto-scroll belongs to the prompt's OPENING: it runs the first time a prompt
 * is seen in a scroll element, and only if its options are marked then. A mark
 * that appears later in the prompt's life (a board-target prompt whose board hint
 * goes away during a pose pick) never scrolls. The same prompt in a new scroll
 * element (the phone sheet reopened, a rotation) gets its one scroll there.
 */
import { MouseEvent as ReactMouseEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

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

/** The cue strip's height until it has been measured (a button xs + padding + border). */
export const STRIP_HEIGHT_FALLBACK = 36;
const MAX_FLIPS = 4;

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

/**
 * True while part of the option list is below the visible bottom (1px slack for rounding).
 * `stripH` is the cue strip's height while the strip is up: the scroll area is that much
 * shorter with it than without, so the strip only STAYS while options would still be
 * below the fold of the taller, strip-less area. Without this the strip props itself up:
 * it takes the height that would have shown the last option, which then needs the strip
 * (issue #1747, item 3).
 */
export const optionsBelowFold = (g: OptionsGeometry, stripH = 0): boolean => g.bottom > g.scrollTop + g.viewH + stripH + 1;

/**
 * True while the visible window is inside the option list and its first options lie above
 * the visible top (by more than ABOVE_SLACK px): the cue scroll (or the player) moved past the first options and
 * nothing else says they are there (issue #1747, item 2). Not true once the whole
 * list has scrolled out above: the player is then looking at something else.
 */
export const optionsAboveFold = (g: OptionsGeometry): boolean => g.top < g.scrollTop - ABOVE_SLACK && g.bottom > g.scrollTop + 1;

/** A list top clipped by less than this still shows its first option, so it is no reason for a cue. */
export const ABOVE_SLACK = 12;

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

/**
 * Where the "options above" cue's tap scrolls: the least scroll that shows the list's
 * top, never further than one screen less a little overlap (the mirror of
 * moreOptionsScrollTop).
 */
export const lessOptionsScrollTop = (g: OptionsGeometry, pad = OPTIONS_EDGE_PAD): number => {
  const toTop = g.top - pad;
  const onePage = g.scrollTop - Math.max(g.viewH - 48, g.viewH / 2);
  return Math.round(Math.min(Math.max(Math.max(toTop, onePage), 0), Math.max(g.maxScroll, 0)));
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
 * Whether a click on a prompt option must be swallowed: pointer clicks (detail > 0)
 * on an option, before `latchUntil` (set by a scroll this code made).
 */
export const swallowsOptionClick = (c: { now: number; latchUntil: number; detail: number; onOption: boolean }): boolean =>
  c.onOption && c.detail > 0 && c.now < c.latchUntil;

/** The latch's end as seen at `t`: a smooth scroll of ours still in flight keeps it open, up to its cap. */
export const latchEnd = (latchUntil: number, inflightSince: number | null, t: number): number =>
  inflightSince != null && t - inflightSince < INFLIGHT_MAX_MS ? Math.max(latchUntil, t + 1) : latchUntil;

/**
 * The cue's smooth scroll counts as still moving (latch open) until it reaches its
 * target, `scrollend` fires, the player's own scroll input interrupts it, or this
 * long after it started, whichever comes first. A smooth scroll runs on the
 * compositor, so on a janky main thread no scroll event may arrive while it moves.
 */
export const INFLIGHT_MAX_MS = 1000;

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/**
 * When the player acted: the event's own timeStamp (same origin as
 * performance.now), not the moment it is dispatched, which a long task can delay
 * past the latch. A timeStamp on another clock (an epoch value, as jsdom and old
 * engines give) falls back to now.
 */
export const eventTime = (timeStamp: number | undefined, at: number = now()): number =>
  typeof timeStamp === "number" && timeStamp > 0 && timeStamp <= at + 1000 ? timeStamp : at;

export type PromptOptionsInViewOptions = {
  /** How long after our own scroll a click on an option is swallowed (TAP_LATCH_MS). */
  latchMs: number;
  /** The page's reduced-motion flag: the cue then scrolls instantly. */
  reducedMotion?: boolean;
};

/**
 * Wire a scroll area to the rules above. `promptKey` names the open prompt (null
 * when none).
 *
 * Returns the scroll area's callback ref and click-capture guard, and the cue:
 * `shown` (render the strip), `onActivate` (its button's click).
 */
export const usePromptOptionsInView = (promptKey: string | null, { latchMs, reducedMotion = false }: PromptOptionsInViewOptions) => {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [below, setBelow] = useState(false);
  const [above, setAbove] = useState(false);
  // The cue stays mounted (and inert) until the latch after its own scroll ends,
  // so its strip never turns into scroll area under a second click. It remembers
  // which way the tap scrolled, so the strip keeps the button that was tapped.
  const [held, setHeld] = useState<"up" | "down" | null>(null);
  const heldRef = useRef<"up" | "down" | null>(null);
  heldRef.current = held;
  // Blank room at the end of the scroll content, so the strip going away at the end
  // of the scroll range does not clamp scrollTop and jump the content (issue #1747, item 1).
  const [bottomPad, setBottomPad] = useState(0);
  const bottomPadRef = useRef(0);
  bottomPadRef.current = bottomPad;
  /** The scroll area's scrollTop as of the last refresh: what a clamp would take away. */
  const lastTop = useRef(0);
  const restoreTop = useRef(0);
  /** The strip element (while mounted) and its last measured height. */
  const stripEl = useRef<HTMLElement | null>(null);
  const stripH = useRef(STRIP_HEIGHT_FALLBACK);
  const shownRef = useRef(false);
  const lastNeed = useRef(false);
  /** How often the strip's need flipped since the last scroll or resize. */
  const flips = useRef(0);
  /** The prompt key this scroll element has seen open (null: none open). */
  const seen = useRef<{ el: HTMLElement | null; key: string | null }>({ el: null, key: null });
  const pending = useRef<number | null>(null);
  const latchUntil = useRef(0);
  /** The cue's smooth scroll while it may still be moving (instant scrolls never are). */
  const inflight = useRef<{ top: number; startedAt: number } | null>(null);
  /** The direction of a keyboard-activated cue, until its button has gone and focus was handed on. */
  const refocus = useRef<"up" | "down" | null>(null);

  const refresh = useCallback(() => {
    if (!scroller) return;
    lastTop.current = scroller.scrollTop;
    // The spacer has done its job once the player is back far enough that removing it clamps nothing.
    if (bottomPadRef.current > 0 && scroller.scrollTop + bottomPadRef.current <= scroller.scrollHeight - scroller.clientHeight) {
      setBottomPad(0);
    }
    if (pending.current != null) return;
    const h = stripEl.current?.offsetHeight;
    if (h) stripH.current = h;
    const g = measureOptions(scroller);
    // The strip-height allowance assumes the strip really takes that height from the
    // scroll area. If the strip keeps toggling with no input in between, the layout
    // does not work that way: stop allowing for it so the cue settles instead of looping.
    const nextAbove = !!g && optionsAboveFold(g);
    // And it only applies while nothing else keeps the strip up: an up cue (or a held up
    // tap) leaves the area short, so what is below its fold really is below.
    const slack = shownRef.current && !nextAbove && heldRef.current !== "up" && flips.current < MAX_FLIPS ? stripH.current : 0;
    const nextBelow = !!g && optionsBelowFold(g, slack);
    if ((nextBelow || nextAbove) !== lastNeed.current) {
      lastNeed.current = nextBelow || nextAbove;
      flips.current++;
    }
    setBelow(nextBelow);
    setAbove(nextAbove);
  }, [scroller]);

  const hookScroll = useCallback(
    (top: number, smooth: boolean) => {
      if (!scroller) return;
      const t = now();
      latchUntil.current = t + latchMs;
      if (smooth && typeof scroller.scrollTo === "function") {
        inflight.current = { top, startedAt: t };
        scroller.scrollTo({ top, behavior: "smooth" });
      } else {
        inflight.current = null;
        scroller.scrollTop = top;
      }
    },
    [scroller, latchMs],
  );

  // Every render: the option list mounts and moves with the content above it
  // (the combat panel, the context card), none of which this hook owns. The
  // setState in here settles: it is a boolean, and an unchanged value bails out.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!scroller) return;
    if (seen.current.el !== scroller || seen.current.key !== promptKey) {
      // First sight of this prompt (or of no prompt) in this scroll element.
      seen.current = { el: scroller, key: promptKey };
      // The previous prompt's held cue goes with it. The latch itself is kept on
      // purpose: a shorter next prompt clamps scrollTop and moves content too.
      setHeld(null);
      setBottomPad(0);
      lastTop.current = scroller.scrollTop;
      flips.current = 0;
      if (pending.current != null) cancelAnimationFrame(pending.current);
      pending.current = null;
      if (promptKey && measureOptions(scroller)) {
        // One frame later, once the panels above have laid out. The cue waits for
        // it too, so it never flashes before the scroll that may make it moot.
        pending.current = requestAnimationFrame(() => {
          pending.current = null;
          const g = measureOptions(scroller);
          const target = g ? optionsScrollTop(g) : null;
          if (target != null) hookScroll(target, false);
          refresh();
        });
        setBelow(false);
        setAbove(false);
        return;
      }
    }
    if (!promptKey) {
      setBelow(false);
      setAbove(false);
      return;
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
    const onScroll = () => {
      flips.current = 0;
      const f = inflight.current;
      if (f) {
        const t = now();
        if (t - f.startedAt > INFLIGHT_MAX_MS) inflight.current = null;
        else {
          // Our own smooth scroll is still moving content: the latch runs from its end.
          latchUntil.current = t + latchMs;
          if (Math.abs(scroller.scrollTop - f.top) <= 1) inflight.current = null;
        }
      }
      refresh();
    };
    const onScrollEnd = () => {
      if (!inflight.current) return;
      inflight.current = null;
      latchUntil.current = now() + latchMs;
    };
    // The player's own scroll input stops our smooth scroll short of its target:
    // from then on every scroll is theirs and must not extend the latch.
    const onPlayerScroll = () => {
      inflight.current = null;
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("scrollend", onScrollEnd);
    for (const type of ["wheel", "touchstart", "keydown"]) scroller.addEventListener(type, onPlayerScroll, { passive: true });
    const onResize = () => {
      flips.current = 0;
      refresh();
    };
    window.addEventListener("resize", onResize);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => refresh());
    ro?.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("scrollend", onScrollEnd);
      for (const type of ["wheel", "touchstart", "keydown"]) scroller.removeEventListener(type, onPlayerScroll);
      window.removeEventListener("resize", onResize);
      ro?.disconnect();
    };
  }, [scroller, refresh, latchMs]);

  // Release the held cue once the latch has run out (it may have been extended).
  useEffect(() => {
    if (!held) return;
    let timer: ReturnType<typeof setTimeout>;
    const left = () => latchEnd(latchUntil.current, inflight.current?.startedAt ?? null, now()) - now();
    const check = () => {
      if (left() > 0) timer = setTimeout(check, left() + 1);
      else setHeld(null);
    };
    timer = setTimeout(check, Math.max(left(), 0) + 1);
    return () => clearTimeout(timer);
  }, [held]);

  const showUp = above || held === "up";
  const showDown = below || held === "down";
  const shown = showUp || showDown;
  shownRef.current = shown;

  // The strip going away makes the scroll area taller. At the end of the scroll range
  // the browser would clamp scrollTop to the smaller range and the content would jump
  // down by the strip's height, under the pointer. Keep the range by lengthening the
  // content for as long as the player stays down there; refresh() takes it away again
  // once that clamps nothing. Runs before paint, so no frame shows the jump.
  const wasShown = useRef(false);
  useIsoLayoutEffect(() => {
    const was = wasShown.current;
    wasShown.current = shown;
    if (!was || shown || !scroller) return;
    const lost = lastTop.current - scroller.scrollTop;
    if (lost > 0.5) {
      // Saved here: the passive refresh that runs before the re-render below sees the clamped value.
      restoreTop.current = lastTop.current;
      setBottomPad(bottomPadRef.current + Math.ceil(lost));
    }
  }, [shown, scroller]);
  useIsoLayoutEffect(() => {
    if (bottomPad > 0 && scroller) scroller.scrollTop = restoreTop.current;
  }, [bottomPad, scroller]);

  // A cue activated from the keyboard whose button goes away hands focus to the scroll
  // area (not the page body), where arrow keys keep scrolling the options. The strip
  // may stay up for the other direction's button.
  useEffect(() => {
    const dir = refocus.current;
    if (!dir || !scroller) return;
    if (dir === "down" ? showDown : showUp) return;
    refocus.current = null;
    const active = typeof document !== "undefined" ? document.activeElement : null;
    if (!active || active === document.body) scroller.focus({ preventScroll: true });
  }, [showDown, showUp, scroller]);

  const activate = useCallback(
    (dir: "up" | "down") => (e: ReactMouseEvent) => {
      const t = eventTime(e.timeStamp);
      // inert while held
      if (!scroller || t < latchEnd(latchUntil.current, inflight.current?.startedAt ?? null, t)) return;
      const g = measureOptions(scroller);
      if (!g) return;
      refocus.current = e.detail === 0 ? dir : null;
      hookScroll(dir === "down" ? moreOptionsScrollTop(g) : lessOptionsScrollTop(g), !reducedMotion);
      setHeld(dir);
    },
    [scroller, hookScroll, reducedMotion],
  );
  const onActivate = useCallback((e: ReactMouseEvent) => activate("down")(e), [activate]);
  const onActivateUp = useCallback((e: ReactMouseEvent) => activate("up")(e), [activate]);
  /** Ref for the strip element, so its real height drives the hide threshold. */
  const stripRef = useCallback((el: HTMLElement | null) => {
    stripEl.current = el;
    if (el?.offsetHeight) stripH.current = el.offsetHeight;
  }, []);

  const onClickCapture = useCallback((e: ReactMouseEvent) => {
    const target = e.target as Element | null;
    const onOption = !!target?.closest?.(`[${PROMPT_OPTIONS_ATTR}]`);
    const t = eventTime(e.timeStamp);
    const until = latchEnd(latchUntil.current, inflight.current?.startedAt ?? null, t);
    if (swallowsOptionClick({ now: t, latchUntil: until, detail: e.detail, onOption })) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, []);

  return {
    scrollRef: setScroller,
    onClickCapture,
    /** Blank px to render at the end of the scroll content (see the layout effect above). */
    bottomPad,
    cue: { shown, showDown, showUp, onActivate, onActivateUp, stripRef },
  };
};
