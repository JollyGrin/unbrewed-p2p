/**
 * #1733 — a whole-card cancel on a follow-up attack (COVER FIRE) arrives as
 * `EFFECT_CANCELED {card: null, voided: false}`. Since engine DSL 0.99.0 it does
 * remove the follow-up's own text, so the log must not say it "had no effect", and
 * it names the cancelling card. The batch is the real engine batch from
 * fixtures/combatStrike-1733-batches.json (COVER FIRE vs Spellbreaker).
 */
import fixture from "./fixtures/combatStrike-1733-batches.json";
import { EnrichContext, combatCardsOf, enrichLines } from "./gameLog";
import { GameEvent, PlayerView } from "./protocol";

const ctx = (extra: Partial<EnrichContext> = {}): EnrichContext => ({
  label: (s) => s.split("/").pop()!.split("#")[0],
  you: "p1",
  seat: (p) => (p === "p1" ? "You" : "Opponent"),
  fighter: (id) => id,
  ...extra,
});

describe.each(["p1", "p2"])("follow-up whole-card cancel (#1733) — seat %s", (seat) => {
  const batches = fixture.coverFireSpellbreaker as unknown as {
    label: string;
    perSeat: Record<string, { view: unknown; events: unknown[] }>;
  }[];
  const i = batches.findIndex((b) => b.label === "spellbreaker");
  const prev = batches[i - 1].perSeat[seat].view as PlayerView;
  const events = batches[i].perSeat[seat].events as GameEvent[];

  it("names Spellbreaker and does not claim the cancel had no effect", () => {
    const out = enrichLines([], events, ctx({ you: seat, combatCards: combatCardsOf(prev) }));
    const texts = out.map((l) => l.text);
    expect(texts.some((t) => /had no effect/.test(t))).toBe(false);
    expect(out).toContainEqual({
      text: "spellbreaker: the follow-up attack's effects were cancelled (its value still counts)",
      who: "game",
      cards: ["harry-dresden/spellbreaker#1"],
    });
  });
});

describe("follow-up cancel detection", () => {
  const cancel: GameEvent = {
    type: "EFFECT_CANCELED", role: "ATTACK", scope: "WHOLE_CARD", card: null, voided: false, boostVoided: false,
  };

  it("spots a follow-up begun earlier in the same batch", () => {
    const out = enrichLines(
      [],
      [
        { type: "SUB_ATTACK_INITIATED", attacker: "p1/hero", target: "p2/hero", value: 2 },
        { type: "EFFECT_RESOLVING", source: "x/feint#1", window: "IMMEDIATELY", player: "p2" },
        cancel,
      ],
      ctx()
    );
    expect(out.map((l) => l.text)).toContain(
      "feint: the follow-up attack's effects were cancelled (its value still counts)"
    );
  });

  it("leaves a real attack card with no effects on the historical line", () => {
    const out = enrichLines(
      [],
      [{ ...cancel, card: "a/gromnir#1" } as GameEvent],
      ctx({ combatCards: ["a/gromnir#1"] })
    );
    expect(out.map((l) => l.text)).toEqual([
      "Feint had no effect — gromnir has no card effects to cancel (value and boosts still count)",
    ]);
  });
});
