import {
  cardAffordances,
  promptCardAffordances,
  describeAction,
  dockGroup,
  dockRows,
  NON_DOCK_ACTION_TYPES,
  soleAction,
  unknownActionLabel,
} from "./actionDock";
import { Action, CardMeta } from "./protocol";

// A minimal catalog so cardLabel prints a real "title (value/boost)" string.
const catalog: Record<string, CardMeta> = {
  "king-taranis/fireball": { title: "Fireball", type: "attack", value: 3, boost: 2 },
  // A boostless scheme — the fallback path for the "Boost +X" label.
  "king-taranis/war-drums": { title: "War Drums", type: "scheme", value: null, boost: null },
};

const nameOf = (id: string) => id; // DECLARE_ATTACK-only; unused by BOOST_MOVE.

describe("actionDock — BOOST_MOVE renders and emits generically", () => {
  // Acceptance criterion #2: a 3-seat game where the server offers a BOOST_MOVE
  // to the p3 viewer. The dock special-cases no seat, so the p3 action renders
  // its boost affordance and is forwarded VERBATIM — sendAction echoes p3 back.
  const p3Boost: Action = { type: "BOOST_MOVE", player: "p3", card: "king-taranis/fireball#1" };

  it("hand affordance labels the p3 boost and forwards the action unchanged", () => {
    // Mimics a 3-seat viewer's legalActions (p3 on the clock during its maneuver).
    const legalActions: Action[] = [
      { type: "MANEUVER", player: "p3" },
      p3Boost,
      { type: "END_MANEUVER", player: "p3" },
    ];

    const affordances = cardAffordances(legalActions, "king-taranis/fireball#1");

    expect(affordances).toHaveLength(1);
    expect(affordances[0].label).toBe("Boost move");
    // The exact object the dock hands to sendAction: same type/card AND seat p3.
    expect(affordances[0].action).toEqual({
      type: "BOOST_MOVE",
      player: "p3",
      card: "king-taranis/fireball#1",
    });
  });

  it("sidebar describeAction reads 'Boost +X with <Title>' for the p3 seat", () => {
    // Player-agnostic: the label depends only on the discarded card, never the
    // seat, so a multiplayer boost reads identically to a duel boost.
    expect(describeAction(catalog, p3Boost, { nameOf })).toBe("Boost +2 with Fireball");
  });

  it("offers no affordance for a card no server action carries", () => {
    expect(cardAffordances([p3Boost], "king-taranis/other#1")).toEqual([]);
  });
});

describe("actionDock — v17 battlefield items", () => {
  const use: Action = { type: "USE_SCHEME_ITEM", player: "p1", space: "s4" };

  it("labels USE_SCHEME_ITEM with the item's label + effect (open information, p2p #731)", () => {
    expect(
      describeAction(catalog, use, {
        nameOf,
        itemForSpace: (sp) =>
          sp === "s4"
            ? { id: "i", kind: "scheme", label: "Wedding Cake", text: "Recover 2 health." }
            : undefined,
      })
    ).toBe("Use Wedding Cake — Recover 2 health.");
  });

  it("keeps the bare label for a scheme item authored without effect text", () => {
    expect(
      describeAction(catalog, use, {
        nameOf,
        itemForSpace: () => ({ id: "i", kind: "scheme", label: "Fire Bomb", ops: [] as never }),
      })
    ).toBe("Use Fire Bomb");
    // No resolver → a graceful generic fallback (never a bare "undefined").
    expect(describeAction(catalog, use, { nameOf })).toBe("Use item");
  });

  it("describes a combat item from its printed value if the server ever offers one", () => {
    expect(
      describeAction(catalog, use, {
        nameOf,
        itemForSpace: () => ({ id: "i", kind: "combat", label: "Sword", value: 2 }),
      })
    ).toBe("Use Sword — +2 to a combat card played from this space");
  });

  it("surfaces plain + attach commit variants as two labeled affordances", () => {
    const card = "king-taranis/fireball#1";
    const legalActions: Action[] = [
      { type: "COMMIT_ATTACK_CARD", player: "p1", card },
      { type: "COMMIT_ATTACK_CARD", player: "p1", card, attachItem: true },
    ];
    const affordances = cardAffordances(legalActions, card, { label: "Sword", value: 2 });
    expect(affordances.map((a) => a.label)).toEqual(["Attack with", "Attack with + Sword (+2)"]);
    // The attach variant forwards attachItem:true verbatim to the server.
    expect(affordances[1].action).toMatchObject({ type: "COMMIT_ATTACK_CARD", attachItem: true });
  });

  it("labels a defense attach variant too", () => {
    const card = "king-taranis/fireball#1";
    const affordances = cardAffordances(
      [{ type: "COMMIT_DEFENSE_CARD", player: "p2", card, attachItem: true }],
      card,
      { label: "Shield", value: 1 }
    );
    expect(affordances[0].label).toBe("Defend with + Shield (+1)");
  });

  it("without an attach-item context the attach variant keeps the plain verb", () => {
    const card = "king-taranis/fireball#1";
    const affordances = cardAffordances(
      [{ type: "COMMIT_ATTACK_CARD", player: "p1", card, attachItem: true }],
      card
    );
    expect(affordances[0].label).toBe("Attack with");
  });
});

describe("actionDock — describeAction names the item-attach commit variant (#841)", () => {
  // The mobile card picker labels its confirm buttons with describeAction, and on
  // phones it is the ONLY way to answer a defense: a plain and an attachItem
  // commit of the same card must never read alike, or one silently spends the item.
  const card = "king-taranis/fireball#1";
  const plain: Action = { type: "COMMIT_DEFENSE_CARD", player: "p2", card };
  const attach: Action = { type: "COMMIT_DEFENSE_CARD", player: "p2", card, attachItem: true };

  it("suffixes the attach variant with the item label and value, leaving the plain one alone", () => {
    const ctx = { nameOf, attachItem: { label: "Shield", value: 1 } };
    expect(describeAction(catalog, plain, ctx)).toBe("Defend with Fireball (3/2)");
    expect(describeAction(catalog, attach, ctx)).toBe("Defend with Fireball (3/2) + Shield (+1)");
  });

  it("still tells the two apart when the page has no item context", () => {
    expect(describeAction(catalog, plain, { nameOf })).toBe("Defend with Fireball (3/2)");
    expect(describeAction(catalog, attach, { nameOf })).toBe("Defend with Fireball (3/2) + item");
    expect(describeAction(catalog, attach)).toBe("Defend with Fireball (3/2) + item");
  });

  it("puts the item before the face-up marker on an attack commit, like the hand menu does", () => {
    const up: Action = { type: "COMMIT_ATTACK_CARD", player: "p1", card, attachItem: true, faceUp: true };
    expect(describeAction(catalog, up, { nameOf, attachItem: { label: "Sword", value: 2 } })).toBe(
      "Commit Fireball (3/2) + Sword (+2) · face up"
    );
    // A plain face-up commit is untouched.
    expect(describeAction(catalog, { type: "COMMIT_ATTACK_CARD", player: "p1", card, faceUp: true }, { nameOf })).toBe(
      "Commit Fireball (3/2) · face up"
    );
  });
});


describe("actionDock — soleAction (spacebar eligibility, issue #353)", () => {
  it("returns the sole action when only Maneuver is legal", () => {
    const maneuver: Action = { type: "MANEUVER", player: "p1" };
    expect(soleAction([maneuver], null)).toBe(maneuver);
  });

  it("returns DECLINE_DEFENSE even when FORFEIT is also legal", () => {
    // Defending with no defendable cards: DECLINE_DEFENSE is the only real option,
    // FORFEIT rides alongside but never counts toward the option total.
    const decline: Action = { type: "DECLINE_DEFENSE", player: "p1" };
    const forfeit: Action = { type: "FORFEIT", player: "p1" };
    expect(soleAction([decline, forfeit], null)).toBe(decline);
    expect(soleAction([forfeit, decline], null)).toBe(decline);
  });

  it("returns the sole action when only End maneuver is legal", () => {
    const end: Action = { type: "END_MANEUVER", player: "p1" };
    expect(soleAction([end], null)).toBe(end);
  });

  it("returns null with two or more dock options", () => {
    const legalActions: Action[] = [
      { type: "MANEUVER", player: "p1" },
      { type: "END_MANEUVER", player: "p1" },
    ];
    expect(soleAction(legalActions, null)).toBeNull();
  });

  it("returns null while a prompt is open even if one action is legal", () => {
    const maneuver: Action = { type: "MANEUVER", player: "p1" };
    expect(soleAction([maneuver], { kind: "something" })).toBeNull();
  });

  it("returns null when a board affordance sits alongside the dock action", () => {
    // MOVE_FIGHTER renders as a clickable space, not a dock button, so a state with
    // both a move and a maneuver is genuinely multi-option — spacebar stays inert.
    const legalActions: Action[] = [
      { type: "MOVE_FIGHTER", player: "p1", fighter: "king-kong/kong", path: ["s1", "s2"] },
      { type: "MANEUVER", player: "p1" },
    ];
    expect(soleAction(legalActions, null)).toBeNull();
  });

  it("returns null when the lone non-forfeit action is itself a board/prompt action", () => {
    // A single MOVE_FIGHTER is not a dock action — nothing for the sidebar button.
    const move: Action = { type: "MOVE_FIGHTER", player: "p1", fighter: "king-kong/kong", path: ["s1", "s2"] };
    expect(soleAction([move], null)).toBeNull();
    expect(soleAction([move, { type: "FORFEIT", player: "p1" }], null)).toBeNull();
  });

  it("returns null for an empty action list (spectating / not your turn)", () => {
    expect(soleAction([], null)).toBeNull();
    expect(soleAction([{ type: "FORFEIT", player: "p1" }], null)).toBeNull();
  });
});

describe("actionDock — boost labels (issue #514)", () => {
  const boostOf = (card: string): Action => ({ type: "BOOST_MOVE", player: "p1", card });

  it("leads with the boost value and names the card plainly", () => {
    // What a maneuvering player actually needs: how far does this card carry me.
    expect(describeAction(catalog, boostOf("king-taranis/fireball#1"), { nameOf })).toBe(
      "Boost +2 with Fireball"
    );
  });

  it("falls back to the discard wording when the card has no printed boost", () => {
    // Never "Boost +null": a boostless card keeps the original sentence.
    expect(describeAction(catalog, boostOf("king-taranis/war-drums#1"), { nameOf })).toBe(
      "Boost move (discard War Drums (scheme))"
    );
  });

  it("falls back for a card missing from the catalog entirely", () => {
    expect(describeAction(catalog, boostOf("king-taranis/unknown#1"), { nameOf })).toBe(
      "Boost move (discard unknown)"
    );
  });
});

describe("actionDock — dockRows ordering, dividers, hotkeys (issue #514)", () => {
  const maneuver: Action = { type: "MANEUVER", player: "p1" };
  const endManeuver: Action = { type: "END_MANEUVER", player: "p1" };
  const boostA: Action = { type: "BOOST_MOVE", player: "p1", card: "king-taranis/fireball#1" };
  const boostB: Action = { type: "BOOST_MOVE", player: "p1", card: "king-taranis/fireball#2" };
  const attackA: Action = {
    type: "DECLARE_ATTACK",
    player: "p1",
    attacker: "king-taranis/king",
    target: "king-kong/kong",
  };
  const attackB: Action = {
    type: "DECLARE_ATTACK",
    player: "p1",
    attacker: "king-taranis/raptor-1",
    target: "king-kong/kong",
  };
  const scheme: Action = { type: "SCHEME", player: "p1", card: "king-taranis/war-drums#1" };
  const useItem: Action = { type: "USE_SCHEME_ITEM", player: "p1", space: "s4" };

  it("puts End maneuver above the boost rows, with one divider between them", () => {
    // The maneuver sub-state: the server offers END_MANEUVER alongside every
    // boostable hand card, and the way OUT should never be buried in the list.
    const rows = dockRows([boostA, endManeuver, boostB]);
    expect(rows.map((r) => r.action)).toEqual([endManeuver, boostA, boostB]);
    expect(rows.map((r) => r.dividerBefore)).toEqual([false, true, false]);
  });

  it("puts attacks above schemes on the choose-action state, maneuver on top", () => {
    const rows = dockRows([scheme, attackA, maneuver, useItem, attackB]);
    expect(rows.map((r) => r.action)).toEqual([maneuver, attackA, attackB, scheme, useItem]);
    // One divider per group boundary: maneuver | attacks | schemes.
    expect(rows.map((r) => r.dividerBefore)).toEqual([false, true, false, true, false]);
  });

  it("numbers rows 1..N in RENDERED order, so the chip fires its own row", () => {
    const rows = dockRows([scheme, attackA, maneuver]);
    expect(rows.map((r) => [r.hotkey, r.action.type])).toEqual([
      [1, "MANEUVER"],
      [2, "DECLARE_ATTACK"],
      [3, "SCHEME"],
    ]);
  });

  it("leaves a lone row unnumbered — that case is the spacebar's (#353)", () => {
    expect(dockRows([maneuver])).toEqual([{ action: maneuver, hotkey: null, dividerBefore: false }]);
    expect(dockRows([])).toEqual([]);
  });

  it("stops handing out chips after the 9th row", () => {
    const many = Array.from({ length: 11 }, (_, i): Action => ({
      type: "SCHEME",
      player: "p1",
      card: `king-taranis/war-drums#${i}`,
    }));
    const rows = dockRows(many);
    expect(rows.map((r) => r.hotkey)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, null, null]);
  });

  it("keeps the server's order within a group and forwards actions unchanged", () => {
    // Stable within a band: same-name sidekick attacks stay in the order the
    // server enumerated them, which is what the #161 badge numbers follow.
    const rows = dockRows([attackB, attackA]);
    expect(rows.map((r) => r.action)).toEqual([attackB, attackA]);
    expect(rows[0].action).toBe(attackB); // same object reference — sendAction echoes it verbatim
  });

  it("drops nothing: an unrecognized dock action still renders, last", () => {
    const discard: Action = { type: "DISCARD_TO_LIMIT", player: "p1", card: "king-taranis/fireball#1" };
    const rows = dockRows([discard, maneuver]);
    expect(rows.map((r) => r.action)).toEqual([maneuver, discard]);
    expect(rows.map((r) => r.dividerBefore)).toEqual([false, true]);
  });
});

describe("actionDock — RELOCATE_FIGHTER (maneuver-origin relocation, engine #535)", () => {
  // The server offers ONE of these per candidate origin space, so it must never
  // surface as dock rows — it is a board affordance like MOVE_FIGHTER, and the
  // exact offered action is what the board click sends back.
  const relocate: Action = { type: "RELOCATE_FIGHTER", player: "p1", fighter: "jason/jason", space: "c3" };

  it("labels the origin pick after the shared space convention (uppercased id)", () => {
    const text = describeAction(catalog, relocate, { nameOf });
    expect(text.length).toBeGreaterThan(0); // never a blank dock/log label
    expect(text).toBe("Start maneuver from C3");
  });

  it("bands with the maneuver rows, not 'other'", () => {
    expect(dockGroup(relocate)).toBe("maneuver");
  });

  it("is a board affordance, not a dock row — the dock filter drops every origin variant", () => {
    expect(NON_DOCK_ACTION_TYPES).toContain("RELOCATE_FIGHTER");
    // Mirrors game.tsx `listActions`: the one filter standing between the
    // server's N enumerated origins and the dock's rows.
    const offers: Action[] = [
      relocate,
      { type: "RELOCATE_FIGHTER", player: "p1", fighter: "jason/jason", space: "d1" },
      { type: "RELOCATE_FIGHTER", player: "p1", fighter: "jason/jason", space: "e2" },
    ];
    expect(offers.filter((a) => !NON_DOCK_ACTION_TYPES.includes(a.type))).toEqual([]);
  });

  it("never arms the spacebar, even as the only non-forfeit action", () => {
    expect(soleAction([relocate], null)).toBeNull();
    expect(soleAction([relocate, { type: "FORFEIT", player: "p1" }], null)).toBeNull();
  });

  it("carries no card, so hand affordances never claim it", () => {
    expect(cardAffordances([relocate], "king-taranis/fireball#1")).toEqual([]);
  });
});

describe("actionDock — Malfurion shapeshift", () => {
  it("labels maneuver and Omen shapeshift actions distinctly and forwards them unchanged", () => {
    const nightElfShift: Action = { type: "SHAPESHIFT", player: "p1", form: "Human", via: "MANEUVER" };
    const maneuverShift: Action = { type: "SHAPESHIFT", player: "p1", form: "Bear", via: "MANEUVER" };
    const omenShift: Action = { type: "SHAPESHIFT", player: "p1", form: "Moonkin", via: "OMEN" };

    expect(describeAction(catalog, nightElfShift, { nameOf })).toBe("Shapeshift to Night Elf");
    expect(describeAction(catalog, maneuverShift, { nameOf })).toBe("Shapeshift to Bear");
    expect(describeAction(catalog, omenShift, { nameOf })).toBe("Omen: Shapeshift to Moonkin");
    expect(nightElfShift).toEqual({ type: "SHAPESHIFT", player: "p1", form: "Human", via: "MANEUVER" });
    expect(maneuverShift).toEqual({ type: "SHAPESHIFT", player: "p1", form: "Bear", via: "MANEUVER" });
    expect(omenShift).toEqual({ type: "SHAPESHIFT", player: "p1", form: "Moonkin", via: "OMEN" });
  });
});

// Protocol v41 (engine #1080, p2p #1693): a free activated hero ability —
// POMNI's Reward 2 / Reward 3, offered beside Maneuver / Scheme / Attack.
describe("actionDock — USE_ABILITY (free activated hero ability)", () => {
  const maneuver: Action = { type: "MANEUVER", player: "p1" };
  const scheme: Action = { type: "SCHEME", player: "p1", card: "king-taranis/war-drums#1" };
  const attack: Action = { type: "DECLARE_ATTACK", player: "p1", attacker: "p1/hero", target: "p2/hero" };
  const reward2: Action = { type: "USE_ABILITY", player: "p1", ability: "reward-2", label: "Reward 2", card: "pomni/reward-2" };
  const reward3: Action = { type: "USE_ABILITY", player: "p1", ability: "reward-3", label: "Reward 3", card: "pomni/reward-3" };
  const forfeit: Action = { type: "FORFEIT", player: "p1" };

  it("is labelled with the server's own label", () => {
    expect(describeAction(catalog, reward2)).toBe("Reward 2");
    expect(describeAction(catalog, reward3, { nameOf })).toBe("Reward 3");
  });

  it("a blank label still reads as something", () => {
    expect(describeAction(catalog, { ...reward2, label: "" } as Action)).toBe("Use ability");
  });

  it("is a dock row (not a board affordance, not filtered)", () => {
    expect(NON_DOCK_ACTION_TYPES).not.toContain("USE_ABILITY");
  });

  it("bands on its own, right after the three actions", () => {
    expect(dockGroup(reward2)).toBe("ability");
    // The server's order: actions, then abilities, then FORFEIT (filtered by the page).
    const rows = dockRows([maneuver, scheme, attack, reward2, reward3]);
    expect(rows.map((r) => r.action)).toEqual([maneuver, attack, scheme, reward2, reward3]);
    expect(rows.map((r) => r.dividerBefore)).toEqual([false, true, true, true, false]);
    expect(rows.map((r) => r.hotkey)).toEqual([1, 2, 3, 4, 5]);
  });

  it("hands the row the very object the server offered", () => {
    const rows = dockRows([maneuver, reward2]);
    expect(rows[1].action).toBe(reward2);
  });

  it("never becomes the spacebar's lone action while a real action is on offer", () => {
    expect(soleAction([maneuver, reward2, forfeit], null)).toBeNull();
  });
});

// The v40 client crashed its HUD on an action type it did not know: describeAction
// fell off the end of its switch and returned undefined (engine #1085, "Surprises").
describe("actionDock — an unknown action type is still a label (#1693)", () => {
  const future = { type: "CHANNEL_THE_VOID", player: "p1" } as unknown as Action;

  it("describeAction returns a readable string, never undefined", () => {
    expect(describeAction(catalog, future)).toBe("Channel the void");
    expect(describeAction(catalog, future, { nameOf })).toBe("Channel the void");
  });

  it("survives a malformed action too", () => {
    expect(describeAction(catalog, {} as unknown as Action)).toBe("Action");
    expect(describeAction(catalog, { type: "" } as unknown as Action)).toBe("Action");
    expect(unknownActionLabel({ type: 7 })).toBe("Action");
  });

  it("an unknown type lands in the 'other' band and still gets a row", () => {
    expect(dockGroup(future)).toBe("other");
    expect(dockRows([future]).map((r) => r.action)).toEqual([future]);
  });
});

// Issue #1738: the phone's hand drawer opens over a prompt that offers cards in
// your hand, so those cards must answer it.
describe("promptCardAffordances", () => {
  const prompt = { promptId: "p16", player: "p2" as const };
  const options = [
    { id: "keaton/deadpan#3", instance: "keaton/deadpan#3" },
    { id: "keaton/writer#1", instance: "keaton/writer#1" },
  ];

  it("gives an offered card one Choose that answers the prompt with its option", () => {
    expect(promptCardAffordances(prompt, "p2", options, "keaton/deadpan#3")).toEqual([
      {
        action: { type: "RESPOND_PROMPT", player: "p2", promptId: "p16", optionId: "keaton/deadpan#3" },
        label: "Choose",
      },
    ]);
  });

  it("numbers the entries when two options name the same card", () => {
    const twice = [
      { id: "a", instance: "keaton/deadpan#3" },
      { id: "b", instance: "keaton/deadpan#3" },
    ];
    expect(promptCardAffordances(prompt, "p2", twice, "keaton/deadpan#3").map((x) => x.label)).toEqual([
      "Choose 1",
      "Choose 2",
    ]);
  });

  it("gives a card the prompt does not offer nothing", () => {
    expect(promptCardAffordances(prompt, "p2", options, "keaton/stone-face#1")).toEqual([]);
  });

  it("gives nothing to a seat the prompt is not asking, or with no prompt", () => {
    expect(promptCardAffordances(prompt, "p1", options, "keaton/deadpan#3")).toEqual([]);
    expect(promptCardAffordances(null, "p2", options, "keaton/deadpan#3")).toEqual([]);
  });
});
