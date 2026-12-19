/**
 * #1729 — the damage arc, board float and sounds of a same-batch bonus attack belong
 * to ITS combat's beat, not the first combat's. Real engine batches (Leon's
 * undefendable UNLOAD!, LE5 vs Snark at range: combat 1 is blocked, UNLOAD! lands 2),
 * the fixture #1728 recorded for the panel beats. One batch holds both combats.
 */
import { act, renderHook } from "@testing-library/react";
import fixture from "./fixtures/combatStrike-1727-batches.json";
import { diffFxEvents } from "./fxEvents";
import { GameFxRefs, useGameFx } from "./useGameFx";
import { scaledCombatTiming } from "./combatTiming";
import { sfx } from "./sfx";
import { GameEvent, PlayerView } from "./protocol";

jest.mock("./sfx", () => ({ sfx: { init: jest.fn(), play: jest.fn() } }));

type Batch = { label: string; perSeat: Record<string, { view: unknown; events: unknown[] }> };
const batches = fixture.snarkRanged as unknown as Batch[];
const seatBatch = (seat: string) => {
  const i = batches.findIndex((b) => b.label === "commit-defense");
  const pick = (b: Batch) => ({ view: b.perSeat[seat].view as PlayerView, events: b.perSeat[seat].events as GameEvent[] });
  return { prev: pick(batches[i - 1]), next: pick(batches[i]) };
};

describe.each([["p1"], ["p2"], ["p3"]])("diffFxEvents on the real snarkRanged batch (%s seat)", (seat) => {
  it("first combat is a block; UNLOAD!'s 2 damage is its own beat tagged for combat 1", () => {
    const { prev, next } = seatBatch(seat);
    const fx = diffFxEvents(prev.view, next.view, next.events);
    const blocked = fx.filter((e) => e.type === "blocked");
    const damage = fx.filter((e) => e.type === "damage");
    expect(blocked).toEqual([expect.objectContaining({ noWinner: false })]);
    expect(blocked[0]).not.toHaveProperty("combat");
    expect(damage).toEqual([expect.objectContaining({ fighter: "p2/hero", amount: 2, combat: 1 })]);
  });
});

describe("diffFxEvents with a single combat is unchanged (#1729)", () => {
  it("a lone UNLOAD!-less batch carries no combat tag", () => {
    const i = batches.findIndex((b) => b.label === "commit-defense");
    const prev = batches[i - 1].perSeat.p1.view as PlayerView;
    const next = batches[i].perSeat.p1;
    // keep only the first combat's events: it is a plain blocked combat
    const first = (next.events as GameEvent[]).slice(0, (next.events as GameEvent[]).findIndex((e) => e.type === "COMBAT_ENDED") + 1);
    const fx = diffFxEvents(prev, { ...(next.view as PlayerView), fighters: prev.fighters }, first);
    expect(fx.some((e) => "combat" in e && e.combat !== undefined)).toBe(false);
    expect(fx.filter((e) => e.type === "blocked")).toHaveLength(1);
    expect(fx.filter((e) => e.type === "damage")).toHaveLength(0);
  });
});

describe("useGameFx plays the bonus attack's damage with ITS beat (#1729)", () => {
  const timing = scaledCombatTiming(1);
  const measurable = () => {
    const el = document.createElement("div");
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 10, height: 10, right: 10, bottom: 10, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    return el;
  };
  beforeEach(() => {
    jest.useFakeTimers();
    (sfx.play as jest.Mock).mockClear();
  });
  afterEach(() => jest.useRealTimers());
  const played = () => (sfx.play as jest.Mock).mock.calls.map((c) => c[0]);

  const mount = (refs?: GameFxRefs) => {
    const { prev, next } = seatBatch("p1");
    const hook = renderHook(({ snap }) => useGameFx(snap, refs), { initialProps: { snap: prev as { view: PlayerView; events?: GameEvent[] } } });
    act(() => hook.rerender({ snap: next }));
    return hook;
  };

  it("combat 1 shows BLOCKED alone; the −2 float and hit sound wait for UNLOAD!'s beat", () => {
    const { result } = mount();
    expect(result.current.boardFx.map((i) => [i.kind, i.label])).toEqual([["blocked", "BLOCKED"]]);
    expect(played()).toEqual(["blocked"]);
    expect(result.current.arcs).toEqual([]);

    act(() => jest.advanceTimersByTime(timing.lingerHoldMs - 1));
    expect(played()).toEqual(["blocked"]);
    act(() => jest.advanceTimersByTime(1));
    expect(played()).toEqual(["blocked", "hit"]);
    expect(result.current.boardFx.map((i) => [i.kind, i.label])).toEqual(expect.arrayContaining([["damage", "−2"]]));
  });

  it("the arc launches only once UNLOAD!'s beat opens, and lands the float with the arc", () => {
    const refs: GameFxRefs = {
      fighterEls: { current: new Map([["p2/hero", measurable()]]) },
      clashRef: { current: measurable() },
    };
    const { result } = mount(refs);
    expect(result.current.arcs).toEqual([]);
    expect(played()).toEqual(["blocked"]);

    act(() => jest.advanceTimersByTime(timing.lingerHoldMs + timing.arcLaunchMs - 1));
    expect(result.current.arcs).toEqual([]);
    act(() => jest.advanceTimersByTime(1));
    expect(result.current.arcs).toEqual([expect.objectContaining({ amount: 2 })]);
    expect(played()).toEqual(["blocked"]);
    act(() => jest.advanceTimersByTime(timing.arcFlightMs));
    expect(played()).toEqual(["blocked", "hit"]);
  });
});
