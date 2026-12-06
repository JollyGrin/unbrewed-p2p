import { act, render } from "@testing-library/react";
import {
  OptionsGeometry,
  PROMPT_OPTIONS_ATTR,
  moreOptionsScrollTop,
  optionsBelowFold,
  optionsScrollTop,
  promptOptionsMark,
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

// --- the hook, against a scroll area with faked geometry (jsdom has no layout) ---

type Layout = { viewH: number; contentH: number; optsTop: number; optsBottom: number };

function fakeLayout(scroller: HTMLElement, layout: () => Layout) {
  Object.defineProperty(scroller, "clientHeight", { configurable: true, get: () => layout().viewH });
  Object.defineProperty(scroller, "scrollHeight", { configurable: true, get: () => layout().contentH });
  scroller.getBoundingClientRect = () => ({ top: 0, bottom: layout().viewH }) as DOMRect;
  // Option rows sit at fixed content offsets; on screen they move up as the area scrolls.
  for (const el of Array.from(scroller.querySelectorAll<HTMLElement>(`[${PROMPT_OPTIONS_ATTR}]`))) {
    el.getBoundingClientRect = () =>
      ({ top: layout().optsTop - scroller.scrollTop, bottom: layout().optsBottom - scroller.scrollTop }) as DOMRect;
  }
}

function Dock({ promptKey, marked, tick }: { promptKey: string | null; marked: boolean; tick?: number }) {
  const { scrollRef, moreBelow, showMore } = usePromptOptionsInView(promptKey);
  return (
    <div ref={scrollRef} data-testid="scroller" data-tick={tick}>
      <div {...(marked ? { [PROMPT_OPTIONS_ATTR]: "" } : {})}>options</div>
      {moreBelow && (
        <button data-testid="more" onClick={showMore}>
          More options
        </button>
      )}
    </div>
  );
}

describe("usePromptOptionsInView", () => {
  let rafQueue: FrameRequestCallback[];
  beforeEach(() => {
    rafQueue = [];
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());
  const flushFrames = () =>
    act(() => {
      const q = rafQueue;
      rafQueue = [];
      q.forEach((cb) => cb(0));
    });

  const soulfireLayout: Layout = { viewH: 764, contentH: 1164, optsTop: 862, optsBottom: 1069 };

  function mount(props: { promptKey: string | null; marked: boolean }, layout: Layout = soulfireLayout) {
    const utils = render(<Dock {...props} />);
    const scroller = utils.getByTestId("scroller");
    fakeLayout(scroller, () => layout);
    return { ...utils, scroller };
  }

  it("scrolls a new prompt's options into view once, a frame after it opens", () => {
    const { scroller, rerender } = mount({ promptKey: null, marked: false });
    rerender(<Dock promptKey="p1" marked />);
    fakeLayout(scroller, () => soulfireLayout);
    rerender(<Dock promptKey="p1" marked tick={1} />);
    expect(scroller.scrollTop).toBe(0);
    flushFrames();
    expect(scroller.scrollTop).toBe(313);
  });

  it("never fights the player's own scrolling while the same prompt is open", () => {
    const { scroller, rerender } = mount({ promptKey: null, marked: false });
    rerender(<Dock promptKey="p1" marked />);
    fakeLayout(scroller, () => soulfireLayout);
    rerender(<Dock promptKey="p1" marked tick={1} />);
    flushFrames();
    scroller.scrollTop = 0; // the player scrolls back up to read the combat
    rerender(<Dock promptKey="p1" marked tick={2} />);
    rerender(<Dock promptKey="p1" marked tick={3} />);
    flushFrames();
    expect(scroller.scrollTop).toBe(0);
  });

  it("scrolls again for the next prompt", () => {
    const { scroller, rerender } = mount({ promptKey: null, marked: false });
    rerender(<Dock promptKey="p1" marked />);
    fakeLayout(scroller, () => soulfireLayout);
    rerender(<Dock promptKey="p1" marked tick={1} />);
    flushFrames();
    scroller.scrollTop = 0;
    rerender(<Dock promptKey="p2" marked />);
    fakeLayout(scroller, () => soulfireLayout);
    rerender(<Dock promptKey="p2" marked tick={1} />);
    flushFrames();
    expect(scroller.scrollTop).toBe(313);
  });

  it("does nothing for a prompt without marked options (opponent's, board-target, multi-pick)", () => {
    const { scroller, rerender } = mount({ promptKey: "p1", marked: false });
    rerender(<Dock promptKey="p1" marked={false} tick={1} />);
    flushFrames();
    expect(rafQueue).toHaveLength(0);
    expect(scroller.scrollTop).toBe(0);
  });

  it("shows the cue while options are below the fold and scrolls to them from it", () => {
    // Too short to fit the list: the auto-scroll starts at the options, the rest is below.
    const small: Layout = { viewH: 150, contentH: 1164, optsTop: 862, optsBottom: 1069 };
    const { scroller, rerender, queryByTestId, getByTestId } = mount({ promptKey: null, marked: false }, small);
    rerender(<Dock promptKey="p1" marked />);
    fakeLayout(scroller, () => small);
    rerender(<Dock promptKey="p1" marked tick={1} />);
    flushFrames();
    expect(scroller.scrollTop).toBe(854);
    expect(queryByTestId("more")).not.toBeNull();
    act(() => {
      getByTestId("more").click();
    });
    // one page: 854 + (150 - 48), short of the bottom (1069 + 8 - 150 = 927)
    expect(scroller.scrollTop).toBe(927);
    act(() => {
      scroller.dispatchEvent(new Event("scroll"));
    });
    expect(queryByTestId("more")).toBeNull();
  });
});
