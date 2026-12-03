/**
 * #1733 — a defended follow-up attack that resolves and ends in the batch it is defended
 * in. Every batch is a real engine STATE batch (see the fixture's `_note`): Murphy's
 * FN P-90 follow-up COVER FIRE is defended by Spellbreaker, whose face arrives as a
 * singular CARD_REVEALED (a follow-up has no CARDS_REVEALED). p1 attacks, p2 defends.
 */
import { renderHook } from "@testing-library/react";
import fixture from "./fixtures/combatStrike-1733-batches.json";
import {
  captureLingeringCombat,
  combatForStrike,
  combatKey,
  diffCombatStrike,
  revealedDefenseCard,
  useCombatStrike,
} from "./combatStrike";
import { GameEvent, PlayerView, ViewCombat } from "./protocol";

type Snap = { view: PlayerView; events: GameEvent[] };
interface Batch {
  label: string;
  perSeat: Record<string, { view: unknown; events: unknown[] }>;
}
const batches = fixture.coverFireSpellbreaker as unknown as Batch[];
const snapsFor = (seat: string): (Snap & { label: string })[] =>
  batches.map((b) => ({
    label: b.label,
    view: b.perSeat[seat].view as PlayerView,
    events: b.perSeat[seat].events as GameEvent[],
  }));

const SPELLBREAKER = "harry-dresden/spellbreaker#1";
const COVER_FIRE = "sub-attack:p1/sidekick-1";

describe.each([
  ["attacker", "p1"],
  ["defender", "p2"],
])("COVER FIRE vs Spellbreaker in one batch (#1733) — %s seat", (_role, seat) => {
  const snaps = snapsFor(seat);
  const i = snaps.findIndex((s) => s.label === "spellbreaker");
  const prev = snaps[i - 1].view;
  const next = snaps[i];

  it("the batch is real: the defence is revealed singly and the combat ends in it", () => {
    const types = next.events.map((e) => e.type);
    expect(types).toEqual(
      expect.arrayContaining(["CARD_REVEALED", "EFFECT_CANCELED", "COMBAT_RESOLVED", "TURN_END_FORCED", "COMBAT_ENDED"])
    );
    expect(types).not.toContain("CARDS_REVEALED");
    expect(prev.combat?.defenderCard).toBeNull();
    expect(next.view.combat).toBeNull();
    expect(revealedDefenseCard(next.events, "p2")).toBe(SPELLBREAKER);
  });

  it("the strike key names the defence card", () => {
    const strike = diffCombatStrike(prev, next.view, next.events);
    expect(strike?.key).toBe(combatKey(COVER_FIRE, SPELLBREAKER));
    expect(strike).toMatchObject({ outcome: "DEFENDER_WON", damage: 0 });
  });

  it("the frozen panel shows Spellbreaker and its value 2", () => {
    const strike = diffCombatStrike(prev, next.view, next.events);
    const frozen = captureLingeringCombat(prev, strike, next.events);
    expect(frozen?.attackerCard).toMatchObject({ instance: COVER_FIRE, effectiveValue: 2 });
    expect(frozen?.defenderCard).toMatchObject({ instance: SPELLBREAKER, role: "DEFENSE", effectiveValue: 2 });
    expect(frozen).toMatchObject({ outcome: "DEFENDER_WON", attackDamageDealt: 0 });
    expect(combatForStrike(strike!, frozen, null)).toBe(frozen);
  });

  it("through the hook: the lingering panel carries the defence face", () => {
    const { result, rerender } = renderHook(({ s }: { s: Snap | null }) => useCombatStrike(s), {
      initialProps: { s: null as Snap | null },
    });
    let lingering: ViewCombat | null = null;
    for (const s of snaps.slice(0, i + 1)) {
      rerender({ s });
      lingering = result.current.lingeringCombat;
    }
    expect(lingering?.defenderCard?.instance).toBe(SPELLBREAKER);
    expect(lingering?.defenderCard?.effectiveValue).toBe(2);
  });
});

describe("revealedDefenseCard", () => {
  it("ignores a reveal by the attacking seat and a reveal after the resolve", () => {
    expect(revealedDefenseCard([{ type: "CARD_REVEALED", player: "p1", card: "a/x#1" }], "p2")).toBeNull();
    expect(
      revealedDefenseCard(
        [
          { type: "COMBAT_RESOLVED", outcome: "ATTACKER_WON" } as GameEvent,
          { type: "CARD_REVEALED", player: "p2", card: "a/x#1" },
        ],
        "p2"
      )
    ).toBeNull();
  });
});
