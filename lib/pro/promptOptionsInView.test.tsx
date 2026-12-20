import { act, fireEvent, render } from "@testing-library/react";
import {
  OptionsGeometry,
  PROMPT_OPTIONS_ATTR,
  lessOptionsScrollTop,
  moreOptionsScrollTop,
  optionsAboveFold,
  optionsBelowFold,
  optionsScrollTop,
  INFLIGHT_MAX_MS,
  eventTime,
  latchEnd,
  promptOptionsMark,
  swallowsOptionClick,
  usePromptOptionsInView,
} from "./promptOptionsInView";

// The SOULFIRE shape at 1440x900 (issue #1744): the dock's scroll area is 764px
// tall and the option list runs 862..1069 in its content, 74px past the fold.
const soulfire: OptionsGeometry = { scrollTop: 0, viewH: 764, maxScroll: 400, top: 862, bottom: 1069 };

describe("optionsScrollTop", () => {
  it("leaves a fully visible option list alone", () => {
    expect(optionsScrollTop({ scrollTop: 0, viewH: 764, maxScroll: 0, top: 300, bottom: 500 })).toBeNull();
    expect(optionsScrollTop({ scrollTop: 100, viewH: 400, maxScroll: 300, top: 100, bottom: 500 })).toBeNull();
  });

  it("scrolls the least distance that shows the whole list, plus the edge pad", () => {
    // bottom 1069 + 8 pad - 764 visible = 313: the options' top (862) stays in view.
    expect(optionsScrollTop(soulfire)).toBe(313);
  });

  it("starts at the options when they are taller than the scroll area", () => {
    expect(optionsScrollTop({ scrollTop: 0, viewH: 200, maxScroll: 900, top: 500, bottom: 900 })).toBe(492);
  });

  it("scrolls up to a list above the visible top", () => {
    expect(optionsScrollTop({ scrollTop: 600, viewH: 300, maxScroll: 900, top: 400, bottom: 500 })).toBe(392);
  });

  it("clamps to the scroll range and skips a no-op", () => {
    expect(optionsScrollTop({ scrollTop: 0, viewH: 300, maxScroll: 50, top: 200, bottom: 400 })).toBe(50);
    expect(optionsScrollTop({ scrollTop: 50, viewH: 300, maxScroll: 50, top: 200, bottom: 400 })).toBeNull();
  });
});

describe("optionsBelowFold", () => {
  it("is true while any option is under the visible bottom", () => {
    expect(optionsBelowFold(soulfire)).toBe(true);
    expect(optionsBelowFold({ ...soulfire, scrollTop: 313 })).toBe(false);
  });

  it("allows a pixel of rounding", () => {
    expect(optionsBelowFold({ scrollTop: 0, viewH: 500, maxScroll: 0, top: 0, bottom: 501 })).toBe(false);
  });
});

describe("optionsBelowFold with the strip up (#1747)", () => {
  it("lets the strip go once the list fits the area without it", () => {
    const g: OptionsGeometry = { scrollTop: 800, viewH: 234, maxScroll: 400, top: 862, bottom: 1069 };
    expect(optionsBelowFold(g)).toBe(true); // below the shortened area
    expect(optionsBelowFold(g, 35)).toBe(false); // but inside the area the strip's height would give back
    expect(optionsBelowFold({ ...g, scrollTop: 790 }, 35)).toBe(true);
  });
});

describe("optionsAboveFold", () => {
  const g: OptionsGeometry = { scrollTop: 927, viewH: 150, maxScroll: 1000, top: 862, bottom: 1069 };
  it("is true while the window is inside the list and its top is clipped", () => {
    expect(optionsAboveFold(g)).toBe(true);
  });
  it("is false with the first option in view, or once the whole list is above the window", () => {
    expect(optionsAboveFold({ ...g, scrollTop: 854 })).toBe(false);
    expect(optionsAboveFold({ ...g, scrollTop: 1100 })).toBe(false);
  });
  it("ignores a sliver: a first option clipped by a few px is still in view", () => {
    expect(optionsAboveFold({ ...g, scrollTop: 863 })).toBe(false);
    expect(optionsAboveFold({ ...g, scrollTop: 874 })).toBe(false);
    expect(optionsAboveFold({ ...g, scrollTop: 875 })).toBe(true);
  });
});

describe("lessOptionsScrollTop", () => {
  it("scrolls to the list's top when that is within a page", () => {
    expect(lessOptionsScrollTop({ scrollTop: 927, viewH: 150, maxScroll: 1000, top: 862, bottom: 1069 })).toBe(854);
  });
  it("pages back through a list taller than the scroll area", () => {
    expect(lessOptionsScrollTop({ scrollTop: 1000, viewH: 150, maxScroll: 1100, top: 400, bottom: 1100 })).toBe(898);
  });
  it("never goes below the top of the content", () => {
    expect(lessOptionsScrollTop({ scrollTop: 20, viewH: 150, maxScroll: 1000, top: 4, bottom: 300 })).toBe(0);
  });
});

describe("moreOptionsScrollTop", () => {
  it("scrolls to the list's bottom when that is within a page", () => {
    expect(moreOptionsScrollTop(soulfire)).toBe(313);
  });

  it("pages through a list taller than the scroll area", () => {
    // one page = 300 - 48 overlap
    expect(moreOptionsScrollTop({ scrollTop: 100, viewH: 300, maxScroll: 2000, top: 0, bottom: 2000 })).toBe(352);
  });
});

describe("promptOptionsMark", () => {
  it("marks only when on", () => {
    expect(promptOptionsMark(true)).toEqual({ [PROMPT_OPTIONS_ATTR]: "" });
    expect(promptOptionsMark(false)).toEqual({});
  });
});

describe("swallowsOptionClick", () => {
  const at = { now: 1000, latchUntil: 1500, detail: 1, onOption: true };
  it("swallows a pointer click on an option inside the latch", () => {
    expect(swallowsOptionClick(at)).toBe(true);
  });
  it("lets it through once the latch has run out, off an option, or from the keyboard", () => {
    expect(swallowsOptionClick({ ...at, now: 1500 })).toBe(false);
    expect(swallowsOptionClick({ ...at, onOption: false })).toBe(false);
    expect(swallowsOptionClick({ ...at, detail: 0 })).toBe(false);
  });
  it("never swallows when this code has not scrolled (latch 0)", () => {
    expect(swallowsOptionClick({ ...at, latchUntil: 0 })).toBe(false);
  });
});

// --- the hook, against a scroll area with faked geometry (jsdom has no layout) ---

type Layout = { viewH: number; contentH: number; optsTop: number; optsBottom: number };
const LATCH = 700;

/** Geometry for every element: the scroll area by test id, option rows by the mark. */
let layout: Layout;
const soulfireLayout: Layout = { viewH: 764, contentH: 1164, optsTop: 862, optsBottom: 1069 };
const small: Layout = { viewH: 150, contentH: 1164, optsTop: 862, optsBottom: 1069 };
/** The list is a little shorter than the view, and the scroll range ends right at its top: the cue scroll leaves no option above. */
const tight: Layout = { viewH: 212, contentH: 1074, optsTop: 862, optsBottom: 1069 };

function fakeGeometry() {
  const isScroller = (el: Element) => el.getAttribute("data-testid") === "scroller";
  jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return isScroller(this) ? layout.viewH : 0;
  });
  jest.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
    return isScroller(this) ? layout.contentH : 0;
  });
  jest.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (isScroller(this)) return { top: 0, bottom: layout.viewH } as DOMRect;
    if (this.hasAttribute(PROMPT_OPTIONS_ATTR)) {
      // Option rows sit at fixed content offsets; on screen they move up as the area scrolls.
      const sc = this.closest('[data-testid="scroller"]') as HTMLElement;
      return { top: layout.optsTop - sc.scrollTop, bottom: layout.optsBottom - sc.scrollTop } as DOMRect;
    }
    return { top: 0, bottom: 0 } as DOMRect;
  });
}

type DockProps = { promptKey: string | null; marked: boolean; shell?: string; reducedMotion?: boolean; tick?: number };
const answered: string[] = [];

function Dock({ promptKey, marked, shell = "a", reducedMotion = false, tick }: DockProps) {
  const { scrollRef, onClickCapture, cue, bottomPad } = usePromptOptionsInView(promptKey, { latchMs: LATCH, reducedMotion });
  return (
    <div>
      {/* `shell` remounts the scroll element, as a phone sheet reopening does */}
      <div key={shell} ref={scrollRef} data-testid="scroller" data-tick={tick} tabIndex={-1} onClickCapture={onClickCapture}>
        <div {...(marked ? { [PROMPT_OPTIONS_ATTR]: "" } : {})}>
          <button data-testid="option" onClick={() => answered.push(String(promptKey))}>
            option
          </button>
        </div>
        <button data-testid="other" onClick={() => answered.push("other")}>
          undo
        </button>
        {bottomPad > 0 && <div data-testid="pad" style={{ height: bottomPad }} />}
      </div>
      {cue.shown && (
        <div data-testid="strip" ref={cue.stripRef}>
          {cue.showUp && (
            <button data-testid="above" onClick={cue.onActivateUp}>
              Options above
            </button>
          )}
          {cue.showDown && (
            <button data-testid="more" onClick={cue.onActivate}>
              More options
            </button>
          )}
        </div>
      )}
    </div>
  );
}

describe("eventTime", () => {
  it("uses the event's own timeStamp on the performance clock", () => {
    expect(eventTime(406, 1148)).toBe(406);
  });
  it("falls back to now for a missing or epoch timeStamp", () => {
    expect(eventTime(undefined, 1148)).toBe(1148);
    expect(eventTime(0, 1148)).toBe(1148);
    expect(eventTime(1_765_000_000_000, 1148)).toBe(1148);
  });
});

describe("latchEnd", () => {
  it("is the latch while no smooth scroll of ours is in flight", () => {
    expect(latchEnd(700, null, 900)).toBe(700);
  });
  it("stays open while our smooth scroll may still be moving, up to its cap", () => {
    expect(latchEnd(700, 0, 900)).toBeGreaterThan(900);
    expect(latchEnd(700, 0, INFLIGHT_MAX_MS)).toBe(700);
  });
});

describe("usePromptOptionsInView", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    layout = soulfireLayout;
    fakeGeometry();
    answered.length = 0;
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  /** One animation frame (the scroll waits for the panels above to lay out). */
  const frame = () => act(() => void jest.advanceTimersByTime(20));
  const later = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
  const scroller = (q: ReturnType<typeof render>) => q.getByTestId("scroller");
  /** Open prompt `key` in a mounted dock: the prompt and its marked options arrive in one render. */
  const open = (key = "p1", extra: Partial<DockProps> = {}) => {
    const q = render(<Dock promptKey={null} marked={false} {...extra} />);
    q.rerender(<Dock promptKey={key} marked {...extra} />);
    return q;
  };
  const pointerClick = (el: HTMLElement) => fireEvent.click(el, { detail: 1 });

  it("scrolls a new prompt's options into view once, a frame after it opens", () => {
    const q = open();
    expect(scroller(q).scrollTop).toBe(0);
    frame();
    expect(scroller(q).scrollTop).toBe(313);
  });

  it("schedules exactly one frame however often the dock re-renders inside it", () => {
    const raf = jest.spyOn(window, "requestAnimationFrame");
    const q = open();
    q.rerender(<Dock promptKey="p1" marked tick={1} />);
    q.rerender(<Dock promptKey="p1" marked tick={2} />);
    expect(raf).toHaveBeenCalledTimes(1);
    frame();
    expect(scroller(q).scrollTop).toBe(313);
  });

  it("never fights the player's own scrolling while the same prompt is open", () => {
    const q = open();
    frame();
    scroller(q).scrollTop = 0; // the player scrolls back up to read the combat
    q.rerender(<Dock promptKey="p1" marked tick={2} />);
    q.rerender(<Dock promptKey="p1" marked tick={3} />);
    frame();
    expect(scroller(q).scrollTop).toBe(0);
  });

  it("scrolls again for the next prompt", () => {
    const q = open();
    frame();
    scroller(q).scrollTop = 0;
    q.rerender(<Dock promptKey="p2" marked />);
    frame();
    expect(scroller(q).scrollTop).toBe(313);
  });

  it("scrolls again when a prompt closes and the same one reopens", () => {
    const q = open();
    frame();
    scroller(q).scrollTop = 0;
    q.rerender(<Dock promptKey={null} marked={false} />);
    q.rerender(<Dock promptKey="p1" marked />);
    frame();
    expect(scroller(q).scrollTop).toBe(313);
  });

  it("scrolls the same prompt once more in a new scroll element (sheet reopened, rotation)", () => {
    const q = open();
    frame();
    q.rerender(<Dock promptKey="p1" marked shell="b" />);
    expect(scroller(q).scrollTop).toBe(0);
    frame();
    expect(scroller(q).scrollTop).toBe(313);
  });

  it("never scrolls for a mark that appears later in the prompt's life", () => {
    const q = render(<Dock promptKey={null} marked={false} />);
    q.rerender(<Dock promptKey="p1" marked={false} />); // a board-target prompt opens
    frame();
    scroller(q).scrollTop = 40; // the player scrolls
    q.rerender(<Dock promptKey="p1" marked />); // its board hint goes away (pose pick)
    frame();
    expect(scroller(q).scrollTop).toBe(40);
  });

  it("does nothing for a prompt without marked options (opponent's, board-target, multi-pick)", () => {
    const raf = jest.spyOn(window, "requestAnimationFrame");
    const q = render(<Dock promptKey={null} marked={false} />);
    q.rerender(<Dock promptKey="p1" marked={false} />);
    frame();
    expect(raf).not.toHaveBeenCalled();
    expect(scroller(q).scrollTop).toBe(0);
    expect(q.queryByTestId("more")).toBeNull();
  });

  it("drops the pending scroll when the dock unmounts", () => {
    const cancel = jest.spyOn(window, "cancelAnimationFrame");
    const q = open();
    q.unmount();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("drops the pending scroll when the scroll element changes, and scrolls the new one", () => {
    const cancel = jest.spyOn(window, "cancelAnimationFrame");
    const q = open();
    const first = scroller(q);
    q.rerender(<Dock promptKey="p1" marked shell="b" />);
    expect(cancel).toHaveBeenCalled();
    frame();
    expect(first.scrollTop).toBe(0);
    expect(scroller(q).scrollTop).toBe(313);
  });

  it("cancels the frame of a prompt replaced inside it", () => {
    const cancel = jest.spyOn(window, "cancelAnimationFrame");
    const q = open();
    q.rerender(<Dock promptKey="p2" marked />);
    expect(cancel).toHaveBeenCalledTimes(1);
    frame();
    expect(scroller(q).scrollTop).toBe(313);
  });

  it("hides the previous prompt's cue until the next prompt's opening scroll has run", () => {
    layout = small;
    const q = open();
    frame();
    expect(q.getByTestId("more")).toBeTruthy();
    layout = soulfireLayout;
    q.rerender(<Dock promptKey="p2" marked />);
    expect(q.queryByTestId("more")).toBeNull();
  });

  it("does not show the cue before the opening scroll has run (no flash)", () => {
    const q = open();
    expect(q.queryByTestId("more")).toBeNull();
    frame();
    expect(q.queryByTestId("more")).toBeNull(); // the scroll made it moot
  });

  it("follows the scroll area's size: window resize and ResizeObserver", () => {
    const watched: { cb: () => void; els: Element[] }[] = [];
    const observed = () => watched.filter((w) => w.els.length > 0).forEach((w) => w.cb());
    const RO = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      w: { cb: () => void; els: Element[] };
      constructor(cb: () => void) {
        this.w = { cb, els: [] };
        watched.push(this.w);
      }
      observe(el: Element) {
        this.w.els.push(el);
      }
      disconnect() {
        this.w.els = [];
      }
    };
    try {
      const q = open();
      frame();
      expect(q.queryByTestId("more")).toBeNull();
      layout = { ...soulfireLayout, viewH: 600 }; // the window got shorter
      act(() => void window.dispatchEvent(new Event("resize")));
      expect(q.queryByTestId("more")).not.toBeNull();
      layout = soulfireLayout;
      act(() => observed());
      expect(q.queryByTestId("more")).toBeNull();
    } finally {
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = RO;
    }
  });

  describe("click guard", () => {
    it("swallows a click on an option inside the latch after the opening scroll", () => {
      const q = open();
      frame();
      later(LATCH - 100);
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual([]);
    });

    it("answers a click once the latch has run out", () => {
      const q = open();
      frame();
      later(LATCH + 1);
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual(["p1"]);
    });

    it("answers at once when nothing was scrolled", () => {
      layout = { ...soulfireLayout, optsTop: 300, optsBottom: 500 }; // already in view
      const q = open();
      frame();
      expect(scroller(q).scrollTop).toBe(0);
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual(["p1"]);
    });

    it("never swallows keyboard activation or a click off the options", () => {
      const q = open();
      frame();
      fireEvent.click(q.getByTestId("option"), { detail: 0 });
      pointerClick(q.getByTestId("other"));
      expect(answered).toEqual(["p1", "other"]);
    });
  });

  /** A pointer click whose own timeStamp is `ts` (the moment the player clicked). */
  const clickAt = (el: HTMLElement, ts: number) => {
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
    Object.defineProperty(ev, "timeStamp", { value: ts });
    act(() => void el.dispatchEvent(ev));
  };

  describe("click guard by the click's own time", () => {
    it("swallows a click made inside the latch but dispatched after it (a long task in between)", () => {
      const q = open();
      frame();
      const scrolledAt = performance.now();
      later(LATCH + 500); // the main thread was busy; the click is only dispatched now
      clickAt(q.getByTestId("option"), scrolledAt + 260);
      expect(answered).toEqual([]);
    });

    it("answers a click made after the latch", () => {
      const q = open();
      frame();
      const scrolledAt = performance.now();
      later(LATCH + 500);
      clickAt(q.getByTestId("option"), scrolledAt + LATCH + 100);
      expect(answered).toEqual(["p1"]);
    });
  });

  describe("the cue's smooth scroll", () => {
    let scrollTo: jest.Mock;
    beforeEach(() => {
      layout = small;
      scrollTo = jest.fn();
      (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = scrollTo;
    });
    afterEach(() => {
      delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
    });
    /** Open, let the opening latch run out, then use the cue: a smooth scroll starts. */
    const startCueScroll = () => {
      const q = open();
      frame();
      later(LATCH + 1);
      act(() => void fireEvent.click(q.getByTestId("more"), { detail: 1 }));
      expect(scrollTo).toHaveBeenCalledWith({ top: 927, behavior: "smooth" });
      return q;
    };

    it("keeps the latch open while it may still be moving, even with no scroll events (compositor, janky main thread)", () => {
      const q = startCueScroll();
      later(LATCH + 200);
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual([]);
      later(INFLIGHT_MAX_MS - LATCH);
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual(["p1"]);
    });

    it("stops counting as ours once the player's own scroll input interrupts it", () => {
      const q = startCueScroll();
      act(() => void scroller(q).dispatchEvent(new Event("wheel")));
      later(LATCH + 100);
      // the player's own scroll, after the cue's latch: it must not extend the latch
      scroller(q).scrollTop = 880;
      act(() => void scroller(q).dispatchEvent(new Event("scroll")));
      later(240);
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual(["p1"]);
    });

    it("ends at scrollend: a later scroll is the player's and does not extend the latch", () => {
      const q = startCueScroll();
      later(300);
      act(() => void scroller(q).dispatchEvent(new Event("scrollend")));
      later(500); // the player drags the scrollbar (no wheel / touch / key input)
      scroller(q).scrollTop = 880;
      act(() => void scroller(q).dispatchEvent(new Event("scroll")));
      later(300); // past scrollend's latch (300 + 700), within what that scroll would have extended
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual(["p1"]);
    });

    it("stops counting as ours after its cap, even if scroll events keep coming", () => {
      const q = startCueScroll();
      later(INFLIGHT_MAX_MS + 200);
      scroller(q).scrollTop = 880; // a scroll after the cap is not ours
      act(() => void scroller(q).dispatchEvent(new Event("scroll")));
      later(100);
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual(["p1"]);
    });

    it("runs the latch from scrollend", () => {
      const q = startCueScroll();
      later(300);
      act(() => void scroller(q).dispatchEvent(new Event("scrollend")));
      later(LATCH - 100);
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual([]);
      later(200);
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual(["p1"]);
    });
  });

  it("shows no cue from a re-render, scroll or resize while the opening frame is pending", () => {
    layout = small;
    const q = open();
    q.rerender(<Dock promptKey="p1" marked tick={1} />);
    act(() => void scroller(q).dispatchEvent(new Event("scroll")));
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(q.queryByTestId("more")).toBeNull();
  });

  it("drops the previous prompt's held cue when a prompt whose options fit opens", () => {
    layout = small;
    const q = open();
    frame();
    later(LATCH + 1);
    act(() => void fireEvent.click(q.getByTestId("more"), { detail: 1 }));
    act(() => void scroller(q).dispatchEvent(new Event("scroll")));
    expect(q.getByTestId("more")).toBeTruthy(); // held through its latch
    layout = { ...soulfireLayout, optsTop: 300, optsBottom: 500 };
    scroller(q).scrollTop = 0;
    q.rerender(<Dock promptKey="p2" marked />);
    frame();
    expect(q.queryByTestId("more")).toBeNull();
  });

  describe("the cue", () => {
    it("shows while options are below the fold after the opening scroll, and scrolls to them", () => {
      layout = small; // too short: the scroll starts at the options
      const q = open();
      frame();
      expect(scroller(q).scrollTop).toBe(854);
      expect(q.getByTestId("more")).toBeTruthy();
      later(LATCH + 1);
      act(() => void fireEvent.click(q.getByTestId("more"), { detail: 1 }));
      // one page: 854 + (150 - 48) = 956, but the list's bottom (1069 + 8 - 150 = 927) comes first
      expect(scroller(q).scrollTop).toBe(927);
    });

    it("stays mounted and inert through the latch after its own scroll, so a second click does nothing", () => {
      layout = tight;
      const q = open();
      frame();
      later(LATCH + 1);
      const more = q.getByTestId("more");
      act(() => void fireEvent.click(more, { detail: 1 }));
      act(() => void scroller(q).dispatchEvent(new Event("scroll"))); // options now all in view
      expect(q.getByTestId("more")).toBe(more); // still there, same place
      scroller(q).scrollTop = 900;
      act(() => void fireEvent.click(more, { detail: 1 }));
      expect(scroller(q).scrollTop).toBe(900); // the second click did not scroll
      pointerClick(q.getByTestId("option"));
      expect(answered).toEqual([]); // and an option under the pointer is guarded
      scroller(q).scrollTop = 862;
      act(() => void scroller(q).dispatchEvent(new Event("scroll")));
      later(LATCH + 2);
      expect(q.queryByTestId("more")).toBeNull();
    });

    it("scrolls smoothly, extending the latch while that scroll moves, and instantly under reduced motion", () => {
      layout = small;
      const scrollTo = jest.fn();
      (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = scrollTo;
      try {
        const q = open();
        frame();
        later(LATCH + 1);
        act(() => void fireEvent.click(q.getByTestId("more"), { detail: 1 }));
        expect(scrollTo).toHaveBeenCalledWith({ top: 927, behavior: "smooth" });
        // the smooth scroll is still moving 600 ms later: the latch runs from its end
        later(600);
        scroller(q).scrollTop = 900;
        act(() => void scroller(q).dispatchEvent(new Event("scroll")));
        later(600);
        pointerClick(q.getByTestId("option"));
        expect(answered).toEqual([]);

        q.unmount();
        scrollTo.mockClear();
        const r = open("p2", { reducedMotion: true });
        frame();
        later(LATCH + 1);
        act(() => void fireEvent.click(r.getByTestId("more"), { detail: 1 }));
        expect(scrollTo).not.toHaveBeenCalled();
        expect(scroller(r).scrollTop).toBe(927);
      } finally {
        delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
      }
    });

    it("hands focus to the scroll area when a keyboard-activated cue goes away", () => {
      layout = tight;
      const q = open();
      frame();
      later(LATCH + 1);
      const more = q.getByTestId("more");
      more.focus();
      act(() => void fireEvent.click(more, { detail: 0 }));
      act(() => void scroller(q).dispatchEvent(new Event("scroll")));
      later(LATCH + 2); // jsdom drops focus to the body as the cue unmounts
      expect(q.queryByTestId("more")).toBeNull();
      expect(document.activeElement).toBe(scroller(q));
    });
  });
});

/**
 * Issue #1747: a scroll area whose height depends on the cue strip, as in the dock
 * (the strip is a sibling under it), and a scrollTop the browser clamps to the range.
 */
describe("usePromptOptionsInView: layout polish (#1747)", () => {
  const STRIP = 35;
  type Dyn = { viewH: number; contentH: number; optsTop: number; optsBottom: number };
  let dyn: Dyn;
  const tops = new WeakMap<Element, number>();
  const isScroller = (el: Element) => el.getAttribute("data-testid") === "scroller";
  const hasStrip = () => !!document.querySelector('[data-testid="strip"]');
  const clientH = () => dyn.viewH - (hasStrip() ? STRIP : 0);
  const scrollH = (el: Element) => dyn.contentH + (el.querySelector('[data-testid="pad"]') ? Number((el.querySelector('[data-testid="pad"]') as HTMLElement).style.height.replace("px", "")) : 0);
  const maxScroll = (el: Element) => Math.max(scrollH(el) - clientH(), 0);

  beforeEach(() => {
    jest.useFakeTimers();
    answered.length = 0;
    jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return isScroller(this) ? clientH() : 0;
    });
    jest.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return isScroller(this) ? scrollH(this) : 0;
    });
    jest.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.getAttribute("data-testid") === "strip" ? STRIP : 0;
    });
    // The browser keeps scrollTop inside the range as the range changes.
    jest.spyOn(Element.prototype, "scrollTop", "get").mockImplementation(function (this: Element) {
      if (!isScroller(this)) return 0;
      const v = Math.min(tops.get(this) ?? 0, maxScroll(this));
      tops.set(this, v);
      return v;
    });
    jest.spyOn(Element.prototype, "scrollTop", "set").mockImplementation(function (this: Element, v: number) {
      if (isScroller(this)) tops.set(this, Math.min(Math.max(v, 0), maxScroll(this)));
    });
    jest.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (isScroller(this)) return { top: 0, bottom: clientH() } as DOMRect;
      if (this.hasAttribute(PROMPT_OPTIONS_ATTR)) {
        const sc = this.closest('[data-testid="scroller"]') as HTMLElement;
        return { top: dyn.optsTop - sc.scrollTop, bottom: dyn.optsBottom - sc.scrollTop } as DOMRect;
      }
      return { top: 0, bottom: 0 } as DOMRect;
    });
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const frame = () => act(() => void jest.advanceTimersByTime(20));
  const later = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
  const open = (key = "p1") => {
    const q = render(<Dock promptKey={null} marked={false} />);
    q.rerender(<Dock promptKey={key} marked />);
    frame();
    return q;
  };
  /** The player's own scroll: a scroll event after setting scrollTop. */
  const scrollTo = (q: ReturnType<typeof render>, top: number) => {
    const el = q.getByTestId("scroller");
    el.scrollTop = top;
    act(() => void el.dispatchEvent(new Event("scroll")));
  };
  const resize = (viewH: number) => {
    dyn.viewH = viewH;
    act(() => void window.dispatchEvent(new Event("resize")));
  };

  describe("item 1: the strip hiding at the end of the scroll range", () => {
    // A list that fits the view but not the view less the strip, with 11px of content after it.
    beforeEach(() => {
      dyn = { viewH: 260, contentH: 1080, optsTop: 862, optsBottom: 1069 };
    });

    it("moves no content when the strip hides at max scroll, and lets the spacer go once the player scrolls back", () => {
      const q = open();
      expect(q.queryByTestId("strip")).toBeNull(); // the opening scroll showed the whole list
      scrollTo(q, 800); // the player scrolls up: the last option drops below the fold
      expect(q.getByTestId("strip")).toBeTruthy();
      expect(maxScroll(q.getByTestId("scroller"))).toBe(855);
      scrollTo(q, 855); // ... and back down to the end of the range
      expect(q.queryByTestId("strip")).toBeNull(); // the whole list is in view again
      // without the spacer the browser would clamp to 820 and drop the content by 35px
      expect(q.getByTestId("scroller").scrollTop).toBe(855);
      expect(q.getByTestId("pad")).toBeTruthy();
      expect(q.queryByTestId("strip")).toBeNull(); // it does not flicker back
      scrollTo(q, 700); // far enough up that removing the spacer clamps nothing
      expect(q.queryByTestId("pad")).toBeNull();
      expect(q.getByTestId("scroller").scrollTop).toBe(700);
    });

    it("adds no spacer when the strip hides away from the end of the range", () => {
      const q = open();
      scrollTo(q, 800);
      expect(q.getByTestId("strip")).toBeTruthy();
      scrollTo(q, 817);
      expect(q.queryByTestId("strip")).toBeNull();
      expect(q.queryByTestId("pad")).toBeNull();
      expect(q.getByTestId("scroller").scrollTop).toBe(817);
    });

    it("drops the spacer when the next prompt opens", () => {
      const q = open();
      scrollTo(q, 800);
      scrollTo(q, 855);
      expect(q.getByTestId("pad")).toBeTruthy();
      q.rerender(<Dock promptKey="p2" marked />);
      frame();
      expect(q.queryByTestId("pad")).toBeNull();
    });
  });

  describe("item 2: options above the fold after the cue's own scroll", () => {
    beforeEach(() => {
      dyn = { viewH: 150 + STRIP, contentH: 1164, optsTop: 862, optsBottom: 1069 };
    });

    it("shows an options-above cue once the cue scroll leaves the first options above the top, and scrolls back to them", () => {
      const q = open();
      expect(q.queryByTestId("above")).toBeNull(); // the opening scroll starts at the options
      expect(q.getByTestId("more")).toBeTruthy();
      later(LATCH + 1);
      act(() => void fireEvent.click(q.getByTestId("more"), { detail: 1 }));
      const el = q.getByTestId("scroller");
      expect(el.scrollTop).toBeGreaterThan(854);
      act(() => void el.dispatchEvent(new Event("scroll")));
      later(LATCH + 2);
      expect(q.getByTestId("above")).toBeTruthy(); // the strip stays, now pointing up
      later(1);
      act(() => void fireEvent.click(q.getByTestId("above"), { detail: 1 }));
      expect(el.scrollTop).toBe(854); // the list's top, with the edge pad
    });

    it("keeps the down cue while the strip is up for the up cue and options are still below the fold", () => {
      const q = open();
      scrollTo(q, 885); // inside the list: its top is clipped, and 1069 is past 885 + 150
      expect(q.getByTestId("above")).toBeTruthy();
      expect(q.getByTestId("more")).toBeTruthy();
    });

    it("hands focus to the scroll area when a keyboard-activated down cue goes away but the strip stays for the up cue", () => {
      const q = open();
      later(LATCH + 1);
      const more = q.getByTestId("more");
      more.focus();
      act(() => void fireEvent.click(more, { detail: 0 }));
      scrollTo(q, 927); // the list's bottom is now in view; its top is above
      later(LATCH + 2);
      expect(q.queryByTestId("more")).toBeNull();
      expect(q.getByTestId("above")).toBeTruthy();
      expect(document.activeElement).toBe(q.getByTestId("scroller"));
    });

    it("shows no up cue while the first option is in view, or after the whole list scrolled away above", () => {
      dyn.contentH = 1400;
      const q = open();
      expect(q.queryByTestId("above")).toBeNull();
      scrollTo(q, 1100); // looking at what follows the list
      expect(q.queryByTestId("above")).toBeNull();
    });
  });

  describe("item 3: the strip after a resize", () => {
    beforeEach(() => {
      dyn = { viewH: 200, contentH: 1164, optsTop: 862, optsBottom: 1069 };
    });

    it("shows if and only if an option is below the fold, whichever way the window moved", () => {
      const q = open();
      scrollTo(q, 800);
      expect(q.getByTestId("strip")).toBeTruthy(); // 1069 > 800 + 200
      // grown until the list fits the whole area (1069 <= 800 + 270) though not the area less the strip
      resize(270);
      expect(q.queryByTestId("strip")).toBeNull();
      resize(200);
      expect(q.getByTestId("strip")).toBeTruthy();
      resize(250);
      expect(q.getByTestId("strip")).toBeTruthy(); // 1069 > 800 + 250
      resize(267);
      expect(q.getByTestId("strip")).toBeTruthy();
      resize(268); // 1069 <= 800 + 268 + 1px slack: the list fits the whole area
      expect(q.queryByTestId("strip")).toBeNull();
    });
  });
});
