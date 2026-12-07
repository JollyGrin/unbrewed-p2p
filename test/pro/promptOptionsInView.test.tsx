/**
 * Prompt options kept in view, wired through the REAL Pro game page (issue #1744).
 *
 * The hook's own rules are unit-tested in lib/pro/promptOptionsInView.test.tsx;
 * this file pins the wiring the hook cannot see: which option rows PromptPanel
 * marks (this seat's buttons and card faces — never a board-target prompt or the
 * opponent's prompt), and that the dock's scroll area is the element the hook
 * scrolls and guards.
 *
 * Mount recipe shared with `funnyOneMultiPick.test.tsx` (fake WebSocket, seeded
 * reconnect token, STATE frames over a real recorded view).
 */
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ChakraProvider } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterContext } from "next/dist/shared/lib/router-context";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { theme } from "@/styles/style";
import ProGamePage from "@/pages/pro/game";
import { PROTOCOL_VERSION } from "@/lib/pro/protocol";
import type { PlayerView, ViewPrompt } from "@/lib/pro/protocol";
import { PROMPT_OPTIONS_ATTR } from "@/lib/pro/promptOptionsInView";
import { FakeWebSocket, installFakeWebSocket, installPolyfills } from "@/scripts/renderFuzz/domEnv";

const ROOM = "HOST";

/** The page's reduced-motion flag (framer's hook), switchable per test. */
let mockReducedMotion = false;
jest.mock("framer-motion", () => ({
  ...jest.requireActual("framer-motion"),
  useReducedMotion: () => mockReducedMotion,
}));

/** A real recorded seat view; the viewer is p1 (hand: strike#1, guard#1), the opponent p2. */
const RECORDED: PlayerView = JSON.parse(
  readFileSync(
    join(process.cwd(), "test", "replays", "smokebot", "sample", "sample-game-0001.views.jsonl"),
    "utf8",
  )
    .trim()
    .split("\n")[0],
).view;

/** Four labelled options, the SOULFIRE shape. */
const optionPrompt = (player: ViewPrompt["player"] = "p1"): ViewPrompt => ({
  promptId: "prompt-opts",
  player,
  kind: "CHOOSE_OPTION",
  description: "Choose one",
  options: [
    { id: "0", label: "no bonus" },
    { id: "1", label: "+1 to this card" },
    { id: "2", label: "+2 to this card" },
    { id: "3", label: "discard it for +2" },
  ],
});

/** A card from the hand plus Decline: card faces and a button row. */
const cardPrompt: ViewPrompt = {
  promptId: "prompt-card",
  player: "p1",
  kind: "CHOOSE_TARGET",
  description: "Choose a card to play",
  options: [
    { id: "hero-a/guard#1", label: "Guard", data: { card: "hero-a/guard#1" } },
    { id: "decline", label: "Decline" },
  ],
};

/** Choose a fighter on the board, or decline: a board-target prompt. */
const boardPrompt: ViewPrompt = {
  promptId: "prompt-board",
  player: "p1",
  kind: "CHOOSE_TARGET",
  description: "Choose a fighter",
  options: [
    { id: "p2/hero", label: "Opponent hero" },
    { id: "decline", label: "Decline" },
  ],
};

let SENT: string[] = [];
const answers = (): string[] =>
  SENT.map((raw) => JSON.parse(raw))
    .filter((m) => m.type === "ACTION" && m.action.type === "RESPOND_PROMPT")
    .map((m) => `${m.action.promptId}:${m.action.optionId}`);

const fakeRouter = () =>
  ({
    route: "/pro/game",
    pathname: "/pro/game",
    query: { room: ROOM },
    asPath: `/pro/game?room=${ROOM}`,
    basePath: "",
    isReady: true,
    isFallback: false,
    isPreview: false,
    isLocaleDomain: false,
    events: { on() {}, off() {}, emit() {} },
    push: async () => true,
    replace: async () => true,
    reload() {},
    back() {},
    forward() {},
    prefetch: async () => {},
    beforePopState() {},
  }) as never;

const state = async (prompt: ViewPrompt | null) => {
  const ws = FakeWebSocket.latest();
  if (!ws) throw new Error("the page never opened a socket");
  await act(async () => {
    ws.onmessage?.({
      data: JSON.stringify({ v: PROTOCOL_VERSION, type: "STATE", view: { ...RECORDED, prompt }, legalActions: [], events: [] }),
    });
  });
};

const mount = async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterContext.Provider value={fakeRouter()}>
        <ChakraProvider theme={theme}>
          <ProGamePage />
        </ChakraProvider>
      </RouterContext.Provider>
    </QueryClientProvider>,
  );
  const ws = FakeWebSocket.latest();
  if (!ws) throw new Error("the page never opened a socket");
  await act(async () => {
    ws.readyState = FakeWebSocket.OPEN;
    ws.onopen?.({});
  });
  await state(null);
  SENT = [];
};

const marked = () => Array.from(document.querySelectorAll<HTMLElement>(`[${PROMPT_OPTIONS_ATTR}]`));
const dockScroll = () => screen.getByTestId("pro-dock-scroll");

/**
 * jsdom has no layout: give the dock's scroll area a 300px view over 1000px of
 * content and put the option rows at `optsTop..optsTop+200` of that content.
 */
function fakeDockGeometry(optsTop: number, optsH = 200) {
  const isDock = (el: Element) => el.getAttribute("data-testid") === "pro-dock-scroll";
  const ch = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight")!;
  const sh = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight")!;
  const rect = Element.prototype.getBoundingClientRect;
  jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return isDock(this) ? 300 : ch.get!.call(this);
  });
  jest.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) {
    return isDock(this) ? 1000 : sh.get!.call(this);
  });
  jest.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (isDock(this)) return { top: 0, bottom: 300 } as DOMRect;
    if (this.hasAttribute(PROMPT_OPTIONS_ATTR)) {
      const s = this.closest('[data-testid="pro-dock-scroll"]') as HTMLElement | null;
      const st = s?.scrollTop ?? 0;
      return { top: optsTop - st, bottom: optsTop + optsH - st } as DOMRect;
    }
    return rect.call(this);
  });
}

/** Run the frames queued so far (the hook's opening scroll waits one). */
let frames: FrameRequestCallback[] = [];
const flushFrames = () =>
  act(() => {
    const q = frames;
    frames = [];
    q.forEach((cb) => cb(0));
  });

beforeAll(() => {
  installPolyfills();
  installFakeWebSocket();
  FakeWebSocket.prototype.send = function send(data: string) {
    SENT.push(data);
  } as unknown as FakeWebSocket["send"];
});

beforeEach(() => {
  FakeWebSocket.reset();
  SENT = [];
  frames = [];
  mockReducedMotion = false;
  window.sessionStorage.setItem(`unbrewed-pro-token-${ROOM}`, "options-in-view-test-token");
});

afterEach(() => {
  jest.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe("PromptPanel marks the option rows the dock keeps in view (#1744)", () => {
  it("marks this seat's option buttons, inside the dock's scroll area", async () => {
    await mount();
    await state(optionPrompt());
    const rows = marked();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContainElement(screen.getByRole("button", { name: "discard it for +2" }));
    expect(dockScroll()).toContainElement(rows[0]);
  });

  it("marks the card-face row and the Decline row of a card prompt", async () => {
    await mount();
    await state(cardPrompt);
    const rows = marked();
    expect(rows).toHaveLength(2);
    expect(rows.some((r) => r.contains(screen.getByRole("button", { name: "Decline" })))).toBe(true);
    expect(rows.some((r) => r.querySelector('[aria-label^="Choose "]'))).toBe(true);
  });

  it("does not mark a board-target prompt, even with a Decline button", async () => {
    await mount();
    await state(boardPrompt);
    expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument();
    expect(marked()).toHaveLength(0);
  });

  it("does not mark the opponent's prompt", async () => {
    await mount();
    await state(optionPrompt("p2"));
    expect(marked()).toHaveLength(0);
  });
});

describe("the dock's scroll area is the one the hook drives (#1744)", () => {
  beforeEach(() => {
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  });

  it("scrolls the options into view when the prompt opens, and swallows a click the scroll put there", async () => {
    await mount();
    fakeDockGeometry(600); // options at 600..800 in a 300px view
    await state(optionPrompt());
    flushFrames();
    expect(dockScroll().scrollTop).toBe(508); // 800 + 8 - 300
    fireEvent.click(screen.getByRole("button", { name: "no bonus" }), { detail: 1 });
    expect(answers()).toEqual([]);
    // after the tap latch the same click answers
    const t = performance.now();
    jest.spyOn(performance, "now").mockReturnValue(t + 1000);
    fireEvent.click(screen.getByRole("button", { name: "no bonus" }), { detail: 1 });
    expect(answers()).toEqual(["prompt-opts:0"]);
  });

  it("answers a click at once when the options were already in view", async () => {
    await mount();
    fakeDockGeometry(50); // options at 50..250: nothing to scroll
    await state(optionPrompt());
    flushFrames();
    expect(dockScroll().scrollTop).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "no bonus" }), { detail: 1 });
    expect(answers()).toEqual(["prompt-opts:0"]);
  });

  it("can take focus, for the keyboard cue's handover", async () => {
    await mount();
    await state(optionPrompt());
    expect(dockScroll()).toHaveAttribute("tabindex", "-1");
    act(() => dockScroll().focus());
    expect(document.activeElement).toBe(dockScroll());
  });

  /** Open a prompt whose 400px of options cannot fit the 300px view, then use the cue after the latch. */
  const useCue = async () => {
    const scrollTo = jest.fn();
    (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = scrollTo;
    await mount();
    fakeDockGeometry(600, 400);
    await state(optionPrompt());
    flushFrames();
    expect(dockScroll().scrollTop).toBe(592); // starts at the options
    const t = performance.now();
    jest.spyOn(performance, "now").mockReturnValue(t + 1000);
    fireEvent.click(screen.getByTestId("pro-prompt-more-options"), { detail: 1 });
    return scrollTo;
  };

  it("scrolls the cue smoothly", async () => {
    try {
      const scrollTo = await useCue();
      expect(scrollTo).toHaveBeenCalledWith({ top: 700, behavior: "smooth" });
    } finally {
      delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
    }
  });

  it("scrolls the cue instantly under the page's reduced-motion flag", async () => {
    mockReducedMotion = true;
    try {
      const scrollTo = await useCue();
      expect(scrollTo).not.toHaveBeenCalled();
      expect(dockScroll().scrollTop).toBe(700);
    } finally {
      delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
    }
  });
});
