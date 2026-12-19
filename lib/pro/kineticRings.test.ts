import { kineticRingsPlacement, kineticRingsReleaseLine } from "./kineticRings";
import type { CardMeta, PlayerId, ViewPrompt } from "./protocol";

const catalog: Record<string, CardMeta> = {
  "harry-dresden/fuego": { title: "Fuego", type: "attack", value: 4, boost: 3 },
  "harry-dresden/forzare": { title: "Forzare", type: "attack", value: 3, boost: 2 },
  "harry-dresden/aparturum": { title: "Aparturum", type: "scheme", value: null, boost: null },
};
const hand = ["harry-dresden/forzare#1", "harry-dresden/fuego#2"];

const placement = (title: string, player: PlayerId = "p1"): Pick<ViewPrompt, "kind" | "player" | "options"> => ({
  kind: "YES_NO",
  player,
  options: [
    { id: "yes", label: `Place ${title} on Kinetic Rings` },
    { id: "no", label: `Keep ${title} in hand` },
  ],
});

describe("kineticRingsPlacement", () => {
  it("finds the drawn card in the hand by title and reads its BOOST", () => {
    expect(kineticRingsPlacement(placement("Fuego"), "p1", hand, catalog)).toEqual({
      instance: "harry-dresden/fuego#2",
      title: "Fuego",
      boost: 3,
    });
  });

  it("reports a card with no BOOST as null", () => {
    const p = kineticRingsPlacement(placement("Aparturum"), "p1", [...hand, "harry-dresden/aparturum#1"], catalog);
    expect(p?.boost).toBeNull();
  });

  it("is null for the other seat, another prompt kind, another label, or a card not in hand", () => {
    expect(kineticRingsPlacement(placement("Fuego", "p2"), "p1", hand, catalog)).toBeNull();
    expect(kineticRingsPlacement({ ...placement("Fuego"), kind: "CHOOSE_OPTION" }, "p1", hand, catalog)).toBeNull();
    expect(
      kineticRingsPlacement(
        { kind: "YES_NO", player: "p1", options: [{ id: "yes", label: "Place Fuego in your Training pile" }] },
        "p1",
        hand,
        catalog
      )
    ).toBeNull();
    expect(kineticRingsPlacement(placement("Fuego"), "p1", ["harry-dresden/forzare#1"], catalog)).toBeNull();
    expect(kineticRingsPlacement(null, "p1", hand, catalog)).toBeNull();
  });
});

describe("kineticRingsReleaseLine", () => {
  const offer = (label: string): Pick<ViewPrompt, "kind" | "options"> => ({
    kind: "CHOOSE_OPTION",
    options: [
      { id: "1", label },
      { id: "3", label: "Keep Kinetic Rings charged (you can release them on a later action, on your turn)" },
    ],
  });

  it("says the release offer is free", () => {
    expect(
      kineticRingsReleaseLine(
        offer("Discard Kinetic Rings: deal 1 damage to a fighter adjacent to Dresden, then move it up to 4 spaces")
      )
    ).toMatch(/^Free:/);
  });

  it("is null for other prompts", () => {
    expect(kineticRingsReleaseLine(offer("Discard Fuego"))).toBeNull();
    expect(kineticRingsReleaseLine(null)).toBeNull();
  });
});
