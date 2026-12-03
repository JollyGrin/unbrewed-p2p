/**
 * #1727 — a bonus attack resolved in the SAME server batch as the first combat (Leon's
 * undefendable UNLOAD!, engine #1100) must not be stamped on the first combat's panel,
 * and gets a strike beat of its own. Every batch here is a real engine STATE batch,
 * recorded per seat (see the fixture's `_note`): p1 attacks, p2 defends, p3 is a seat
 * outside the combat (a spectator).
 */
import { act, renderHook } from "@testing-library/react";
import fixture from "./fixtures/combatStrike-1727-batches.json";
import {
  CombatStrike,
  captureLingeringCombat,
  combatKey,
  combatSegments,
  diffCombatStrike,
  followOnStrikes,
  useCombatStrike,
} from "./combatStrike";
import { LINGER_HOLD_MS } from "./combatTiming";
import { GameEvent, PlayerView, ViewCombat } from "./protocol";

interface Batch {
  label: string;
  perSeat: Record<string, { view: unknown; events: unknown[] }>;
}
type Snap = { view: PlayerView; events: GameEvent[] };

const batches = (name: keyof typeof fixture): Batch[] => fixture[name] as unknown as Batch[];
const snapsFor = (name: keyof typeof fixture, seat: string): (Snap & { label: string })[] =>
  batches(name).map((b) => ({
    label: b.label,
    view: b.perSeat[seat].view as PlayerView,
    events: b.perSeat[seat].events as GameEvent[],
  }));
const at = (snaps: (Snap & { label: string })[], label: string) => {
  const i = snaps.findIndex((s) => s.label === label);
  if (i < 1) throw new Error(`no batch ${label}`);
  return { prev: snaps[i - 1].view, next: snaps[i] };
};

const LE5 = "leon-s-kennedy/le5-submachine-gun#1";
const BACKFLIP = "leon-s-kennedy/pointless-backflip#2";
const SNARK = "leon-s-kennedy/snark#2";
const COMBAT_1_BACKFLIP = combatKey(LE5, BACKFLIP);
const COMBAT_1_SNARK = combatKey(LE5, SNARK);
const UNLOAD = combatKey("sub-attack:p1/hero", null);

const SEATS = [
  ["attacker", "p1"],
  ["defender", "p2"],
  ["spectator", "p3"],
] as const;

/** Drive the hook through every batch, recording each panel/strike state it shows. */
function play(snaps: Snap[]) {
  const seen: { strike: CombatStrike | null; lingering: ViewCombat | null }[] = [];
  const { result, rerender } = renderHook(({ s }: { s: Snap | null }) => useCombatStrike(s), {
    initialProps: { s: null as Snap | null },
  });
  const record = () => seen.push({ strike: result.current.strike, lingering: result.current.lingeringCombat });
  for (const s of snaps) {
    rerender({ s });
    record();
  }
  return { result, seen, record };
}

describe("same-batch bonus attack (#1727) — Leon LE5 vs Pointless Backflip (combat 1 ends on a prompt)", () => {
  describe.each(SEATS)("%s seat", (_role, seat) => {
    const snaps = snapsFor("backflipPrompt", seat);

    it("the batch is real: combat 1's end and the whole of UNLOAD! arrive together", () => {
      const { next } = at(snaps, "answer-0");
      const segs = combatSegments(next.events);
      expect(segs).toHaveLength(2);
      expect(segs[1].map((e) => e.type)).toEqual(
        expect.arrayContaining(["SUB_ATTACK_INITIATED", "COMBAT_RESOLVED", "COMBAT_DAMAGE", "COMBAT_ENDED"])
      );
    });

    it("combat 1 keeps its own outcome: the answering batch carries no resolve of combat 1's", () => {
      const resolve = at(snaps, "commit-defense");
      const s1 = diffCombatStrike(resolve.prev, resolve.next.view, resolve.next.events)!;
      expect(s1).toMatchObject({ key: COMBAT_1_BACKFLIP, outcome: "DEFENDER_WON", damage: 0, variant: "blocked" });

      const { prev, next } = at(snaps, "answer-0");
      // Before the fix this returned UNLOAD!'s ATTACKER_WON / 2 under combat 1's key.
      expect(diffCombatStrike(prev, next.view, next.events)).toBeNull();
      const frozen = captureLingeringCombat(prev, s1, combatSegments(next.events)[0])!;
      expect(frozen.attackerCard?.instance).toBe(LE5);
      expect(frozen.defenderCard?.instance).toBe(BACKFLIP);
      expect(frozen.outcome).toBe("DEFENDER_WON");
      expect(frozen.attackDamageDealt).toBe(0);
    });

    it("UNLOAD! is its own strike with its own panel: attack 2, no defense, 2 damage", () => {
      const { prev, next } = at(snaps, "answer-0");
      const [unload, ...rest] = followOnStrikes(prev, next.view, next.events);
      expect(rest).toHaveLength(0);
      expect(unload.strike).toMatchObject({ key: UNLOAD, outcome: "ATTACKER_WON", damage: 2, variant: "win" });
      expect(unload.combat).toMatchObject({
        attacker: "p1/hero",
        target: "p2/hero",
        attackerPlayer: "p1",
        defenderPlayer: "p2",
        defenderCard: null,
        outcome: "ATTACKER_WON",
        attackDamageDealt: 2,
      });
      expect(unload.combat?.attackerCard).toMatchObject({ instance: "sub-attack:p1/hero", effectiveValue: 2 });
    });

    it("the hook plays combat 1, then UNLOAD! — never UNLOAD!'s result on combat 1", () => {
      jest.useFakeTimers();
      try {
        const { result, seen } = play(snaps);
        const combat1Panels = seen.flatMap((x) =>
          x.lingering?.attackerCard?.instance === LE5 ? [x.lingering] : []
        );
        for (const p of combat1Panels) expect(p).toMatchObject({ outcome: "DEFENDER_WON", attackDamageDealt: 0 });
        expect(seen.map((x) => x.strike?.key).filter(Boolean)).toEqual([
          COMBAT_1_BACKFLIP, // commit-defense
          UNLOAD, // answer-0
        ]);
        expect(result.current.strike).toMatchObject({ key: UNLOAD, outcome: "ATTACKER_WON", damage: 2 });
        expect(result.current.lingeringCombat).toMatchObject({
          attackerCard: expect.objectContaining({ instance: "sub-attack:p1/hero" }),
          outcome: "ATTACKER_WON",
          attackDamageDealt: 2,
        });
      } finally {
        jest.useRealTimers();
      }
    });
  });
});

describe("same-batch bonus attack (#1727) — Leon LE5 vs Snark at range (no prompt: one batch holds both)", () => {
  describe.each(SEATS)("%s seat", (_role, seat) => {
    const snaps = snapsFor("snarkRanged", seat);

    it("combat 1 strikes first with its own result, UNLOAD! follows after combat 1's hold", () => {
      jest.useFakeTimers();
      try {
        const { result } = play(snaps);
        expect(result.current.strike).toMatchObject({ key: COMBAT_1_SNARK, outcome: "DEFENDER_WON", damage: 0, variant: "blocked" });
        expect(result.current.lingeringCombat).toMatchObject({ outcome: "DEFENDER_WON", attackDamageDealt: 0 });
        expect(result.current.lingeringCombat?.defenderCard?.instance).toBe(SNARK);

        act(() => {
          jest.advanceTimersByTime(LINGER_HOLD_MS);
        });
        expect(result.current.strike).toMatchObject({ key: UNLOAD, outcome: "ATTACKER_WON", damage: 2, variant: "win" });
        expect(result.current.lingeringCombat).toMatchObject({
          attackerCard: expect.objectContaining({ instance: "sub-attack:p1/hero", effectiveValue: 2 }),
          defenderCard: null,
          outcome: "ATTACKER_WON",
          attackDamageDealt: 2,
        });
      } finally {
        jest.useRealTimers();
      }
    });
  });
});

describe("decks whose follow-up combat already had its own batch or its own reveal (#1727: unchanged)", () => {
  it.each(["p1", "p2"])("Grievous Multi-Arm Barrage (%s): combat 2 strikes once with its own result", (seat) => {
    jest.useFakeTimers();
    try {
      const snaps = snapsFor("multiArmBarrage", seat);
      const { seen } = play(snaps);
      const keys = seen.map((x) => x.strike).filter((s, i, a) => s && s !== a[i - 1]);
      expect(keys).toEqual([
        expect.objectContaining({ key: combatKey("general-grievous/unrelenting-advance#0", null), outcome: "ATTACKER_WON", damage: 4 }),
        expect.objectContaining({ key: combatKey("general-grievous/use-the-unorthodox#0", null), outcome: "ATTACKER_WON", damage: 4 }),
      ]);
      // Combat 2 survives into the view, so its beat comes from the live combat — the
      // panel renders it; nothing is frozen for it.
      snaps.forEach((s, i) => {
        if (i === 0) return;
        for (const f of followOnStrikes(snaps[i - 1].view, s.view, s.events)) expect(f.combat).toBeNull();
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(["p1", "p2"])("Grievous Fire, you fools! (%s): the droid's sub-attack strikes in its own batch", (seat) => {
    jest.useFakeTimers();
    try {
      const snaps = snapsFor("fireYouFools", seat);
      const { seen } = play(snaps);
      const strikes = seen.map((x) => x.strike).filter((s, i, a) => s && s !== a[i - 1]);
      expect(strikes).toEqual([
        expect.objectContaining({ key: combatKey("general-grievous/fire-you-fools#0", null), outcome: "ATTACKER_WON", damage: 1 }),
        expect.objectContaining({ key: combatKey("sub-attack:p1/sidekick-1", null), outcome: "ATTACKER_WON", damage: 4 }),
      ]);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("queued follow-on beats when a newer combat takes over (#1727 review)", () => {
  // t=0: the real Snark-at-range batch (combat 1 + UNLOAD!, UNLOAD! queued for
  // LINGER_HOLD_MS). Leon's NEXT attack is built on top of that batch's final view.
  const PIERCING = "leon-s-kennedy/piercing-shot#1";
  const PIERCING_KEY = combatKey(PIERCING, null);
  const snaps = snapsFor("snarkRanged", "p1");
  const base = snaps[snaps.length - 1].view;
  const liveCombat = (stage: ViewCombat["stage"]): ViewCombat => ({
    attackerPlayer: "p1",
    defenderPlayer: "p2",
    attacker: "p1/hero",
    target: "p2/hero",
    stage,
    attackerCard: null,
    defenderCard: null,
    additionalDefenseCard: null,
    outcome: null,
    attackDamageDealt: null,
  });
  const declare: Snap = {
    view: { ...base, combat: liveCombat("COMMIT_ATTACK") },
    events: [{ type: "ATTACK_DECLARED", attacker: "p1/hero", target: "p2/hero" }],
  };
  const commit: Snap = {
    view: { ...base, combat: liveCombat("COMMIT_DEFENSE") },
    events: [{ type: "CARD_COMMITTED", player: "p1" }],
  };
  const declined: Snap = {
    view: { ...base, combat: null },
    events: [
      { type: "CARDS_REVEALED", attackerCard: PIERCING, defenderCard: null },
      { type: "COMBAT_DAMAGE", amount: 2 },
      { type: "COMBAT_RESOLVED", outcome: "ATTACKER_WON" },
      { type: "COMBAT_ENDED" },
    ],
  };

  const run = (steps: [number, Snap | null][]) => {
    jest.useFakeTimers();
    const { result, rerender, unmount } = renderHook(({ s }: { s: Snap | null }) => useCombatStrike(s), {
      initialProps: { s: null as Snap | null },
    });
    const strikes: string[] = [];
    const panels: (string | undefined)[] = [];
    const note = () => {
      const k = result.current.strike?.key;
      if (k && strikes[strikes.length - 1] !== k) strikes.push(k);
      panels.push(result.current.lingeringCombat?.attackerCard?.instance);
    };
    for (const s of snaps) rerender({ s });
    note();
    let now = 0;
    for (const [t, s] of steps) {
      act(() => {
        jest.advanceTimersByTime(t - now);
      });
      now = t;
      if (s) rerender({ s });
      note();
    }
    return { result, strikes, panels, unmount };
  };
  afterEach(() => jest.useRealTimers());

  it("F1: next attack resolves before UNLOAD!'s slot → order LE5, UNLOAD!, Piercing Shot; nothing stale at 3270ms", () => {
    const { result, strikes } = run([
      [1000, declare],
      [1300, commit],
      [1800, declined],
      [LINGER_HOLD_MS + 1, null],
    ]);
    expect(strikes).toEqual([COMBAT_1_SNARK, UNLOAD, PIERCING_KEY]);
    expect(result.current.strike?.key).toBe(PIERCING_KEY);
    expect(result.current.lingeringCombat?.attackerCard?.instance).toBe(PIERCING);
  });

  it("F2: next attack still deciding at UNLOAD!'s slot → UNLOAD! plays exactly once, when the new combat arrives", () => {
    const { strikes, panels } = run([
      [1000, declare],
      [LINGER_HOLD_MS + 1, null],
      [LINGER_HOLD_MS * 3, null],
    ]);
    expect(strikes).toEqual([COMBAT_1_SNARK, UNLOAD]);
    expect(panels[1]).toBe("sub-attack:p1/hero"); // shown (held) over the face-down new combat
  });

  it("after the flush only the newer combat's own timers remain, and they run out", () => {
    const { strikes } = run([
      [1000, declare],
      [1300, commit],
      [6000, declined],
    ]);
    expect(strikes).toEqual([COMBAT_1_SNARK, UNLOAD, PIERCING_KEY]);
    expect(jest.getTimerCount()).toBeGreaterThan(0); // only the Piercing strike/linger timers
    act(() => {
      jest.advanceTimersByTime(20_000);
    });
    expect(jest.getTimerCount()).toBe(0);
  });

  it("unmount with a queued beat leaves no timer behind", () => {
    const { unmount } = run([]);
    expect(jest.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});
