import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { computeDigest, normalizeType } from "../../scripts/lib/deckManifest";
import { EVERGREEN_MANIFEST } from "./evergreenManifest";
import { HERO_DECK_IDS, norm } from "./useProCardArt";
import {
  BOUNTY_PILES,
  counterChipsFor,
  fighterTokenCounterBadgeFor,
  HERO_STATE_COUNTERS,
  HERO_STATE_FLAGS,
} from "./heroStateFlags";
import { POPULAR_DECKS } from "../constants/top-decks";
import { PRO_ONLY_DECK_IDS } from "../evergreenDecks";

const DECKS_DIR = join(__dirname, "..", "..", "public", "evergreen-decks");

const readDeck = (deckId: string) =>
  JSON.parse(readFileSync(join(DECKS_DIR, `${deckId}.json`), "utf8"));

describe("evergreen deck rules lock", () => {
  it("matches the committed manifest digest for every evergreen deck", () => {
    for (const entry of EVERGREEN_MANIFEST) {
      const deck = readDeck(entry.deckId);
      expect(computeDigest(deck)).toBe(entry.digest);
    }
  });

  it("has a manifest entry for every hero <-> deck id present in HERO_DECK_IDS", () => {
    const manifestDeckIds = new Set(EVERGREEN_MANIFEST.map((e) => e.deckId));
    for (const deckId of Object.values(HERO_DECK_IDS)) {
      expect(manifestDeckIds.has(deckId)).toBe(true);
    }
  });

  it("does not change digest on a presentation-only edit (image/appearance/note)", () => {
    const entry = EVERGREEN_MANIFEST[0];
    const deck = readDeck(entry.deckId);
    const edited = JSON.parse(JSON.stringify(deck));
    edited.deck_data.appearance.cardbackUrl = "https://example.com/new-cardback.png";
    edited.deck_data.cards[0].imageUrl = "https://example.com/new-card-art.png";
    edited.note = "Completely different flavor text.";
    expect(computeDigest(edited)).toBe(computeDigest(deck));
  });

  it("changes digest on a rules-relevant edit (card value)", () => {
    const entry = EVERGREEN_MANIFEST[0];
    const deck = readDeck(entry.deckId);
    const edited = JSON.parse(JSON.stringify(deck));
    edited.deck_data.cards[0].value = (edited.deck_data.cards[0].value ?? 0) + 1;
    expect(computeDigest(edited)).not.toBe(computeDigest(deck));
  });

  // Baba Yaga's " Iron Teeth" begins with a NON-BREAKING SPACE (U+00A0) in
  // both the API snapshot and the engine's rules.ts (verbatim-title rule) —
  // art matching must still connect the two. JS trim() strips U+00A0, so
  // norm() lands both sides on the same key.
  it("norm() matches the NBSP-prefixed Iron Teeth snapshot title to the server title", () => {
    const deck = readDeck(HERO_DECK_IDS["baba-yaga"]);
    const snapshotTitle: string = deck.deck_data.cards
      .map((c: { title: string }) => c.title)
      .find((t: string) => t.includes("Iron Teeth"));
    expect(snapshotTitle.startsWith("\u00A0")).toBe(true); // the quirk is real, don't "fix" it
    expect(norm(snapshotTitle)).toBe(norm("\u00A0Iron Teeth")); // engine rules.ts title, verbatim
    expect(norm(snapshotTitle)).toBe("iron teeth");
  });
});

// ---------------------------------------------------------------------------
// Skull Kid's art is SELF-HOSTED and FULL-BLEED (issue #663). The faces are the
// club's finished card renders, mirrored off supabase — a broken path here means
// blank cards in play, and the deck must never fall back to the generated
// template, which cannot reproduce the author's frame.
// ---------------------------------------------------------------------------

describe("Skull Kid (zmGV) art is committed, local and full-bleed", () => {
  const deck = readDeck("zmGV");
  const cards = deck.deck_data.cards as {
    title: string;
    imageUrl: string;
    cardImage?: { url: string };
  }[];

  it("ships every card face as a file that actually exists in the repo", () => {
    expect(cards).toHaveLength(12);
    for (const card of cards) {
      expect(card.cardImage?.url).toBe(card.imageUrl); // full-bleed AND template path agree
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/zmGV\/[a-z0-9-]+\.webp$/);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
  });

  it("ships the cardback and the hero token portrait locally too", () => {
    for (const url of [
      deck.deck_data.appearance.cardbackUrl as string,
      deck.deck_data.hero.tokenImageUrl as string,
    ]) {
      expect(url).toMatch(/^\/evergreen-decks\/art\/zmGV\//);
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
  });

  it("leaves no remote asset URL anywhere in the shipped deck data", () => {
    // The evergreen promise: zero remote calls at runtime. The ONLY URL that may
    // survive is the attribution link, which is never fetched — and since #665
    // that link is the AUTHORS' the-unmatched.club page, not the unmatched.cards
    // mirror the rules text was converted from.
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\]+/g) ?? []).map((u) =>
      u.replace(/\\/g, "")
    );
    expect(urls).toEqual([
      "https://www.the-unmatched.club/c/heroes/skull-kid-the-legend-of-zelda.2748",
    ]);
  });

  it("keeps every verbatim title the art index is keyed on", () => {
    // norm() lowercases + trims and nothing else, so a "corrected" title here
    // silently unhooks that card's art. Casing and the missing "?" are load-bearing.
    const titles = cards.map((c) => c.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        "Your true Face",
        "Malevolence And Mischief",
        "You've met with a terrible fate, haven't you",
        "You're running out of time",
      ])
    );
    // one file per card, no two titles sharing a render
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(cards.length);
    expect(new Set(titles.map(norm)).size).toBe(cards.length);
  });
});

// ---------------------------------------------------------------------------
// Cecil Palmer's art is SELF-HOSTED and FULL-BLEED (issue #668), the same
// contract Skull Kid ships under. Two of his thirteen faces are separable only
// by reading them (Eternal Scout Badge / Interloper! are both DEFENCE 2/1 x2),
// so a title that drifts here silently swaps two cards rather than blanking one.
// ---------------------------------------------------------------------------

describe("Cecil Palmer (37z5) art is committed, local and full-bleed", () => {
  const deck = readDeck("37z5");
  const cards = deck.deck_data.cards as {
    title: string;
    type: string;
    value: number | null;
    boost: number;
    quantity: number;
    imageUrl: string;
    cardImage?: { url: string };
  }[];

  it("ships every card face as a file that actually exists in the repo", () => {
    expect(cards).toHaveLength(13);
    for (const card of cards) {
      expect(card.cardImage?.url).toBe(card.imageUrl); // full-bleed AND template path agree
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/37z5\/[a-z0-9-]+\.webp$/);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
  });

  it("ships the cardback and BOTH token portraits locally", () => {
    // The sidekick's portrait matters as much as the hero's here: Khoshekh is a
    // real fighter on the board, and Plastic bags is his card.
    for (const url of [
      deck.deck_data.appearance.cardbackUrl as string,
      deck.deck_data.hero.tokenImageUrl as string,
      deck.deck_data.sidekick.tokenImageUrl as string,
    ]) {
      expect(url).toMatch(/^\/evergreen-decks\/art\/37z5\//);
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
  });

  it("mirrors the hero card, the rule card and the cover alongside the faces", () => {
    // Not referenced by the snapshot, but part of "every image mirrored": the
    // deck must remain reproducible with the club offline.
    for (const file of ["hero-card.webp", "broadcast-tokens.webp", "cover.webp"]) {
      expect(existsSync(join(DECKS_DIR, "art", "37z5", file))).toBe(true);
    }
  });

  it("leaves no remote asset URL anywhere in the shipped deck data", () => {
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\]+/g) ?? []).map((u) =>
      u.replace(/\\/g, "")
    );
    expect(urls).toEqual(["https://www.the-unmatched.club/c/heroes/cecil-palmer.13514"]);
  });

  it("keeps every verbatim title the art index is keyed on", () => {
    const titles = cards.map((c) => c.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        "Good Night, Night Vale. Good Night.", // sentence-case "Night Vale.", the period included
        "No Dogs in the dog park", // capital D on Dogs, lowercase dog park
        "Here's something odd",
        "Glow Cloud (ALL HAIL)",
        "They do not exist and you should not know about them", // no comma; the club render prints one
      ])
    );
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(cards.length);
    expect(new Set(titles.map(norm)).size).toBe(cards.length);
  });

  it("keeps the ENGINE's trailing space on 'drink to forget ', and norm() forgives it", () => {
    // The engine rules.ts title ends in an ordinary space (U+0020); the 37z5 API
    // payload ends the same title in a NON-BREAKING space (U+00A0). This snapshot
    // follows the ENGINE, verbatim — and norm() trims both, so art resolution can
    // never depend on which of the two a future re-pull happens to bring back.
    const title = cards.map((c) => c.title).find((t) => t.startsWith("If you see something"))!;
    expect(title).toBe("If you see something, say nothing and drink to forget ");
    expect(title.endsWith("\u00A0")).toBe(false); // the payload's NBSP is NOT what shipped
    expect(norm(title)).toBe(norm("If you see something, say nothing and drink to forget\u00A0"));
  });

  it("pairs each of the two look-alike faces with the right render", () => {
    // Both are DEFENCE 2/1 x2; only the printed title separates them, and a
    // (type, value, boost, count) match would have swapped them silently.
    const bySlug = (slug: string) => cards.find((c) => c.imageUrl.endsWith(`/${slug}.webp`))!.title;
    expect(bySlug("eternal-scout-badge")).toBe("Eternal Scout Badge");
    expect(bySlug("interloper")).toBe("Interloper!");
    // The other trap: both VERSATILE 3/2, separable only by COUNT.
    const byTitle = (t: string) => cards.find((c) => c.title === t)!;
    expect(byTitle("Kill your double").quantity).toBe(3);
    expect(byTitle("Here's something odd").quantity).toBe(2);
  });

  it("totals 30 cards, the deck the engine converted", () => {
    expect(cards.reduce((n, c) => n + c.quantity, 0)).toBe(30);
  });
});

// ---------------------------------------------------------------------------
// Boba Fett (issue #671 ↔ engine #477) is the opposite art contract from Skull
// Kid and Cecil: NO card art at all. The author's deck hotlinks scraped
// third-party images across eight hosts, so every face renders from the
// GENERATED TEMPLATE until the deck-art pipeline ticket lands, and the only
// mirrored images are the author's cardback and a crop of it for the hero token.
// These pin the deck DATA, which is what the engine and the rules lock read.
// ---------------------------------------------------------------------------

describe("Boba Fett (boba-fett) deck data", () => {
  const deck = readDeck("boba-fett");
  type Card = {
    title: string;
    type: string;
    value: number | null;
    boost: number;
    quantity: number;
    basicText: string;
    imageUrl: string;
    cardImage?: { url: string };
  };
  const cards = deck.deck_data.cards as Card[];
  const extraCards = (deck.deck_data.extraCards ?? []) as Card[];

  it("is 14 unique / 30 total, the author's own count", () => {
    expect(cards).toHaveLength(14);
    expect(cards.reduce((n, c) => n + c.quantity, 0)).toBe(30);
    expect(new Set(cards.map((c) => norm(c.title))).size).toBe(14);
  });

  it("carries the four BOUNTY cards as singletons with no boost pip", () => {
    // Each bounty is quantity 1 and prints no boost — which is why each engine
    // pile holds 0 or 1 card, and why the nameplate pills read presence not count.
    const bounties = cards.filter((c) => /^bounty:/i.test(c.title));
    expect(bounties.map((c) => c.title)).toEqual([
      "Bounty: It's Just business",
      "Bounty: Supposed to pay me",
      "Bounty: No Good to me dead",
      "BOUNTY: Never unarmed",
    ]);
    for (const b of bounties) {
      expect(b.quantity).toBe(1);
      expect(b.boost).toBe(0);
    }
  });

  it("keeps the author's typos and casing — the art index is keyed on them", () => {
    // norm() lowercases + trims and nothing else. "Fixing" FiresPray, the lowercase
    // "business"/"dead", or the one shouted "BOUNTY:" would unhook that card's art
    // the day it lands, and diverge from the engine's verbatim titles.
    expect(cards.map((c) => c.title)).toEqual(
      expect.arrayContaining([
        "Slave I: FiresPray Strife", // Firespray, printed with a capital P
        "Bounty: It's Just business",
        "Bounty: No Good to me dead",
        "BOUNTY: Never unarmed", // the one uppercase prefix of the four
        "Daimyo of Mos Espa",
      ])
    );
  });

  it("prints each bounty band on its card, and drops the stray 'HA LOL'", () => {
    const bandOf = (title: string) =>
      cards.find((c) => norm(c.title) === norm(title))!.basicText;
    expect(bandOf("Bounty: It's Just business")).toBe("PAYMENT: Reveal the top card of your deck.");
    expect(bandOf("Bounty: Supposed to pay me")).toBe("INHIBITOR: You can't draw cards this turn.");
    expect(bandOf("Bounty: No Good to me dead")).toContain(
      "CARBONITE: Your hero cannot leave their space this turn."
    );
    expect(bandOf("BOUNTY: Never unarmed")).toBe("FLAMETHROWER: Deal 1 damage to 1 of your fighters.");
    // The club's structured JSON carries "HA LOL" in It's Just business' default
    // block; the author's own rendered image drops it, and so do we.
    expect(JSON.stringify(deck)).not.toContain("HA LOL");
    // PAYMENT follows the IMAGE ("Reveal"), which the author confirmed is canon —
    // not the stale JSON's "Discard the top card of your deck".
    expect(JSON.stringify(deck)).not.toContain("Discard the top card of your deck");
  });

  it("ships SEISMIC CHARGE as a linked card, OUTSIDE the deck", () => {
    // A printed attack 6 that *Slave I* names and the engine opens a real combat
    // with (engine #463). It is never drawn, so it must not be in `cards` — that
    // array is the deck, the pool, the stats and the rules-lock digest.
    expect(extraCards.map((c) => c.title)).toEqual(["Seismic Charge"]);
    expect(extraCards[0]).toMatchObject({ type: "attack", value: 6, quantity: 0 });
    expect(cards.some((c) => /seismic/i.test(c.title))).toBe(false);
    // The digest projects `cards` only, so a linked card can never move the lock.
    const withoutExtras = JSON.parse(JSON.stringify(deck));
    delete withoutExtras.deck_data.extraCards;
    expect(computeDigest(withoutExtras)).toBe(computeDigest(deck));
  });

  // LAB-ONLY ART. The faces are the author's own club renders, mirrored so the deck
  // can be seen and playtested locally; the illustrations inside them are scraped
  // third-party comic art and the deck-art pipeline must replace every one before
  // this hero leaves tier `lab`. What is pinned here is only that the wiring is
  // sound and entirely LOCAL — nothing about it is a precedent to copy.
  it("ships every card face as a file that actually exists in the repo", () => {
    for (const card of [...cards, ...extraCards]) {
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/boba-fett\/[a-z0-9-]+\.webp$/);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
  });

  it("draws thirteen faces FULL-BLEED and the Slave I pair through the template", () => {
    // *Slave I* is the one card with no usable club render — its preview hash 400s
    // after a late edit — so it falls back to the generated template with the
    // author's illustration in the art panel, and SEISMIC CHARGE (printed ON it,
    // never rendered separately) borrows the same illustration.
    const templated = ["Slave I: FiresPray Strife"];
    for (const card of cards) {
      if (templated.includes(card.title)) expect(card.cardImage).toBeUndefined();
      else expect(card.cardImage?.url).toBe(card.imageUrl);
    }
    expect(cards.filter((c) => c.cardImage)).toHaveLength(13);
    expect(extraCards[0].cardImage).toBeUndefined();
    expect(extraCards[0].imageUrl).toBe(
      cards.find((c) => c.title === "Slave I: FiresPray Strife")!.imageUrl
    );
  });

  it("gives every card its OWN face — no two share a render, bar the Slave I pair", () => {
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(cards.length);
  });

  it("mirrors the hero card and the BOUNTIES rule card alongside the faces", () => {
    for (const file of ["hero-card.webp", "bounties-rule-card.webp"]) {
      expect(existsSync(join(DECKS_DIR, "art", "boba-fett", file))).toBe(true);
    }
  });

  it("says in the deck note that the art is lab-only and must be replaced", () => {
    // The provenance has to travel WITH the data, not only in a code comment: this
    // deck must not graduate carrying scraped third-party illustrations.
    expect(deck.note).toContain("LAB-ONLY AND TEMPORARY");
    expect(deck.note).toContain("deck-art pipeline");
  });

  it("ships the cardback and the hero token locally, and no other remote URL", () => {
    for (const url of [
      deck.deck_data.appearance.cardbackUrl as string,
      deck.deck_data.hero.tokenImageUrl as string,
    ]) {
      expect(url).toMatch(/^\/evergreen-decks\/art\/boba-fett\//);
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
    // Fennec Shand has NO token art — her board token falls back to initials until
    // the deck-art ticket. Asserted so the omission reads as deliberate.
    expect(deck.deck_data.sidekick.tokenImageUrl).toBeUndefined();
    // The only remote URLs left are the attribution link and the same link quoted
    // in the provenance note — never fetched. Not one image host survives; the
    // author's imgur cardback is mirrored, and his eight card-art hosts are simply
    // absent (Pinterest thumbnails, a Bing image-search CDN, a Lucasfilm CDN).
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\ )]+/g) ?? []).map((u) =>
      u.replace(/\\/g, "")
    );
    expect([...new Set(urls)]).toEqual(["https://www.the-unmatched.club/c/heroes/boba-fett.7289"]);
  });

  it("matches the hero and sidekick the engine will serve", () => {
    expect(deck.deck_data.hero).toMatchObject({ hp: 14, move: 2, isRanged: true, name: "Boba Fett" });
    expect(deck.deck_data.sidekick).toMatchObject({
      hp: 8,
      quantity: 1,
      isRanged: true,
      name: "Fennec Shand",
    });
  });
});

/**
 * The snapshot vs the ENGINE (issue #671 ↔ engine #477, `boba-fett.rules.ts`
 * @c3fa75a). The rules-lock digest only ever compares the snapshot to ITSELF, so
 * nothing else in this repo would notice if the two drifted — and the engine repo
 * is private, so the file cannot be imported. The table below is therefore
 * transcribed from it, and this is the check that the two agree on every field the
 * engine actually enforces.
 *
 * Order is the engine's `BOBA_FETT_CARDS` order, which the snapshot follows.
 * `usableBy` maps to the snapshot's `characterName` (the club's banner name), and
 * the engine's `boost: null` — "this card prints no boost pip" — is `0` here,
 * because DeckImportCardType's `boost` is a number and the renderer draws the pip
 * on a truthy value, so 0 and null produce the same face.
 */
describe("Boba Fett snapshot agrees with boba-fett.rules.ts @c3fa75a", () => {
  const deck = readDeck("boba-fett");
  // [title, type, value, boost, quantity, characterName]
  const ENGINE: [string, string, number, number, number, string][] = [
    ["Slave I: FiresPray Strife", "scheme", 0, 4, 1, "Boba Fett"],
    ["Rule with Respect", "versatile", 3, 2, 3, "Fennec Shand"],
    ["Claiming the Bounty", "attack", 2, 2, 3, "Any"],
    ["Second Shot", "attack", 2, 3, 3, "Any"],
    ["Daimyo of Mos Espa", "versatile", 3, 3, 2, "Any"],
    ["Counter Strike", "versatile", 3, 2, 3, "Any"],
    ["Durasteel Armor", "defense", 0, 2, 3, "Boba Fett"],
    ["Master of the Hunt", "scheme", 0, 3, 2, "Boba Fett"],
    ["Bounty: It's Just business", "defense", 0, 0, 1, "Boba Fett"],
    ["Disintegration", "attack", 4, 4, 3, "Boba Fett"],
    ["Leap Away", "versatile", 4, 2, 3, "Any"],
    ["Bounty: Supposed to pay me", "versatile", 2, 0, 1, "Boba Fett"],
    ["Bounty: No Good to me dead", "scheme", 0, 0, 1, "Boba Fett"],
    ["BOUNTY: Never unarmed", "attack", 4, 0, 1, "Boba Fett"],
  ];

  it("matches every card's title, type, value, boost, quantity and character", () => {
    const cards = deck.deck_data.cards as {
      title: string;
      type: string;
      value: number;
      boost: number;
      quantity: number;
      characterName: string;
    }[];
    expect(cards).toHaveLength(ENGINE.length);
    cards.forEach((c, i) => {
      const [title, type, value, boost, quantity, characterName] = ENGINE[i];
      // normalizeType, because the snapshot spells it "defence" (the community-deck
      // convention the card-type ICON is keyed on) and the engine spells it "defense".
      expect([c.title, normalizeType(c.type), c.value, c.boost, c.quantity, c.characterName]).toEqual([
        title,
        type,
        value,
        boost,
        quantity,
        characterName,
      ]);
    });
  });

  it("matches SEISMIC CHARGE, the linked card outside the deck", () => {
    // Engine: id boba-fett/seismic-charge, attack 6, boost null, quantity 0,
    // usableBy HERO, blocks [] — "no rules text at all" is what the print has.
    const extra = deck.deck_data.extraCards as {
      title: string;
      type: string;
      value: number;
      boost: number;
      quantity: number;
      characterName: string;
    }[];
    expect(extra).toHaveLength(1);
    expect(extra[0]).toMatchObject({
      title: "Seismic Charge",
      type: "attack",
      value: 6,
      boost: 0,
      quantity: 0,
      characterName: "Boba Fett",
    });
    // The instance the engine mints is `<defId>#linked`, and art resolution keys on
    // norm(title) after splitting the id — so this title is the join, and a period
    // or a rename on either side would silently blank the combat face.
    expect(norm(extra[0].title)).toBe(norm("Seismic Charge"));
  });

  it("matches the hero and sidekick stat lines", () => {
    expect(deck.deck_data.hero).toMatchObject({ hp: 14, move: 2, isRanged: true });
    expect(deck.deck_data.sidekick).toMatchObject({
      name: "Fennec Shand",
      hp: 8,
      quantity: 1,
      isRanged: true,
    });
  });

  it("keeps the four bounty pile keys the engine names as the client contract", () => {
    // BOBA_BOUNTY_PILES in the rules file, in its order. The registry generates its
    // entries from this list, so a rename here is the whole of the client fix.
    expect(BOUNTY_PILES.map((b) => b.pile)).toEqual([
      "BOUNTY_PAYMENT",
      "BOUNTY_INHIBITOR",
      "BOUNTY_CARBONITE",
      "BOUNTY_FLAMETHROWER",
    ]);
    // The "Bounty:" prefix the engine filters on (the COLON is load-bearing —
    // "Claiming the Bounty" contains the word and is NOT a bounty card).
    const cards = deck.deck_data.cards as { title: string }[];
    expect(cards.filter((c) => norm(c.title).includes("bounty:"))).toHaveLength(4);
    expect(cards.filter((c) => norm(c.title).includes("bounty"))).toHaveLength(5);
  });
});

// ---------------------------------------------------------------------------
// Ellen Ripley — Aliens (issue #681 ↔ engine #494/#493). CLUB-ONLY: there is no
// unmatched.cards page for this deck at all, so the committed snapshot is the
// only source and nothing can be re-fetched to check it against. Two things
// therefore have to be pinned here — that the snapshot agrees with the engine
// field for field, and that not one image URL points off this repo.
// ---------------------------------------------------------------------------

describe("Ellen Ripley (ellen-ripley) deck data", () => {
  const deck = readDeck("ellen-ripley");
  type Card = {
    title: string;
    type: string;
    value: number | null;
    boost: number;
    quantity: number;
    characterName: string;
    imageUrl: string;
    cardImage?: { url: string };
  };
  const cards = deck.deck_data.cards as Card[];

  it("is 12 unique / 30 total — with FEINT at the author's corrected x2", () => {
    // The club record as published sums to 31 (FEINT x3) and the engine refuses
    // anything but 30. MrBrownieDL answered x2 in the Discord thread on
    // 2026-08-23; that correction is the ONLY divergence from the record, and it
    // is what makes this deck legal at all.
    expect(cards).toHaveLength(12);
    expect(cards.reduce((n, c) => n + c.quantity, 0)).toBe(30);
    expect(new Set(cards.map((c) => norm(c.title))).size).toBe(12);
    expect(cards.find((c) => c.title === "FEINT")!.quantity).toBe(2);
  });

  it("keeps the author's casing and punctuation — the art index is keyed on them", () => {
    // norm() lowercases + trims and nothing else. "Fixing" the mixed-case Pulse,
    // the asterisks or either exclamation mark would unhook that card's face and
    // diverge from the engine's verbatim titles at the same time.
    expect(cards.map((c) => c.title)).toEqual(
      expect.arrayContaining([
        "M41A Pulse RIFLE", // the one card that is not all-caps
        "MOMMY!",
        "GET AWAY FROM HER, YOU *****!", // five asterisks, as printed
        "AYE-FIRMATIVE",
      ])
    );
  });

  it("ships every card face as a LOCAL file that exists, drawn full-bleed", () => {
    // The author made real card renders, so every face is his own frame via
    // cardImage — this deck must never fall through to the generated template.
    for (const card of cards) {
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/ellen-ripley\/[a-z0-9-]+\.webp$/);
      expect(card.cardImage?.url).toBe(card.imageUrl);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(cards.length);
  });

  it("mirrors the hero card, the cardback and BOTH board tokens locally", () => {
    for (const file of ["hero-card.webp", "cardback.webp", "token-ellen-ripley.webp", "token-newt.webp"]) {
      expect(existsSync(join(DECKS_DIR, "art", "ellen-ripley", file))).toBe(true);
    }
    for (const url of [
      deck.deck_data.appearance.cardbackUrl as string,
      deck.deck_data.hero.tokenImageUrl as string,
      deck.deck_data.sidekick.tokenImageUrl as string,
    ]) {
      expect(url).toMatch(/^\/evergreen-decks\/art\/ellen-ripley\//);
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
  });

  it("leaves NO remote URL in the shipped data but the attribution link", () => {
    // The deck's images were published across i.imgur.com and the club's own
    // /drive/ store; every one is mirrored, so neither host may survive here.
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\ )]+/g) ?? []).map((u) =>
      u.replace(/\\/g, "")
    );
    expect([...new Set(urls)]).toEqual([
      "https://www.the-unmatched.club/c/heroes/ellen-ripley.2304",
    ]);
    expect(JSON.stringify(deck)).not.toContain("i.imgur.com");
    expect(deck.sourceUrl).toBe("https://www.the-unmatched.club/c/heroes/ellen-ripley.2304");
    expect(deck.user).toBe("MrBrownieDL");
  });

  it("carries no rule cards and no extra characters", () => {
    // Stated rather than assumed: the hero ability is the whole of the deck's
    // special text, and the engine registers no counters, flags or piles either.
    expect(deck.deck_data.ruleCards ?? []).toEqual([]);
    expect(deck.deck_data.extraCards).toBeUndefined();
    expect(deck.deck_data.extraCharacters).toBeUndefined();
  });
});

/**
 * The snapshot vs the ENGINE (issue #681 ↔ engine #494, `ellen-ripley.rules.ts`
 * @ee9c276). The rules-lock digest only ever compares the snapshot to ITSELF and
 * the engine repo is private, so the table below is transcribed from that file and
 * this is the check that the two agree on every field the engine enforces.
 *
 * Order is the engine's `ELLEN_RIPLEY_CARDS` order, which the snapshot follows.
 * `usableBy` maps to `characterName` (the club's banner name): HERO → "Ellen
 * Ripley", SIDEKICK → "Newt", ANY → "Any". ONE row is newer than the @ee9c276 pin:
 * "M41A Pulse RIFLE" was `usableBy: ANY` there, which let Newt attack with Ripley's
 * rifle — a data-entry error in the club export (the author's own card art prints
 * RIPLEY, confirmed on Discord 2026-08-26). Engine #515 fixes it to HERO and this
 * client's issue #714 fixes the banner. The engine spells the two defence cards
 * "defense"; the snapshot uses the community-deck "defence" the card-type icon is
 * keyed on, and the digest normalizes the difference (see `normalizeType`).
 */
describe("Ellen Ripley snapshot agrees with ellen-ripley.rules.ts @ee9c276", () => {
  const deck = readDeck("ellen-ripley");
  // [title, type, value, boost, quantity, characterName]
  const ENGINE: [string, string, number, number, number, string][] = [
    ["P-5000 POWER LOADER", "attack", 3, 3, 2, "Ellen Ripley"],
    ["MOTION TRACKER", "defense", 2, 2, 3, "Any"],
    ["MOMMY!", "scheme", 0, 2, 2, "Newt"],
    ["SKIRMISH", "versatile", 4, 1, 3, "Any"],
    ["REGROUP", "versatile", 1, 2, 3, "Any"],
    ["AYE-FIRMATIVE", "versatile", 3, 2, 3, "Any"],
    ["FEINT", "versatile", 2, 3, 2, "Any"],
    ["M41A GRENADE LAUNCHER", "scheme", 0, 3, 2, "Ellen Ripley"],
    ["GET BEHIND ME", "defense", 2, 3, 3, "Any"],
    ["RESOURCEFUL", "attack", 2, 1, 2, "Newt"],
    ["M41A Pulse RIFLE", "attack", 2, 2, 3, "Ellen Ripley"], // engine #515: usableBy ANY -> HERO
    ["GET AWAY FROM HER, YOU *****!", "attack", 4, 3, 2, "Ellen Ripley"],
  ];

  it("matches the engine card for card, in the engine's own order", () => {
    const cards = deck.deck_data.cards as {
      title: string;
      type: string;
      value: number | null;
      boost: number;
      quantity: number;
      characterName: string;
    }[];
    expect(cards).toHaveLength(ENGINE.length);
    cards.forEach((card, i) => {
      const [title, type, value, boost, quantity, characterName] = ENGINE[i];
      expect(card.title).toBe(title);
      expect(normalizeType(card.type)).toBe(normalizeType(type));
      expect(card.value ?? 0).toBe(value);
      expect(card.boost).toBe(boost);
      expect(card.quantity).toBe(quantity);
      expect(card.characterName).toBe(characterName);
    });
  });

  it("matches the hero and sidekick stat lines", () => {
    expect(deck.deck_data.hero).toMatchObject({
      hp: 14,
      move: 2,
      isRanged: true, // reach: 'RANGED'
      name: "Ellen Ripley",
    });
    expect(deck.deck_data.sidekick).toMatchObject({
      name: "Newt",
      hp: 7,
      quantity: 1,
      isRanged: false, // reach: 'MELEE'
    });
  });

  it("prints both clauses of SURROGATE MOTHER, in the printed order", () => {
    // The order is rules-relevant on the second clause: discard FIRST, then the 2
    // damage — which can defeat Ripley herself.
    const ability = deck.deck_data.hero.specialAbility as string;
    expect(ability).toContain("SURROGATE MOTHER");
    expect(ability).toContain("if Newt is adjacent to an opposing fighter, gain 1 action");
    expect(ability.indexOf("discard 2 cards")).toBeLessThan(ability.indexOf("2 damage to Ripley"));
  });

  it("prints the two clauses the client has to render prompts for", () => {
    const textOf = (title: string) => {
      const c = (deck.deck_data.cards as { title: string; immediateText: string; basicText: string }[]).find(
        (x) => x.title === title
      )!;
      return `${c.immediateText} ${c.basicText}`;
    };
    // *GET BEHIND ME* — the v34 substitution, offered as an `optional` prompt.
    expect(textOf("GET BEHIND ME")).toContain("the other fighter is now the defender");
    // *MOMMY!* — the chooseOne the engine opens with the two printed options.
    expect(textOf("MOMMY!")).toContain("Newt and Ripley each recover 1 health");
    expect(textOf("MOMMY!")).toContain("Ripley recovers 2 health");
  });
});

// ---------------------------------------------------------------------------
// Appa + Momo (issue #737 ↔ engine #522/#525). unmatched.cards deck jw9q by
// JBentz — a deck that DOES have a public page, so the payload is fetchable and
// the snapshot could in principle be re-derived from it. It deliberately is not,
// in three places: the author's own printed card renders (the 14-PNG set he
// posted to Discord on 2026-08-23) overrule the payload wherever the two
// disagree (Dean's ruling, 2026-09-02), and the payload's own imageUrl fields
// are uncredited third-party hotlinks that must never ship.
// ---------------------------------------------------------------------------

describe("Appa + Momo (jw9q) deck data", () => {
  const deck = readDeck("jw9q");
  type Card = {
    title: string;
    type: string;
    value: number | null;
    boost: number;
    quantity: number;
    characterName: string;
    imageUrl: string;
    cardImage?: { url: string };
    basicText: string;
    duringText: string | null;
  };
  const cards = deck.deck_data.cards as Card[];
  const byTitle = (t: string) => cards.find((c) => c.title === t)!;

  it("is 12 unique / 30 total", () => {
    expect(cards).toHaveLength(12);
    expect(cards.reduce((n, c) => n + c.quantity, 0)).toBe(30);
    expect(new Set(cards.map((c) => norm(c.title))).size).toBe(12);
  });

  it("keeps the printed titles verbatim — the art index is keyed on them", () => {
    // norm() lowercases + trims and nothing else. "PLay Fighting" keeps the
    // payload's capital L (the card is set in all caps, so it neither confirms
    // nor denies it) and "Yip Yip!" keeps its exclamation mark. Fixing either
    // unhooks that card's face AND diverges from the engine's verbatim CardDef.
    expect(cards.map((c) => c.title)).toEqual(
      expect.arrayContaining(["PLay Fighting", "Yip Yip!", "The Last Sky Bison"]),
    );
  });

  it("takes the CARD over the payload wherever the two disagree", () => {
    // The three rule-level differences the 14-PNG audit found. All three are
    // being matched on the engine side in PR #524; if any is reverted here the
    // snapshot and the rules.ts stop describing the same deck.
    expect(byTitle("The Last Sky Bison")).toBeDefined(); // payload said "Sky Bison"
    expect(cards.find((c) => c.title === "Sky Bison")).toBeUndefined();
    // payload: "...with a friendly fighter" — the card counts ANY fighter.
    expect(byTitle("Team Avatar").basicText).toContain("shares a space with another fighter");
    // payload: "...with your fighterS" — the card is singular: ONE of your
    // fighters must cover every zone the opposing fighter is in.
    expect(byTitle("Air Nomads").duringText).toContain("shares all their zones with your fighter,");
    expect(deck.deck_data.hero.specialAbility).toContain("THE FIRST AIRBENDER");
  });

  it("ships every card face as a LOCAL file that exists, drawn full-bleed", () => {
    // The author made real card renders, so every face is his own frame via
    // cardImage — this deck must never fall through to the generated template,
    // and must never be routed to the art-generation pipeline.
    for (const card of cards) {
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/appa\/[a-z0-9-]+\.webp$/);
      expect(card.cardImage?.url).toBe(card.imageUrl);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(cards.length);
  });

  it("mirrors the cardback and the hero card locally", () => {
    for (const file of ["cardback.webp", "hero-card.webp"]) {
      expect(existsSync(join(DECKS_DIR, "art", "appa", file))).toBe(true);
    }
    const cardback = deck.deck_data.appearance.cardbackUrl as string;
    expect(cardback).toBe("/evergreen-decks/art/appa/cardback.webp");
    expect(existsSync(join(DECKS_DIR, "..", cardback.replace(/^\//, "")))).toBe(true);
  });

  it("ships BOTH board token portraits locally", () => {
    // Without these the board falls back to the "APP"/"MOM" initials and the
    // promo's cold open flips the cardback onto a blank card (#739). Both are
    // crops of the author's own PNGs — never generated, never hotlinked.
    expect(deck.deck_data.hero.tokenImageUrl).toBe("/evergreen-decks/art/appa/token-appa.webp");
    expect(deck.deck_data.sidekick.tokenImageUrl).toBe("/evergreen-decks/art/appa/token-momo.webp");
    for (const url of [
      deck.deck_data.hero.tokenImageUrl as string,
      deck.deck_data.sidekick.tokenImageUrl as string,
    ]) {
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
  });

  it("leaves NO remote URL in the shipped data but the attribution link", () => {
    // Every payload imageUrl pointed at a hotlinked third-party image (gstatic,
    // pinimg, fbcdn, a school newspaper). Not one may survive here.
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\ )]+/g) ?? []).map((u) =>
      u.replace(/\\/g, ""),
    );
    expect([...new Set(urls)]).toEqual(["https://unmatched.cards/decks/jw9q"]);
    expect(deck.user).toBe("JBentz");
  });

  it("carries the hero and sidekick stats the character card prints", () => {
    expect(deck.deck_data.hero).toMatchObject({ hp: 14, move: 2, isRanged: false, name: "Appa" });
    expect(deck.deck_data.sidekick).toMatchObject({ hp: 6, quantity: 1, name: "Momo" });
    // Appa's LARGE size, his reach and Momo's move 4 are HeroDef/sidekick fields
    // on the SERVER — the snapshot carries them only as ability prose.
    expect(deck.deck_data.hero.specialAbility).toContain("large fighter");
    expect(deck.deck_data.hero.specialAbility).toContain("move value is 4");
  });

  it("carries no rule cards and no extra characters", () => {
    expect(deck.deck_data.ruleCards ?? []).toEqual([]);
    expect(deck.deck_data.extraCharacters ?? []).toEqual([]);
    expect(deck.deck_data.extraCards).toBeUndefined();
  });

  it("declares NO public hero state — the engine registers none", () => {
    // Stated rather than assumed (the Cairne RAGE lesson: a counter with no
    // registry row ships invisible). appa.rules.ts @b7ab6ca uses only
    // if / optional / dealDamage / bindFighter / move / modifyValue / chooseOne —
    // no setCounter, no flags, no piles. If that ever changes, this test is the
    // reminder that heroStateFlags.ts needs a row on BOTH surfaces.
    expect(HERO_STATE_FLAGS.filter((e) => e.heroes.includes("appa"))).toEqual([]);
    expect(HERO_STATE_COUNTERS.filter((e) => e.heroes.includes("appa"))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Jason Voorhees (issue #762). unmatched.cards deck DOPE by Hubaris — a deck
// with a public page, like jw9q above, and likewise NOT re-derived from it:
// all 13 faces, the cardback and the hero-card are the author's own finished
// renders, published via Calton White's the-unmatched.club deck 13452 and
// mirrored into public/evergreen-decks/art/DOPE (upstream they are i.ibb.co
// hotlinks that must never ship). The two scheme faces (FURIOUS ZEAL, GRIM
// OMEN) landed in a later club update at 464×640 and are committed upscaled
// to the same 1116-wide webp as the other eleven. Attribution stays the
// unmatched.cards DOPE page — no `sourceUrl`, the club is the art source only.
// ---------------------------------------------------------------------------

describe("Jason Voorhees (DOPE) deck data", () => {
  const deck = readDeck("DOPE");
  type Card = {
    title: string;
    imageUrl: string;
    cardImage?: { url: string };
  };
  const cards = deck.deck_data.cards as Card[];

  it("is 13 unique faces — all 13 now have the author's finished renders", () => {
    // The two schemes (FURIOUS ZEAL, GRIM OMEN) were template-only until
    // Calton published their renders; if a face ever regresses to template
    // art its imageUrl/cardImage assertions below fail first.
    expect(cards).toHaveLength(13);
    expect(new Set(cards.map((c) => c.title))).toEqual(
      new Set([
        "UNSTOPPABLE", "JASON LIVES", "KILLER", "SAVAGERY", "BRUTALITY",
        "AMBUSH", "TERRORIZE", "CORNERED", "HUNT", "FEROCITY", "TROPHY",
        "FURIOUS ZEAL", "GRIM OMEN",
      ]),
    );
  });

  it("ships every card face as a LOCAL file that exists, drawn full-bleed", () => {
    for (const card of cards) {
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/DOPE\/[a-z0-9-]+\.webp$/);
      expect(card.cardImage?.url).toBe(card.imageUrl);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(cards.length);
  });

  it("mirrors the cardback and the hero card locally", () => {
    for (const file of ["cardback.webp", "hero-card.webp"]) {
      expect(existsSync(join(DECKS_DIR, "art", "DOPE", file))).toBe(true);
    }
    // appearance.cardbackUrl feeds the SNAPSHOT consumers (PoolFns backfills
    // each card's cardBackUrl from it; Bag and Connect read it too) — without
    // it the board renders the house back face-down. The tile's separate
    // cardbackUrl lives in lib/constants/top-decks.ts.
    const cardback = deck.deck_data.appearance.cardbackUrl as string;
    expect(cardback).toBe("/evergreen-decks/art/DOPE/cardback.webp");
    expect(existsSync(join(DECKS_DIR, "..", cardback.replace(/^\//, "")))).toBe(true);
  });

  it("ships the board token portrait locally", () => {
    const token = deck.deck_data.hero.tokenImageUrl as string;
    expect(token).toBe("/evergreen-decks/art/DOPE/token-jason-voorhees.webp");
    expect(existsSync(join(DECKS_DIR, "..", token.replace(/^\//, "")))).toBe(true);
  });

  it("leaves NO remote image URL and only the note's provenance links remote", () => {
    // Every shipped image field is asserted local above; this set-equality is
    // the tripwire for any future edit: the ONLY https URLs allowed anywhere
    // in the payload are the snapshot note's provenance/attribution links
    // (the original deck page and its siblings, the author's drive folder,
    // and the-unmatched.club art source — i.ibb.co is mentioned as bare text
    // only and must never appear as a URL).
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\ )]+/g) ?? []).map((u) =>
      u.replace(/\\/g, ""),
    );
    expect([...new Set(urls)].sort()).toEqual(
      [
        "https://drive.google.com/drive/folders/1hMfd1o1Eab6ZK195024Cldi3LdyKeEjN",
        "https://unmatched.cards/decks/6G31/versions/d_d1hG1B",
        "https://unmatched.cards/decks/Den8/versions/N_dmI_n6",
        "https://unmatched.cards/decks/DOPE",
        "https://unmatched.cards/decks/DOPE/versions/_yGrHv7J",
        "https://unmatched.cards/decks/RnYZ/versions/e-GhOj2",
        "https://unmatched.cards/decks/kdJK/versions/WX5xaOK4",
        "https://www.the-unmatched.club/c/heroes/jason-voorhees.13452",
      ].sort(),
    );
    expect(deck.user).toBe("Hubaris");
    expect(deck.sourceUrl).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Leon S. Kennedy (issue #780 ↔ engine #566). unmatched.cards deck NQ5XP by
// Grovelsey — the Resident Evil 4 deck with the Merchant shop. PAIRED with the
// engine's `feature/leon` branch: the rules file was NOT yet on that branch
// when this landed (#566 in progress), so the ENGINE table below is the engine's
// Gate-0 draft, field for field, and must be re-verified against
// leon-s-kennedy.rules.ts at the pair merge (like the Boba/Ripley tables, but
// against the draft until then). FROZEN by the author after the lab playtest
// (issue #808 ↔ engine #579, 2026-09-13): HandCannon → *LE5 - submachine Gun*
// (2/1 with an UNLOAD! second attack), Shop - Red 9 Handgun → *Shop - BlackTail
// Handgun*. FINAL art: the author's own illustrations from their
// the-unmatched.club deck (hero 14131) replace the #784 interim mirror —
// plain illustrations the template draws INSIDE the card frame, mirrored into
// public/evergreen-decks/art/NQ5XP per the #446 self-hosting rule and wired as
// imageUrl ONLY (never cardImage).
// ---------------------------------------------------------------------------

describe("Leon S. Kennedy (NQ5XP) deck data", () => {
  const deck = readDeck("NQ5XP");
  type Card = {
    title: string;
    type: string;
    value: number | null;
    boost: number;
    quantity: number;
    basicText: string;
    imageUrl: string;
    cardImage?: { url: string };
  };
  const cards = deck.deck_data.cards as Card[];
  const shopCards = () => cards.filter((c) => /^shop - /i.test(c.title));
  const drawable = () => cards.filter((c) => !/^shop - /i.test(c.title));

  it("is 15 unique / 34 total — 30 DRAWABLE + the 4-card Merchant stock", () => {
    // 34 is CORRECT and does not violate the 30-card deck rule: the four
    // `Shop - …` cards begin the game OUTSIDE the draw deck (engine
    // `startsInPile:'SHOP'`, DSL v0.75.0) — the Merchant's opening stock. There
    // is no global deck-size assertion anywhere in this repo (deck-manifest.mjs
    // verify checks only the rules lock; the `toBe(30)` tests on the decks above
    // are per-deck), so nothing else had to change to accept it — but this test
    // pins the split so the 34 can never be misread as a bloated draw deck.
    expect(cards).toHaveLength(15);
    expect(cards.reduce((n, c) => n + c.quantity, 0)).toBe(34);
    expect(shopCards().reduce((n, c) => n + c.quantity, 0)).toBe(4);
    expect(drawable().reduce((n, c) => n + c.quantity, 0)).toBe(30);
  });

  it("carries the four SHOP cards as singletons outside the drawable deck", () => {
    expect(shopCards().map((c) => c.title)).toEqual([
      "shop - rocket Launcher", // the lowercase `shop - ` is the print, not a typo
      "Shop - Tactical vest",
      "Shop - BlackTail Handgun", // frozen #808 (was Shop - Red 9 Handgun)
      "Shop - Attache case", // no accent, unlike the rule card's "Attaché Case"
    ]);
    for (const s of shopCards()) expect(s.quantity).toBe(1);
    // the draw deck itself never contains a shop card, by construction
    expect(drawable().some((c) => /^shop - /i.test(c.title))).toBe(false);
  });

  it("keeps the verbatim titles the art index is keyed on", () => {
    // norm() lowercases + trims and nothing else. The lowercase `shop - rocket
    // Launcher`, the lowercase `Staggering shot`, the lowercase `submachine` in
    // `LE5 - submachine Gun`, the camel-case `BlackTail` and the accent-less
    // `Attache case` are the payload's/engine's print — "fixing" any of them
    // unhooks that card's face.
    expect(cards.map((c) => c.title)).toEqual(
      expect.arrayContaining([
        "shop - rocket Launcher",
        "Shop - Attache case",
        "Shop - BlackTail Handgun",
        "Staggering shot",
        "LE5 - submachine Gun",
        "Treasure Hunting",
        "Pointless Backflip",
      ])
    );
  });

  it("carries the author's frozen titles, not the pre-playtest ones (#808)", () => {
    const titles = cards.map((c) => c.title);
    expect(titles).not.toContain("HandCannon");
    expect(titles).not.toContain("Shop - Red 9 Handgun");
    const le5 = deck.deck_data.cards.find((c: Card) => c.title === "LE5 - submachine Gun");
    expect(le5).toMatchObject({ type: "attack", value: 2, boost: 1, quantity: 2 });
    expect(le5.afterText).toBe(
      "UNLOAD! Make a second attack of value 2 against the opposing fighter. This attack may not be defended. It may only ever add 1 Treasure."
    );
  });

  it("keeps the Merchant rule card, which prints the shop menu the hero prompts", () => {
    // Six purchasable items (Ammo restock is a service, not a card) + "Leave the
    // Merchant" is the 7-option CHOOSE_OPTION the engine opens post-action.
    const rule = (deck.deck_data.ruleCards ?? []) as { title: string; content: string }[];
    expect(rule).toHaveLength(1);
    expect(rule[0].title).toBe("The Merchant");
    expect(rule[0].content).toContain("All shop cards start outside your deck");
    expect(rule[0].content).toContain("8 cost: Rocket Launcher");
  });

  it("ships all 15 faces as finished full-card renders (cardImage), mirrored locally", () => {
    // Final art (issue #808): the author's own illustrations from their
    // the-unmatched.club deck, mirrored into public/evergreen-decks/art/NQ5XP
    // per the #446 self-hosting rule. Re-arted in #1426 with the finished
    // full-card renders, so every face is full-bleed (cardImage === imageUrl).
    for (const card of cards) {
      expect(card.cardImage?.url).toBe(card.imageUrl);
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/NQ5XP\/[a-z0-9-]+\.webp$/);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
    // every face is a DISTINCT local file
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(15);
    // the art files are keyed by the FROZEN titles; the pre-playtest files are gone
    expect(cards.find((c) => c.title === "LE5 - submachine Gun")!.imageUrl).toBe(
      "/evergreen-decks/art/NQ5XP/le5-submachine-gun.webp"
    );
    expect(cards.find((c) => c.title === "Shop - BlackTail Handgun")!.imageUrl).toBe(
      "/evergreen-decks/art/NQ5XP/shop-blacktail-handgun.webp"
    );
    for (const retired of ["handcannon.webp", "shop-red-9-handgun.webp"]) {
      expect(existsSync(join(DECKS_DIR, "art", "NQ5XP", retired))).toBe(false);
    }
  });

  it("mirrors the cardback locally on the snapshot surface", () => {
    // appearance.cardbackUrl feeds the SNAPSHOT consumers (PoolFns backfills
    // each card's cardBackUrl from it; Bag and Connect read it too); the tile's
    // separate cardbackUrl lives in lib/constants/top-decks.ts.
    const cardback = deck.deck_data.appearance.cardbackUrl as string;
    expect(cardback).toBe("/evergreen-decks/art/NQ5XP/cardback.webp");
    expect(existsSync(join(DECKS_DIR, "..", cardback.replace(/^\//, "")))).toBe(true);
  });

  it("ships the board token portrait locally — a square crop of the cardback", () => {
    // The author's final cardback features Leon's face, so the 512×512 token is
    // its square crop on his face, framed just BELOW centre so the dead-centre
    // initials label sits on his hair rather than his eyes.
    const token = deck.deck_data.hero.tokenImageUrl as string;
    expect(token).toBe("/evergreen-decks/art/NQ5XP/token-leon-s-kennedy.webp");
    expect(existsSync(join(DECKS_DIR, "..", token.replace(/^\//, "")))).toBe(true);
  });

  it("says the art is final and the author's in the note, so the provenance travels with the data", () => {
    expect(deck.note).toContain("FINAL");
    expect(deck.note).toContain("Grovelsey");
    expect(deck.note).toContain("the-unmatched.club");
    expect(deck.note).toContain("LE5 - submachine Gun");
    expect(deck.note).toContain("Shop - BlackTail Handgun");
    expect(deck.note).not.toContain("INTERIM");
  });

  it("leaves NO remote URL anywhere in the shipped data", () => {
    // Stricter than the neighbours (which keep an attribution link): the tile's
    // `sourceUrl` in POPULAR_DECKS carries the club credit, so the snapshot
    // itself carries no https URL at all.
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\ )]+/g) ?? []).map((u) =>
      u.replace(/\\/g, "")
    );
    expect(urls).toEqual([]);
  });

  it("wires the tile surface: local cardback, club credit, author Grovelsey", () => {
    const tile = POPULAR_DECKS.find((d) => d.id === "NQ5XP")!;
    expect(tile.author).toBe("Grovelsey");
    expect(tile.cardbackUrl).toBe(deck.deck_data.appearance.cardbackUrl);
    expect(existsSync(join(DECKS_DIR, "..", tile.cardbackUrl!.replace(/^\//, "")))).toBe(true);
    // the author's own club publication is the canonical source (#665 rule)
    expect(tile.sourceUrl).toBe("https://www.the-unmatched.club/c/heroes/leon-s-kennedy.14131");
    // no remote IMAGE URL on the tile — the only https string is the page credit
    const remoteImages = Object.values(tile).filter(
      (v) => typeof v === "string" && /^https?:/.test(v) && v !== tile.sourceUrl
    );
    expect(remoteImages).toEqual([]);
  });

  it("matches the hero and sidekick stat lines — solo, ranged, no sidekick fighter", () => {
    expect(deck.deck_data.hero).toMatchObject({ hp: 14, move: 2, isRanged: true, name: "Leon S. Kennedy" });
    // The importer's quantity-0 sidekick is the "no sidekick" encoding — no
    // phantom fighter may spawn from it (hp null, quantity 0).
    expect(deck.deck_data.sidekick).toMatchObject({ name: "Sidekick", hp: null, quantity: 0 });
    expect(deck.deck_data.extraCards).toBeUndefined();
  });
});

/**
 * The snapshot vs the ENGINE (issue #780 ↔ engine #566; frozen by #808 ↔ engine
 * #579). Re-verified field for field against leon-s-kennedy.rules.ts at the
 * engine merge 06a7e71 (PR #580) — the manifest's rulesVerified commit. Order is
 * the rules file's card order, which the snapshot follows. The engine spells the
 * two defence cards "defense"; the snapshot uses the community-deck "defence"
 * and the digest normalizes the difference (`normalizeType`).
 */
describe("Leon S. Kennedy snapshot agrees with the engine's Gate-0 draft (pending #566)", () => {
  const deck = readDeck("NQ5XP");
  // [title, type, value, boost, quantity, shop?]
  const ENGINE: [string, string, number | null, number, number, boolean][] = [
    ["shop - rocket Launcher", "attack", 6, 0, 1, true],
    ["Shop - Tactical vest", "scheme", null, 0, 1, true],
    ["Shop - BlackTail Handgun", "scheme", null, 0, 1, true],
    ["Shop - Attache case", "scheme", null, 0, 1, true],
    ["Parry", "defence", 2, 2, 3, false],
    ["Snark", "versatile", 3, 2, 3, false],
    ["Pointless Backflip", "defence", 4, 2, 2, false],
    ["Treasure Hunting", "scheme", null, 2, 3, false],
    ["Piercing Shot", "attack", 2, 2, 3, false],
    ["Suplex", "attack", 4, 2, 2, false],
    ["Roundhouse Kick", "versatile", 2, 3, 3, false],
    ["Takedown", "versatile", 3, 3, 2, false],
    ["Riot Gun", "versatile", 3, 2, 3, false],
    ["LE5 - submachine Gun", "attack", 2, 1, 2, false], // frozen #808 ↔ engine #579 (was HandCannon 4/1)
    ["Staggering shot", "attack", 1, 1, 4, false],
  ];

  it("matches every card's title, type, value, boost and quantity, in the draft's order", () => {
    const cards = deck.deck_data.cards as {
      title: string;
      type: string;
      value: number | null;
      boost: number;
      quantity: number;
    }[];
    expect(cards).toHaveLength(ENGINE.length);
    cards.forEach((card, i) => {
      const [title, type, value, boost, quantity] = ENGINE[i];
      expect(card.title).toBe(title);
      expect(normalizeType(card.type)).toBe(normalizeType(type));
      expect(card.value).toBe(value);
      expect(card.boost).toBe(boost);
      expect(card.quantity).toBe(quantity);
    });
  });

  it("matches the hero and sidekick stat lines", () => {
    expect(deck.deck_data.hero).toMatchObject({
      hp: 14,
      move: 2,
      isRanged: true, // reach: RANGED
      name: "Leon S. Kennedy",
    });
    expect(deck.deck_data.sidekick).toMatchObject({ hp: null, quantity: 0, name: "Sidekick" });
  });

  it("prints the Treasure economy the client renders pills for", () => {
    // The hero ability is the whole economy: win a combat → bank the winning
    // card's boost; stop on a starting space → spend to buy.
    const ability = deck.deck_data.hero.specialAbility as string;
    expect(ability).toContain("Treasure");
    expect(ability).toContain("The Merchant");
    // *Treasure Hunting* is the second source.
    const card = (deck.deck_data.cards as { title: string; boost: number }[]).find(
      (c) => c.title === "Treasure Hunting"
    )!;
    expect(card.boost).toBe(2);
  });
});

describe("The Narrator (5jBEXsA55e) board tokens are committed and local", () => {
  const deck = readDeck("5jBEXsA55e");

  it("ships BOTH board token portraits locally", () => {
    // Without these the board falls back to "NAR"/"ADV" initials and the promo's
    // cold open flips the cardback onto a blank card (#854 — the same miss Appa
    // had in #739). Both are crops of the creator-approved 2026-08-28 run art —
    // never generated, never hotlinked.
    expect(deck.deck_data.hero.tokenImageUrl).toBe(
      "/evergreen-decks/art/narrator/token-the-narrator.webp",
    );
    expect(deck.deck_data.sidekick.tokenImageUrl).toBe(
      "/evergreen-decks/art/narrator/token-adventurer.webp",
    );
    for (const url of [
      deck.deck_data.hero.tokenImageUrl as string,
      deck.deck_data.sidekick.tokenImageUrl as string,
    ]) {
      expect(url).toMatch(/^\/evergreen-decks\//); // local-only, never a hotlink
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
  });
});

describe("The Narrator (5jBEXsA55e) card faces use the club's full composed card renders", () => {
  // #859 / #1379 — all 13 faces are full composed card renders (border, banner,
  // rules text baked in) wired via cardImage, same shape as Cecil Palmer (37z5).
  const deck = readDeck("5jBEXsA55e");
  const cards = deck.deck_data.cards as {
    title: string;
    imageUrl: string;
    cardImage?: { url: string };
  }[];

  it("ships cardImage on all 13 faces, matching imageUrl, with files that exist", () => {
    const withCardImage = cards.filter((c) => c.cardImage);
    expect(withCardImage).toHaveLength(13);
    for (const card of withCardImage) {
      expect(card.cardImage?.url).toBe(card.imageUrl); // full-bleed AND template path agree
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/narrator\/[a-z0-9-]+\.webp$/);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
  });

  it("draws Plot Device: Forshadowing full-bleed under its original (typo) title", () => {
    const f = cards.find((c) => c.title === "Plot Device: Forshadowing");
    expect(f).toBeDefined();
    expect(f!.cardImage?.url).toBe(f!.imageUrl);
    expect(existsSync(join(DECKS_DIR, "..", f!.imageUrl.replace(/^\//, "")))).toBe(true);
  });

  it("replaced the cardback with the club's cardsBack art at the same path", () => {
    expect(deck.deck_data.appearance.cardbackUrl).toBe(
      "/evergreen-decks/art/narrator/cardback.webp",
    );
    expect(existsSync(join(DECKS_DIR, "art", "narrator", "cardback.webp"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Frankestein [sic] (issue #1332). unmatched.cards xd9Qk by GabbyTheFlower.
// Every face is cropped from the author's composed card sheet (Discord
// #pro-deck-request, 2026-10-03) and drawn full-bleed via cardImage; the
// payload's imageUrls were third-party film-still hotlinks and must never ship.
// ---------------------------------------------------------------------------

describe("Frankestein (xd9Qk) deck data", () => {
  const deck = readDeck("xd9Qk");
  const cards = deck.deck_data.cards as {
    title: string;
    imageUrl: string;
    quantity: number;
    cardImage?: { url: string };
  }[];

  it("is the English version, 11 unique / 30 total", () => {
    expect(deck.version_id).toBe("W6PG_H2D9b");
    expect(cards).toHaveLength(11);
    expect(cards.reduce((n, c) => n + c.quantity, 0)).toBe(30);
  });

  it("keeps the printed titles verbatim — the art index is keyed on them", () => {
    expect(cards.map((c) => c.title)).toEqual(
      expect.arrayContaining(["IT´S ALIVE!", "in THE NAME OF SCIENCE", "mad, they call me!"])
    );
    expect(new Set(cards.map((c) => norm(c.title))).size).toBe(cards.length);
  });

  it("ships every card face as a LOCAL file that exists, drawn full-bleed", () => {
    for (const card of cards) {
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/frankenstein\/[a-z0-9-]+\.webp$/);
      expect(card.cardImage?.url).toBe(card.imageUrl);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(cards.length);
  });

  it("mirrors the cardback and the hero card locally, and no remote URL survives", () => {
    for (const file of ["cardback.webp", "hero-card.webp"]) {
      expect(existsSync(join(DECKS_DIR, "art", "frankenstein", file))).toBe(true);
    }
    expect(deck.deck_data.appearance.cardbackUrl).toBe(
      "/evergreen-decks/art/frankenstein/cardback.webp"
    );
    expect(JSON.stringify(deck)).not.toMatch(/https?:\/\//);
  });

  it("declares NO public hero state — MAD, COS and ITS_ALIVE are internal bookkeeping", () => {
    // Stated rather than assumed: MAD / COS live only inside one card's combat and
    // ITS_ALIVE is the ongoing scheme's own memory (the scheme is on the board), so
    // none gets a heroStateFlags.ts row — by decision (#1332).
    expect(HERO_STATE_FLAGS.filter((e) => e.heroes.includes("frankenstein"))).toEqual([]);
    expect(HERO_STATE_COUNTERS.filter((e) => e.heroes.includes("frankenstein"))).toEqual([]);
  });

  it("never draws its unregistered counters as a raw nameplate chip or token badge", () => {
    // frankenstein.rules.ts @c1936b9 moves ITS_ALIVE (0/1), MAD and COS. With no
    // registry row, neither surface may render them (the log hides them too —
    // BOOKKEEPING_COUNTERS in gameLog.ts).
    const counters = { ITS_ALIVE: 1, MAD: 3, COS: 1 };
    expect(counterChipsFor("frankenstein", counters)).toEqual([]);
    expect(fighterTokenCounterBadgeFor("frankenstein", counters)).toBeNull();
  });

  it("names the sidekick 'Monster', as the engine does (R14)", () => {
    // The API payload says "monster"; the preview modal reads this field.
    expect(deck.deck_data.sidekick).toMatchObject({ name: "Monster", hp: 25, quantity: 1, isRanged: false });
  });

  it("ships BOTH board token portraits locally", () => {
    // Without these the board falls back to "FRA"/"MON" initials and the promo's
    // cold open flips the cardback onto a blank card (#1338 — the same miss Appa
    // had in #739). Both are crops of the author's own card faces (Monster from
    // UNNATURAL STRENGTH, Frankestein from IT´S ALIVE!) — never generated, never
    // hotlinked.
    expect(deck.deck_data.hero.tokenImageUrl).toBe(
      "/evergreen-decks/art/frankenstein/token-frankestein.webp"
    );
    expect(deck.deck_data.sidekick.tokenImageUrl).toBe(
      "/evergreen-decks/art/frankenstein/token-monster.webp"
    );
    for (const url of [
      deck.deck_data.hero.tokenImageUrl as string,
      deck.deck_data.sidekick.tokenImageUrl as string,
    ]) {
      expect(url).toMatch(/^\/evergreen-decks\//); // local-only, never a hotlink
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// Xenomorph (issue #1453 ↔ engine E1 #918 / E2 #919 / E3 #920, PR #927 on
// feature/xenomorph; PAIRED train PRs #917 ↔ #1451). the-unmatched.club deck 13536
// by MrBrownieDL — club-only, so the snapshot is hand-authored (Ripley shape) and
// every image is the author's own upload, mirrored locally.
// ---------------------------------------------------------------------------

describe("Xenomorph (xenomorph) deck data", () => {
  const deck = readDeck("xenomorph");
  type Card = {
    title: string;
    type: string;
    value: number | null;
    boost: number;
    quantity: number;
    characterName: string;
    imageUrl: string;
    cardImage?: { url: string };
  };
  const cards = deck.deck_data.cards as Card[];
  const SOURCE = "https://www.the-unmatched.club/c/heroes/xenomorph.13536";

  it("is wired: HERO_DECK_IDS, a lab-tier club tile, a manifest lock", () => {
    expect(HERO_DECK_IDS.xenomorph).toBe("xenomorph");
    expect(EVERGREEN_MANIFEST.find((e) => e.deckId === "xenomorph")?.heroId).toBe("xenomorph");
    expect(POPULAR_DECKS.find((d) => d.id === "xenomorph")).toMatchObject({
      author: "MrBrownieDL",
      lab: true,
      tier: "lab",
      original: true,
      sourceUrl: SOURCE,
      cardbackUrl: "/evergreen-decks/art/xenomorph/cardback.webp",
    });
  });

  it("keeps the export's verbatim titles — a curly apostrophe on AIR SHAFTS only", () => {
    const titles = cards.map((c) => c.title);
    expect(titles).toContain("IT’S USING THE AIR SHAFTS");
    expect(titles).toContain("IT'S JUST A SHADOW");
    expect(titles).not.toContain("IT'S USING THE AIR SHAFTS");
  });

  it("fields ONE sidekick entry, three identical Blips — the mark is a seat secret", () => {
    expect(deck.deck_data.sidekick).toMatchObject({ name: "Blip", hp: 1, quantity: 3, isRanged: false });
    expect(JSON.stringify(deck.deck_data)).not.toMatch(/"name":\s*"(Un)?[Mm]arked Blip"/);
  });

  it("carries the EXTRA RULES paragraph as its one rule card", () => {
    const rules = (deck.deck_data.ruleCards ?? []) as { title: string; content: string }[];
    expect(rules).toHaveLength(1);
    expect(rules[0].content).toContain('this is known as the "Marked Blip."');
    expect(rules[0].content).toContain("deal an equal amount of damage to the Xenomorph");
    expect(deck.deck_data.hero.specialAbility).toMatch(/^PERFECT ORGANISM\n/);
  });

  it("ships the 11 faces as LOCAL full-card renders, drawn full-bleed", () => {
    for (const card of cards) {
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/xenomorph\/[a-z0-9-]+\.webp$/);
      expect(card.cardImage?.url).toBe(card.imageUrl);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(11);
  });

  it("mirrors the cardback and BOTH board tokens locally", () => {
    for (const url of [
      deck.deck_data.appearance.cardbackUrl as string,
      deck.deck_data.hero.tokenImageUrl as string,
      deck.deck_data.sidekick.tokenImageUrl as string,
    ]) {
      expect(url).toMatch(/^\/evergreen-decks\/art\/xenomorph\/(cardback|token-xenomorph|token-blip)\.webp$/);
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
  });

  it("leaves NO remote URL in the shipped data but the attribution link", () => {
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\ )]+/g) ?? []).map((u) =>
      u.replace(/\\/g, "")
    );
    expect([...new Set(urls)]).toEqual([SOURCE]);
    expect(deck.sourceUrl).toBe(SOURCE);
    expect(deck.user).toBe("MrBrownieDL");
  });
});

/**
 * The snapshot vs the ENGINE (`data/heroes/xenomorph.rules.ts`, E3 PR #927). The
 * engine repo is private, so the table is transcribed from that file. `usableBy` →
 * the club banner: SIDEKICK → "BLIP", HERO → "Xenomorph", ANY → "Any". Schemes have
 * `value: null` engine-side; the snapshot's null reads as 0 here as for Ripley.
 */
describe("Xenomorph snapshot agrees with xenomorph.rules.ts (E3, PR #927)", () => {
  const deck = readDeck("xenomorph");
  // [title, type, value, boost, quantity, characterName]
  const ENGINE: [string, string, number, number, number, string][] = [
    ["OUT OF THE SHADOWS", "attack", 2, 2, 3, "BLIP"],
    ["SECOND MOUTH", "attack", 3, 2, 3, "BLIP"],
    ["IT’S USING THE AIR SHAFTS", "attack", 4, 2, 3, "Xenomorph"],
    ["TAIL SPEAR", "attack", 6, 3, 2, "Xenomorph"],
    ["IT'S JUST A SHADOW", "versatile", 1, 2, 3, "Any"],
    ["INTO THE DARKNESS", "versatile", 2, 1, 2, "Any"],
    ["ESCAPE", "versatile", 2, 2, 3, "Any"],
    ["HARDENED EXOSKELETON", "defense", 3, 3, 3, "Any"],
    ["ACID FOR BLOOD", "defense", 3, 3, 3, "Xenomorph"],
    ["STIRRING IN THE DARK", "scheme", 0, 2, 2, "Any"],
    ["SIGNAL LOST", "scheme", 0, 3, 3, "Xenomorph"],
  ];

  it("matches the engine card for card, in the engine's own order", () => {
    const cards = deck.deck_data.cards as {
      title: string;
      type: string;
      value: number | null;
      boost: number;
      quantity: number;
      characterName: string;
    }[];
    expect(cards).toHaveLength(ENGINE.length);
    expect(cards.reduce((n, c) => n + c.quantity, 0)).toBe(30);
    cards.forEach((card, i) => {
      const [title, type, value, boost, quantity, characterName] = ENGINE[i];
      expect(card.title).toBe(title);
      expect(normalizeType(card.type)).toBe(normalizeType(type));
      expect(card.value ?? 0).toBe(value);
      expect(card.boost).toBe(boost);
      expect(card.quantity).toBe(quantity);
      expect(card.characterName).toBe(characterName);
    });
  });

  it("matches the hero and sidekick stat lines", () => {
    expect(deck.deck_data.hero).toMatchObject({ name: "Xenomorph", hp: 16, move: 3, isRanged: false });
    expect(deck.deck_data.sidekick).toMatchObject({ name: "Blip", hp: 1, quantity: 3, isRanged: false });
  });
});

// William Afton / Springtrap (issue #1530 ↔ engine #1018 HeroDef.revive / #1019 deck, William
// Afton train). the-unmatched.club deck 14750 by bobafettIG88, the requester. Club-only, so
// the id is unbrewed-minted. Springtrap is the SAME fighter renamed by the engine on revive;
// the snapshot's one hero slot carries both character cards' ability text.
describe("William Afton (william-afton) deck data", () => {
  const deck = readDeck("william-afton");
  type Card = { title: string; type: string; value: number | null; boost: number; quantity: number; characterName: string; imageUrl: string; cardImage?: { url: string } };
  const cards = deck.deck_data.cards as Card[];
  const SOURCE = "https://www.the-unmatched.club/c/heroes/william-afton.14750";
  // [title, type, value, boost, quantity, characterName] — transcribed from the engine's
  // data/heroes/william-afton.rules.ts (#1019); usableBy HERO → "Springtrap", ANY → "Any".
  const ENGINE: [string, string, number, number, number, string][] = [
    ["slip away", "defense", 3, 2, 3, "Any"],
    ["Jump Scare", "versatile", 3, 2, 2, "Springtrap"],
    ["Die!", "attack", 5, 3, 2, "Springtrap"],
    ["Man Behind The Slaughter", "scheme", 0, 3, 2, "Any"],
    ["A Monster", "scheme", 0, 2, 2, "Springtrap"],
    ["i'd do it again", "attack", 2, 3, 2, "Any"],
    ["You will not be saved", "attack", 1, 1, 2, "Springtrap"],
    ["I Will Never Die", "defense", 2, 1, 2, "Springtrap"],
    ["Regroup", "versatile", 1, 2, 2, "Any"],
    ["Spring-lock suit", "versatile", 2, 2, 2, "Any"],
    ["Feint", "versatile", 2, 2, 3, "Any"],
    ["Skirmish", "versatile", 4, 1, 3, "Any"],
    ["You will not be spared", "attack", 4, 3, 3, "Any"],
  ];

  it("is wired: HERO_DECK_IDS, a lab-tier club tile, a manifest lock", () => {
    expect(HERO_DECK_IDS["william-afton"]).toBe("william-afton");
    expect(EVERGREEN_MANIFEST.find((e) => e.deckId === "william-afton")?.heroId).toBe("william-afton");
    expect(POPULAR_DECKS.find((d) => d.id === "william-afton")).toMatchObject({
      author: "bobafettIG88",
      lab: true,
      tier: "lab",
      original: true,
      sourceUrl: SOURCE,
      cardbackUrl: "/evergreen-decks/art/william-afton/cardback.webp",
    });
  });

  it("matches the engine card for card (verbatim titles, the printed 30)", () => {
    expect(cards).toHaveLength(ENGINE.length);
    expect(cards.reduce((n, c) => n + c.quantity, 0)).toBe(30);
    cards.forEach((card, i) => {
      const [title, type, value, boost, quantity, characterName] = ENGINE[i];
      expect(card.title).toBe(title);
      expect(normalizeType(card.type)).toBe(normalizeType(type));
      expect(card.value ?? 0).toBe(value);
      expect(card.boost).toBe(boost);
      expect(card.quantity).toBe(quantity);
      expect(card.characterName).toBe(characterName);
    });
  });

  it("is William Afton 7/3 melee with no sidekick, and carries Springtrap's text", () => {
    expect(deck.deck_data.hero).toMatchObject({ name: "William Afton", hp: 7, move: 3, isRanged: false });
    expect(deck.deck_data.sidekick.quantity).toBe(0);
    expect(deck.deck_data.hero.specialAbility).toContain("revive him as Springtrap");
    expect(deck.deck_data.hero.specialAbility).toContain("Add +1 to the attack value of all of Springtrap's attacks.");
  });

  it("ships 13 LOCAL full-card faces, the cardback and the William token", () => {
    for (const card of cards) {
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/william-afton\/[a-z0-9-]+\.webp$/);
      expect(card.cardImage?.url).toBe(card.imageUrl);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(13);
    for (const url of [deck.deck_data.appearance.cardbackUrl as string, deck.deck_data.hero.tokenImageUrl as string, "/evergreen-decks/art/william-afton/token-springtrap.webp"]) {
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
  });

  it("leaves NO remote URL in the shipped data but the attribution link", () => {
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\ )]+/g) ?? []).map((u) => u.replace(/\\/g, ""));
    expect([...new Set(urls)]).toEqual([SOURCE]);
    expect(deck.user).toBe("bobafettIG88");
  });
});

// POMNI (issue #1623 ↔ engine #1056, train feature/pomni). The 12 main-deck rows and the
// ten Adventure / Reward faces are transcribed from data/heroes/pomni.rules.ts @ca51553b.
describe("POMNI (pomni → 1y_5) deck data", () => {
  const deck = readDeck("1y_5");
  type Card = { title: string; type: string; value: number | null; boost: number; quantity: number; characterName: string; imageUrl: string; basicText: string; cardImage?: { url: string } };
  const cards = deck.deck_data.cards as Card[];
  const faces = deck.deck_data.extraCards as Card[];
  const SOURCE = "https://unmatched.cards/decks/1y_5/versions/NVDqtJ4W-";
  const ART = "/evergreen-decks/art/1y_5/";
  // [title, type, value, boost, quantity, characterName]; usableBy HERO → POMNI, SIDEKICK → JAX.
  const ENGINE: [string, string, number, number, number, string][] = [
    ["ricochet super move", "attack", 3, 1, 2, "POMNI"],
    ["Mental Breakdown", "attack", 3, 2, 3, "POMNI"],
    ["Big Round Eyes", "versatile", 0, 2, 2, "POMNI"],
    ["Welcome to the Amazing Digital Circus!", "scheme", 0, 1, 2, "POMNI"],
    ["Relative chaos", "scheme", 0, 3, 2, "POMNI"],
    ['harmless "prank"', "attack", 6, 2, 3, "JAX"],
    ["the funny one!", "versatile", 3, 3, 2, "JAX"],
    ["Anxiety", "versatile", 4, 3, 3, "ANY"],
    ["Stupid Burger® Value Meal", "versatile", 3, 2, 3, "ANY"],
    ["Momentous Shift", "versatile", 3, 2, 3, "ANY"],
    ["Fear not, my skibidi sigmas!", "defense", 0, 1, 3, "ANY"],
    ["Team Bad Guys", "versatile", 2, 3, 2, "ANY"],
  ];
  // Engine def id → byte-exact title → art file. Written with escapes on purpose: the
  // Adventure 4 / 5 titles carry a newline, a U+2019 and a U+00A0 that an editor would
  // silently normalise, and art resolves on the title.
  const FACES: [string, string, string][] = [
    ["pomni/adventure-1", "Adventure1: Your new Home", "adventure-1"],
    ["pomni/adventure-2", "Adventure 2:President Pomni 2: Last stand", "adventure-2"],
    ["pomni/adventure-3", "Adventure 3:Night of the living Jax", "adventure-3"],
    ["pomni/adventure-4", "Adventure 4:\nPomni’s Perilous Pilgrimage", "adventure-4"],
    ["pomni/adventure-5", "Adventure 5: \nOvertime at Spudsy's Delivery Service", "adventure-5"],
    ["pomni/reward-1", "Reward 1", "reward-1"],
    ["pomni/reward-2", "reward 2", "reward-2"],
    ["pomni/reward-3", "Reward 3", "reward-3"],
    ["pomni/reward-4", "Reward 4", "reward-4"],
    ["pomni/reward-5", "Reward 5", "reward-5"],
  ];

  it("is wired: HERO_DECK_IDS, a lab-tier tile, a manifest lock", () => {
    expect(HERO_DECK_IDS.pomni).toBe("1y_5");
    expect(EVERGREEN_MANIFEST.find((e) => e.deckId === "1y_5")?.heroId).toBe("pomni");
    const tile = POPULAR_DECKS.find((d) => d.id === "1y_5");
    expect(tile).toMatchObject({ author: "Calton_White", lab: true, tier: "lab", sourceUrl: SOURCE, cardbackUrl: `${ART}cardback.webp` });
    expect(tile?.original).toBeUndefined();
  });

  it("matches the engine card for card: 12 titles, the drawable 30", () => {
    expect(cards).toHaveLength(ENGINE.length);
    expect(cards.reduce((n, c) => n + c.quantity, 0)).toBe(30);
    cards.forEach((card, i) => {
      const [title, type, value, boost, quantity, characterName] = ENGINE[i];
      expect(card.title).toBe(title);
      expect(normalizeType(card.type)).toBe(normalizeType(type));
      expect(card.value ?? 0).toBe(value);
      expect(card.boost).toBe(boost);
      expect(card.quantity).toBe(quantity);
      expect(card.characterName).toBe(characterName);
    });
  });

  // Byte-exact from 1y_5 except the capitalisation of "Your new Home" and "Night of the
  // living Jax", which the author (Calton White) asked to have corrected on 2026-11-16.
  it("keeps the ten Adventure / Reward faces OUT of the deck, byte-exact, each with its own art", () => {
    expect(faces).toHaveLength(FACES.length);
    faces.forEach((face, i) => {
      const [, title, file] = FACES[i];
      expect(face.title).toBe(title);
      expect(face.cardImage?.url).toBe(`${ART}${file}.webp`);
      expect(face.basicText.trim().length).toBeGreaterThan(10);
      // a landscape card saved on its side: the renderer turns it upright
      expect((face.cardImage as { turn?: string }).turn).toBe("ccw");
    });
    for (const card of cards) expect((card.cardImage as { turn?: string }).turn).toBeUndefined();
    // none of them is a deck card, and no two titles collide once normalised
    const deckTitles = new Set(cards.map((c) => norm(c.title)));
    for (const face of faces) expect(deckTitles.has(norm(face.title))).toBe(false);
    expect(new Set([...cards, ...faces].map((c) => norm(c.title))).size).toBe(22);
  });

  it("is POMNI 13/2 melee with JAX 7 ranged, and one readable rule card", () => {
    expect(deck.deck_data.hero).toMatchObject({ name: "POMNI", hp: 13, move: 2, isRanged: false });
    expect(deck.deck_data.sidekick).toMatchObject({ name: "JAX", hp: 7, quantity: 1, isRanged: true });
    expect(deck.deck_data.ruleCards.map((r: { title: string }) => r.title)).toEqual(["Caine's Adventures"]);
  });

  it("ships 22 LOCAL full-card faces, the cardback and both tokens", () => {
    for (const card of [...cards, ...faces]) {
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/1y_5\/[a-z0-9-]+\.webp$/);
      expect(card.cardImage?.url).toBe(card.imageUrl);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
    expect(new Set([...cards, ...faces].map((c) => c.imageUrl)).size).toBe(22);
    for (const url of [
      deck.deck_data.appearance.cardbackUrl as string,
      deck.deck_data.hero.tokenImageUrl as string,
      deck.deck_data.sidekick.tokenImageUrl as string,
    ]) {
      expect(url.startsWith(ART)).toBe(true);
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
  });

  it("leaves NO remote image URL in the shipped data", () => {
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\ )]+/g) ?? []).map((u) => u.replace(/\\/g, ""));
    for (const u of urls) expect(u).not.toMatch(/\.(png|jpe?g|webp|gif)$/i);
    expect(deck.sourceUrl).toBe(SOURCE);
    expect(deck.user).toBe("Calton_White");
  });
});

// Harry Dresden (issue #1718 ↔ engine #1092, train feature/dresden). Rows transcribed from
// data/heroes/harry-dresden.rules.ts @ca51553b, where Service Pistol is TWO card ids (one
// per sidekick) for ONE printed card; the snapshot lists the printed card once.
describe("Harry Dresden (harry-dresden) deck data", () => {
  const deck = readDeck("harry-dresden");
  type Card = {
    title: string;
    type: string;
    value: number | null;
    boost: number;
    quantity: number;
    characterName: string;
    sidekickOption?: string;
    imageUrl: string;
    cardImage?: { url: string };
  };
  const cards = deck.deck_data.cards as Card[];
  const options = deck.deck_data.sidekickOptions as { name: string; hp: number; quantity: number; isRanged: boolean; tokenImageUrl: string }[];
  const SOURCE = "https://www.the-unmatched.club/c/heroes/harry-dresden-the-dresden-files.2865";
  const ART = "/evergreen-decks/art/harry-dresden/";
  // [title, type, value, boost, quantity, printed banner, sidekick option]
  const ENGINE: [string, string, number, number, number, string, string | undefined][] = [
    ["Bob's Advice", "scheme", 0, 2, 2, "Dresden", undefined],
    ["Aparturum", "scheme", 0, 1, 2, "Dresden", undefined],
    ["Kinetic Rings", "scheme", 0, 1, 1, "Dresden", undefined],
    ["Shield Bracelet ⭐", "defense", 2, 1, 2, "Dresden", undefined],
    ["Spellbreaker", "versatile", 2, 2, 2, "Any", undefined],
    ["Arctis ⭐", "versatile", 2, 1, 2, "Dresden", undefined],
    ["Forzare ⭐", "versatile", 3, 2, 2, "Any", undefined],
    ["Confront any Demon or God", "versatile", 3, 2, 2, "Any", undefined],
    ["Hell's Bells!", "versatile", 4, 2, 2, "Any", undefined],
    ["Knowledge of the Art", "versatile", 4, 2, 2, "Any", undefined],
    ["Ventas Fulmino ⭐", "attack", 2, 1, 2, "Dresden", undefined],
    ["Ventris Cyclis ⭐", "attack", 2, 1, 2, "Dresden", undefined],
    ["Fuego! ⭐", "attack", 3, 2, 2, "Dresden", undefined],
    // service-pistol-mouse (HERO) + service-pistol-murphy (ANY), ×1 each: one printed card
    ["Service Pistol", "attack", 5, 3, 1, "Any", undefined],
    ["Banishing Roar", "versatile", 3, 2, 2, "Mouse", "Mouse"],
    ["Temple Dog", "attack", 4, 2, 2, "Mouse", "Mouse"],
    ["Tiny But Fierce", "versatile", 3, 2, 2, "Murphy", "Karrin Murphy"],
    ["FN P-90", "attack", 4, 2, 2, "Murphy", "Karrin Murphy"],
  ];
  const copies = (list: Card[]) => list.reduce((n, c) => n + c.quantity, 0);

  it("is wired: HERO_DECK_IDS, a lab-tier club tile, a manifest lock, Pro-only", () => {
    expect(HERO_DECK_IDS["harry-dresden"]).toBe("harry-dresden");
    expect(EVERGREEN_MANIFEST.find((e) => e.deckId === "harry-dresden")?.heroId).toBe("harry-dresden");
    expect(POPULAR_DECKS.find((d) => d.id === "harry-dresden")).toMatchObject({
      lab: true,
      tier: "lab",
      original: true,
      sourceUrl: SOURCE,
      cardbackUrl: `${ART}cardback.webp`,
    });
    expect(PRO_ONLY_DECK_IDS.has("harry-dresden")).toBe(true);
  });

  it("matches the engine card for card: 18 printed titles, 34 printed copies", () => {
    expect(cards).toHaveLength(ENGINE.length);
    expect(copies(cards)).toBe(34);
    cards.forEach((card, i) => {
      const [title, type, value, boost, quantity, banner, option] = ENGINE[i];
      expect(card.title).toBe(title);
      expect(normalizeType(card.type)).toBe(normalizeType(type));
      expect(card.value ?? 0).toBe(value);
      expect(card.boost).toBe(boost);
      expect(card.quantity).toBe(quantity);
      expect(card.characterName).toBe(banner);
      expect(card.sidekickOption).toBe(option);
    });
  });

  it("deals 30 with either sidekick: 26 shared + that sidekick's 4", () => {
    expect(options.map((o) => o.name)).toEqual(["Mouse", "Karrin Murphy"]);
    const shared = cards.filter((c) => !c.sidekickOption);
    expect(copies(shared)).toBe(26);
    for (const o of options) {
      expect(copies(shared) + copies(cards.filter((c) => c.sidekickOption === o.name))).toBe(30);
    }
    // every tag names a real option
    const names = new Set(options.map((o) => o.name));
    for (const c of cards) if (c.sidekickOption) expect(names.has(c.sidekickOption)).toBe(true);
  });

  it("puts ' ⭐' on exactly the six pentacle cards (the engine's titles, R-G7)", () => {
    expect(cards.filter((c) => c.title.includes("⭐")).map((c) => c.title)).toEqual([
      "Shield Bracelet ⭐",
      "Arctis ⭐",
      "Forzare ⭐",
      "Ventas Fulmino ⭐",
      "Ventris Cyclis ⭐",
      "Fuego! ⭐",
    ]);
    // norm() keeps the star, so the art index matches the engine's title
    expect(norm(" Fuego! ⭐ ")).toBe("fuego! ⭐");
  });

  it("is Harry Dresden 17/2 ranged, Mouse 7 melee or Karrin Murphy 5 ranged", () => {
    expect(deck.deck_data.hero).toMatchObject({ name: "Harry Dresden", hp: 17, move: 2, isRanged: true });
    expect(deck.deck_data.hero.specialAbility).toContain("SOULFIRE");
    expect(deck.deck_data.sidekick).toMatchObject({ name: "Mouse", hp: 7, quantity: 1, isRanged: false });
    expect(options).toEqual([
      expect.objectContaining({ name: "Mouse", hp: 7, quantity: 1, isRanged: false }),
      expect.objectContaining({ name: "Karrin Murphy", hp: 5, quantity: 1, isRanged: true }),
    ]);
  });

  it("ships 18 LOCAL full-card faces, the cardback and three tokens", () => {
    for (const card of cards) {
      expect(card.imageUrl).toMatch(/^\/evergreen-decks\/art\/harry-dresden\/[a-z0-9-]+\.webp$/);
      expect(card.cardImage?.url).toBe(card.imageUrl);
      expect(existsSync(join(DECKS_DIR, "..", card.imageUrl.replace(/^\//, "")))).toBe(true);
    }
    expect(new Set(cards.map((c) => c.imageUrl)).size).toBe(18);
    const tokens = [deck.deck_data.hero.tokenImageUrl as string, ...options.map((o) => o.tokenImageUrl)];
    expect(tokens).toEqual([`${ART}token-harry-dresden.webp`, `${ART}token-mouse.webp`, `${ART}token-karrin-murphy.webp`]);
    for (const url of [deck.deck_data.appearance.cardbackUrl as string, ...tokens]) {
      expect(existsSync(join(DECKS_DIR, "..", url.replace(/^\//, "")))).toBe(true);
    }
  });

  it("leaves NO remote URL in the shipped data but the club page, and credits no person", () => {
    const urls = (JSON.stringify(deck).match(/https?:\\?\/\\?\/[^"\\ )]+/g) ?? []).map((u) => u.replace(/\\/g, ""));
    expect([...new Set(urls)]).toEqual([SOURCE]);
    expect(deck.user).toBe("the-unmatched.club community");
    expect(POPULAR_DECKS.find((d) => d.id === "harry-dresden")?.author).toBe("the-unmatched.club community");
  });

  it("locks which cards each sidekick brings: the option tags are in the digest", () => {
    const base = computeDigest(deck);
    const retagged = JSON.parse(JSON.stringify(deck));
    delete retagged.deck_data.cards.find((c: Card) => c.title === "Temple Dog").sidekickOption;
    expect(computeDigest(retagged)).not.toBe(base);
    const swapped = JSON.parse(JSON.stringify(deck));
    swapped.deck_data.sidekickOptions[1].hp = 6;
    expect(computeDigest(swapped)).not.toBe(base);
  });
});
