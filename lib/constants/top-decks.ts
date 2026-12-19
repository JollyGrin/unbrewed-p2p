import { HexColorString } from "@/lib/generic.type";
import { HeroTier } from "@/lib/pro/protocol";

export type PopularDeckMeta = {
  id: string;
  name: string;
  hero: string;
  author: string;
  likes: number;
  highlightColour: HexColorString;
  cardbackUrl?: string;
  /**
   * Unbrewed evergreen original: the deck id is ours, no unmatched.cards page
   * exists (don't link there), and the committed snapshot is the only source.
   */
  original?: boolean;
  /**
   * External attribution page for this deck, when it lives somewhere other than
   * unmatched.cards (e.g. the-unmatched.club). Takes precedence over the derived
   * unmatched.cards link, so an evergreen `original` deck that DOES have a source
   * page can still credit + link to it instead of rendering as plain text.
   */
  sourceUrl?: string;
  /**
   * Public caution badge for playable-but-unsettled decks. Lab decks may still
   * be served by the Pro engine, but their balance/mechanics are not final.
   */
  lab?: boolean;
  /**
   * Visibility/support class, mirroring the server's HeroListing.tier. Set to
   * `"reflavored"` for a baseline deck that a spice remix has replaced or
   * `"lab"` for a playable-but-unsettled deck. Reflavored decks are hidden from
   * the default roster and only appear under `?debug`; lab decks stay public but
   * carry a caution badge. Omitted = a normally-visible deck.
   */
  tier?: HeroTier;
};

/**
 * Curated Pro landing roster, seeded from most-liked community decks on unmatched.cards
 * plus rules-ready decks we want surfaced for demos.
 * Snapshot taken 2026-07-02 — refresh occasionally via
 * https://unmatched.cards/api/decks?sortBy=likes&sortDesc=true&perPage=40
 */
export const POPULAR_DECKS: PopularDeckMeta[] = [
  {
    id: "lDOM",
    name: "The Mandalorian",
    hero: "The Mandalorian",
    author: "msw7c",
    likes: 144,
    highlightColour: "#408080",
    cardbackUrl: "/evergreen-decks/art/lDOM/cardback.png",
  },
  {
    id: "x2_V",
    name: "Batman",
    hero: "Batman",
    author: "Inforce",
    likes: 1,
    highlightColour: "#003761",
    lab: true,
    cardbackUrl: "https://i.imgur.com/xGc33g5.png",
  },
  {
    id: "nPnv",
    name: "Nancy Drew",
    hero: "Nancy Drew",
    author: "TheRealNomiMalonely",
    likes: 23,
    highlightColour: "#fada0b",
    cardbackUrl: "/evergreen-decks/art/nPnv/cardback.webp",
  },
  {
    // Pro deck (unmatched.cards xBvn / version ojN2f49QE) — server hero
    // specter-knight. Graduated from the lab 2026-08-11 alongside the engine's
    // tier promotion (additional-defense mechanics settled in live play).
    id: "xBvn",
    name: "Specter Knight (Shovel Knight)",
    hero: "Specter Knight",
    author: "XtraReason",
    likes: 3,
    highlightColour: "#b51a00",
    cardbackUrl: "https://sm.ign.com/t/ign_nordic/review/s/shovel-kni/shovel-knight-treasure-trove-review_cb9b.1280.jpg",
  },
  {
    id: "LmYw",
    name: "John Wick",
    hero: "John Wick",
    author: "Drakmorten",
    likes: 137,
    highlightColour: "#c8202a",
    // Lab tier (issue #1753 ↔ engine #1052): public, with the caution badge. Art and cardback
    // are the author's, self-hosted under public/evergreen-decks/art/LmYw.
    lab: true,
    tier: "lab",
    cardbackUrl: "/evergreen-decks/art/LmYw/cardback.webp",
  },
  {
    id: "lB-k",
    name: "The Devil",
    hero: "The Devil",
    author: "BennyBoyBl",
    likes: 126,
    highlightColour: "#831000",
    cardbackUrl: "https://i.postimg.cc/JhQqH9jS/Untitled-Artwork-15.jpg",
  },
  {
    id: "G_nr",
    name: "Schrödinger's Cat",
    hero: "Schrödinger's Cat",
    author: "Darthcauley",
    likes: 112,
    highlightColour: "#65a498",
    cardbackUrl: "https://i.imgur.com/cRqgolk.png",
  },
  {
    id: "lQz7",
    name: "Victor Frankenstein",
    hero: "victor frankenstein",
    author: "this_is_Marko",
    likes: 110,
    highlightColour: "#cac41c",
    cardbackUrl: "https://i.imgur.com/NY00l5g.png",
  },
  {
    id: "l91K",
    name: "Darth Vader",
    hero: "Darth Vader",
    author: "TAYTERTOTS",
    likes: 93,
    highlightColour: "#828282",
    cardbackUrl: "https://imgur.com/oRLcls0.jpeg",
  },
  {
    id: "ddZY",
    name: "Goldhorn",
    hero: "GOLDHORN",
    author: "Lusk",
    likes: 81,
    highlightColour: "#7bcebb",
    cardbackUrl: "https://i.imgur.com/WKLfZVU.png",
  },
  {
    id: "LWNZ",
    name: "Gingerbread man",
    hero: "gingerbread man",
    author: "TAYTERTOTS",
    likes: 75,
    highlightColour: "#ab224b",
    cardbackUrl: "/evergreen-decks/art/LWNZ/cardback.jpeg",
  },
  {
    id: "p1Ew",
    name: "The Flash",
    hero: "The Flash",
    author: "uplankton",
    likes: 69,
    highlightColour: "#b80000",
    cardbackUrl: "https://i.imgur.com/VXHO1vC.jpg",
  },
  {
    id: "RnYZ",
    name: "Jason Voorhees",
    hero: "Jason Voorhees",
    author: "JackNorth",
    likes: 68,
    highlightColour: "#7a0000",
    cardbackUrl:
      "http://cloud-3.steamusercontent.com/ugc/2000216344332403958/3EEC5D45ABD6E694B5D8B6E095DF485FA3BE08CB/",
  },
  {
    id: "J9En",
    name: "The Batman",
    hero: "The Batman",
    author: "uplankton",
    likes: 64,
    highlightColour: "#bb0707",
    cardbackUrl: "https://i.imgur.com/zTvbjVr.jpg",
  },
  {
    id: "vrKW",
    name: "Deku",
    hero: "Deku",
    author: "DreamCarver",
    likes: 63,
    highlightColour: "#67daa1",
    cardbackUrl: "https://i.imgur.com/oIgIu6J.jpg",
  },
  {
    id: "kdKM",
    name: "King Kong",
    hero: "King Kong",
    author: "Blakpantha",
    likes: 63,
    highlightColour: "#973434",
    cardbackUrl: "https://unbrewed.xyz/evergreen-decks/art/king-kong/cardback.webp",
  },
  {
    id: "XjyQ",
    name: "The Predator",
    hero: "The Predator",
    author: "JackNorth",
    likes: 59,
    highlightColour: "#07220b",
    cardbackUrl: "https://i.imgur.com/Ov0kDih.png",
  },
  {
    id: "L53Q",
    name: "King Solomon",
    hero: "King Solomon",
    author: "Blakpantha",
    likes: 58,
    highlightColour: "#006d8f",
    cardbackUrl: "https://i.imgur.com/pyGVkMb.png",
  },
  {
    id: "yAJ-",
    name: "Baba Yaga",
    hero: "Baba Yaga",
    author: "Idan",
    likes: 56,
    highlightColour: "#6f7a66",
    cardbackUrl: "/evergreen-decks/art/yAJ-/cardback.webp",
  },
  {
    id: "QkB1",
    name: "Buster Keaton",
    hero: "Buster Keaton",
    author: "Mr_Shakespeare",
    likes: 0,
    highlightColour: "#3a3a3a",
    cardbackUrl: "/evergreen-decks/art/QkB1/cardback.webp",
  },
  {
    id: "L6Z1",
    name: "The Rocketeer",
    hero: "Rocketeer",
    author: "Busy_Mason",
    likes: 55,
    highlightColour: "#753100",
    cardbackUrl: "https://i.ibb.co/C0JwhDz/Card-Backs-1-1.png",
  },
  {
    id: "Jr21",
    name: "Voldemort (The Wizarding World)",
    hero: "Voldemort",
    author: "AndSushi",
    likes: 53,
    highlightColour: "#0f4d1f",
    cardbackUrl: "https://i.imgur.com/66aic7o.png",
  },
  {
    id: "kW1k",
    name: "The Terminator",
    hero: "THE TERMINATOR",
    author: "Hubaris",
    likes: 53,
    highlightColour: "#051a29",
    cardbackUrl: "https://i.ibb.co/tXMx6Hg/image-2021-08-06-004421.png",
  },
  {
    id: "72Dz",
    name: "Pinocchio",
    hero: "Pinocchio",
    author: "Darthcauley",
    likes: 51,
    highlightColour: "#b73e15",
    cardbackUrl: "https://i.imgur.com/0iGmQ3K.png",
  },
  {
    id: "pkW2",
    name: "One Punch Man",
    hero: "One Punch Man",
    author: "uplankton",
    likes: 51,
    highlightColour: "#f9d834",
    cardbackUrl: "https://i.imgur.com/eiwFvLl.png",
  },
  {
    id: "RD78",
    name: "Headless Horseman",
    hero: "Headless Horseman",
    author: "Tsak",
    likes: 48,
    highlightColour: "#e26403",
    cardbackUrl: "https://i.imgur.com/NDIe8vr.png",
  },
  {
    id: "-2n5",
    name: "Sans",
    hero: "Sans",
    author: "DreamCarver",
    likes: 46,
    highlightColour: "#3657ae",
    cardbackUrl: "https://i.imgur.com/DPOixgv.png",
  },
  {
    id: "Rj5Q",
    name: "The Juggernaut",
    hero: "JUGGERNAUT",
    author: "JackNorth",
    likes: 45,
    highlightColour: "#8a0000",
    cardbackUrl: "https://i.imgur.com/wTp8apa.png",
  },
  {
    id: "-n3G",
    name: "Hannibal Lecter",
    hero: "Hannibal",
    author: "Indubitably14",
    likes: 44,
    highlightColour: "#590f09",
    cardbackUrl:
      "https://i.ibb.co/x1wMq0J/f951f04e0be5a4f5dbbc6c335023c142.jpg",
  },
  {
    id: "JwQ_",
    name: "Doctor Who",
    hero: "The Doctor",
    author: "Blakpantha",
    likes: 43,
    highlightColour: "#236aa4",
    cardbackUrl: "https://i.imgur.com/iudfbbC.png",
  },
  {
    id: "7Gq2",
    name: "Beowulf (The Bro Edition)",
    hero: "Beowulf",
    author: "DreamCarver",
    likes: 42,
    highlightColour: "#607874",
    cardbackUrl: "https://i.imgur.com/wsRXA6V.png",
  },
  {
    id: "6G31",
    name: "Ghostface",
    hero: "GHOSTFACE (2x)",
    author: "Hubaris",
    likes: 42,
    highlightColour: "#141414",
    cardbackUrl: "https://i.ibb.co/MpMPP8X/image-2021-11-23-142516.png",
  },
  {
    id: "pWdg",
    name: "Darth Vader",
    hero: "DARTH VADER",
    author: "JackNorth",
    likes: 41,
    highlightColour: "#121212",
    cardbackUrl: "https://i.imgur.com/xEKFZSN.png",
  },
  {
    // Not a top-40 deck — included because it's Pro-playable (unbrewed-p2p #76)
    id: "pk1x",
    name: "Thrall",
    hero: "Thrall",
    author: "JollyGrin",
    likes: 2,
    highlightColour: "#296888",
    // self-hosted (upstream deck has none); also patched into both snapshots
    cardbackUrl: "/evergreen-decks/art/pk1x/cardback.webp",
  },
  {
    // Not a top-40 deck — included because it's Pro-playable (server hero r2-d2)
    id: "3jgd",
    name: "R2-D2",
    hero: "R2-D2",
    author: "Inforce",
    likes: 6,
    highlightColour: "#297bff",
    cardbackUrl: "/evergreen-decks/art/3jgd/cardback.png",
  },
  {
    // Not a top-40 deck — included because it's Pro-playable (server hero
    // triceratops, the first LARGE fighter: melee reach 2 both ways).
    id: "1Y5J",
    name: "Triceratops (Jurassic)",
    hero: "Triceratops",
    author: "Nitetrio",
    likes: 9,
    highlightColour: "#ec6a13",
    cardbackUrl: "/evergreen-decks/art/1Y5J/cardback.png",
  },
  {
    // In-the-lab Pro deck (unmatched.cards DJQB / version BJE_cG1PZ) — server
    // hero clone-troopers. Listed in Search Community Decks with a lab caution.
    id: "DJQB",
    name: "Clone Troopers",
    hero: "Clone Troopers",
    author: "Inforce",
    likes: 1,
    highlightColour: "#0000aa",
    cardbackUrl: "https://i.imgur.com/ummrmL0.png",
    lab: true,
    tier: "lab",
  },
  {
    // Evergreen original (no unmatched.cards page): King Taranis, the
    // Stormquenched — server hero king-taranis.
    // Reflavored/baseline deck (tier === 'reflavored'): hidden from the default
    // roster and bot rotation, visible only under ?debug (see ProLanding).
    id: "taranis",
    name: "King Taranis",
    hero: "King Taranis",
    author: "unbrewed",
    likes: 0,
    highlightColour: "#c9962b",
    // self-hosted; also patched into the evergreen snapshot appearance
    cardbackUrl: "https://unbrewed.xyz/evergreen-decks/art/taranis/cardback.webp",
    original: true,
    // Replaced on the default roster by `taranis-spice`; visible only under ?debug.
    tier: "reflavored",
  },
  {
    // Spice remix of King Taranis (display name "King Taranis") — server hero
    // king-taranis-spice. Reuses King Taranis's cardback and per-card art until
    // dedicated spice art lands.
    id: "taranis-spice",
    name: "King Taranis",
    hero: "King Taranis",
    author: "unbrewed",
    likes: 0,
    highlightColour: "#c9962b",
    cardbackUrl: "https://unbrewed.xyz/evergreen-decks/art/taranis/cardback.webp",
    original: true,
  },
  {
    // Evergreen original: Thetis, the Ebb-and-Flow — server hero thetis.
    // Reflavored/baseline deck (tier === 'reflavored'): hidden from the default
    // roster and bot rotation, visible only under ?debug (see ProLanding).
    id: "thetis",
    name: "Thetis",
    hero: "Thetis",
    author: "unbrewed",
    likes: 0,
    highlightColour: "#2ec4b6",
    // self-hosted; also patched into the evergreen snapshot appearance
    cardbackUrl: "https://unbrewed.xyz/evergreen-decks/art/thetis/cardback.webp",
    original: true,
    // Replaced on the default roster by `thetis-spice`; visible only under ?debug.
    tier: "reflavored",
  },
  {
    // Spice remix of Thetis (display name "Thetis") — server hero thetis-spice.
    // This is the deck shown on the default roster; dedicated full-card spice art.
    id: "thetis-spice",
    name: "Thetis",
    hero: "Thetis",
    author: "unbrewed",
    likes: 0,
    highlightColour: "#2ec4b6",
    cardbackUrl: "/evergreen-decks/art/thetis-spice/cardback.webp",
    original: true,
  },
  {
    // Evergreen original: The Piper of the Underroads — server hero
    // piper-of-the-underroads.
    // Reflavored/baseline deck (tier === 'reflavored'): hidden from the default
    // roster and bot rotation, visible only under ?debug (see ProLanding).
    id: "piper",
    name: "The Piper of the Underroads",
    hero: "The Piper of the Underroads",
    author: "unbrewed",
    likes: 0,
    highlightColour: "#b06f2e",
    // self-hosted; also patched into the evergreen snapshot appearance
    cardbackUrl: "https://unbrewed.xyz/evergreen-decks/art/piper/cardback.webp",
    original: true,
    // Replaced on the default roster by `piper-spice`; visible only under ?debug.
    tier: "reflavored",
  },
  {
    // Spice remix of The Piper of the Underroads (display name shared) — server
    // hero piper-of-the-underroads-spice. Dedicated full-card art + cardback live
    // under art/piper-spice/.
    id: "piper-spice",
    name: "The Piper of the Underroads",
    hero: "The Piper of the Underroads",
    author: "unbrewed",
    likes: 0,
    highlightColour: "#b06f2e",
    cardbackUrl: "/evergreen-decks/art/piper-spice/cardback.webp",
    original: true,
  },
  {
    // Evergreen original: The Hollow Oak — server hero hollow-oak.
    // Reflavored/baseline deck (tier === 'reflavored'): hidden from the default
    // roster and bot rotation, visible only under ?debug (see ProLanding).
    id: "hollow-oak",
    name: "The Hollow Oak",
    hero: "The Hollow Oak",
    author: "unbrewed",
    likes: 0,
    highlightColour: "#5f7d3b",
    // self-hosted; also patched into the evergreen snapshot appearance
    cardbackUrl: "https://unbrewed.xyz/evergreen-decks/art/hollow-oak/cardback.webp",
    original: true,
    // Replaced on the default roster by `hollow-oak-spice`; visible only under ?debug.
    tier: "reflavored",
  },
  {
    // Spice remix of The Hollow Oak (display name shared) — server hero
    // hollow-oak-spice. Full-card renders (full-bleed cardImage) and its own
    // cardback live under art/hollow-oak-spice (#1206).
    id: "hollow-oak-spice",
    name: "The Hollow Oak",
    hero: "The Hollow Oak",
    author: "unbrewed",
    likes: 0,
    highlightColour: "#5f7d3b",
    cardbackUrl: "/evergreen-decks/art/hollow-oak-spice/cardback.webp",
    original: true,
  },
  {
    // Evergreen original: General Grievous — a fan creation by Inforce (issue
    // #288 ↔ engine #160; polish #291). No unmatched.cards page (original: true
    // suppresses the lobby deep-link), but it does have a real source page on
    // the-unmatched.club, so `sourceUrl` restores the attribution link (#428).
    // Card art renders from the R2 TTS sprite sheet via the snapshot's per-card
    // `cardImage`; cardback is the TTS cover, self-hosted on R2 and mirrored into
    // the evergreen snapshot appearance.
    id: "grievous",
    name: "General Grievous",
    hero: "General Grievous",
    author: "Inforce",
    likes: 0,
    highlightColour: "#8a9199",
    cardbackUrl: "https://unbrewed.xyz/evergreen-decks/art/grievous/cardback.webp",
    original: true,
    sourceUrl: "https://www.the-unmatched.club/c/heroes/general-grievous.9861",
  },
  {
    // Evergreen original: Malfurion Stormrage — server hero malfurion-stormrage.
    // Full-card renders (full-bleed cardImage) + card back live in public/evergreen-decks/art/malfurion-stormrage.
    id: "malfurion-stormrage",
    name: "Malfurion Stormrage",
    hero: "Malfurion Stormrage",
    author: "unbrewed",
    likes: 0,
    highlightColour: "#2fbf71",
    cardbackUrl: "/evergreen-decks/art/malfurion-stormrage/cardback.webp",
    original: true,
  },
  {
    // Pro deck (unmatched.cards p82X / version EZYf44) — server hero
    // cairne-bloodhoof. Graduated from the lab 2026-08-17 alongside the engine's
    // tier promotion (engine #389 — the RAGE counter economy settled in live
    // play). RAGE spends through spendCounterForValue (v0.25.0); the Taunt card
    // is still flagged NEEDS-PRIMITIVE (empty blocks).
    id: "p82X",
    name: "Cairne Bloodhoof",
    hero: "Cairne Bloodhoof",
    author: "JollyGrin",
    sourceUrl: "https://unmatched.cards/decks/p82X/versions/EZYf44",
    likes: 2,
    highlightColour: "#ce9272",
    cardbackUrl: "/evergreen-decks/art/p82X/cardback.webp",
  },
  {
    // Pro deck: Darth Vader — the-unmatched.club deck 4173 by Inforce (issue
    // #533 ↔ engine #288). Graduated from the lab 2026-08-23 alongside the
    // engine's tier promotion (engine #489). Like Grievous this is a TUC deck
    // with no unmatched.cards page, so `original: true` suppresses the lobby
    // deep-link and `sourceUrl` carries the real attribution target. Card faces
    // are self-hosted full-bleed via the snapshot's per-card `cardImage`.
    id: "darth-vader",
    name: "Darth Vader",
    hero: "Darth Vader",
    author: "Inforce",
    likes: 0,
    highlightColour: "#420000",
    // Repo-relative (malfurion precedent): the tile art is served out of this
    // app's own public/, so it renders on localhost and preview builds too —
    // an absolute unbrewed.xyz URL only resolves once prod has the asset.
    cardbackUrl: "/evergreen-decks/art/darth-vader/cardback.webp",
    original: true,
    sourceUrl: "https://www.the-unmatched.club/c/heroes/darth-vader.4173",
  },
  {
    // TUC community deck by Rogue RaiderOne (source ID 9090, engine PR #290).
    // Sith Assassin action-economy hero, no sidekick. Graduated from the lab
    // 2026-08-23 alongside the engine's tier promotion (engine #489). No
    // unmatched.cards page (original: true suppresses the lobby deep-link);
    // sourceUrl credits TUC.
    id: "darth-maul",
    name: "Darth Maul",
    hero: "Darth Maul",
    author: "Rogue RaiderOne",
    likes: 0,
    highlightColour: "#a50909",
    cardbackUrl: "/evergreen-decks/art/darth-maul/cardback.webp",
    original: true,
    sourceUrl: "https://www.the-unmatched.club/c/heroes/darth-maul.9090",
  },
  {
    // TUC community deck 12306 by Rogue RaiderOne (engine #296) — the set-aside
    // TRAINING pile hero, balanced by its author. Graduated from the lab
    // 2026-08-23 alongside the engine's tier promotion (engine #489). No
    // unmatched.cards page, so `original: true` suppresses the lobby deep-link
    // and `sourceUrl` credits TUC.
    id: "luke-skywalker",
    name: "Luke Skywalker",
    hero: "Luke Skywalker",
    author: "Rogue RaiderOne",
    likes: 0,
    highlightColour: "#146312",
    // Repo-relative, like the two Sith tiles above: served out of this app's own
    // public/, so tile art renders on localhost and preview builds too.
    cardbackUrl: "/evergreen-decks/art/luke-skywalker/cardback.webp",
    original: true,
    sourceUrl: "https://www.the-unmatched.club/c/heroes/luke-skywalker.12306",
  },
  {
    // Evergreen ORIGINAL: The Doppelgänger — server hero doppelganger (engine #303,
    // the tie/UNKNOWN niche deck). Self-hosted POSTER-STYLE art in
    // public/evergreen-decks/art/doppelganger (#544/#547). `original: true` — no
    // unmatched.cards page exists, so no deep-link.
    id: "doppelganger",
    name: "The Doppelgänger",
    hero: "The Doppelgänger",
    author: "unbrewed",
    likes: 0,
    // Cold silver from the run's palette; no sibling deck's highlight is silver.
    highlightColour: "#9fb4c4",
    // The 2:3 cardback, like every sibling deck. The art hand-off (#544) offered
    // swapping the roster tile to the square 1024² `deck-select.webp` as "a one-line
    // POPULAR_DECKS change", but this ONE field is `bgImage`+cover for THREE surfaces,
    // not just the thumbnail: the /pro roster tile (ProLanding), the /bag Popular
    // decks tile, AND the tall ~28rem hero splash in the /pro/game picker (both the
    // hover preview and the locked pick). A 1024² square cover-crops to a narrow
    // centre strip in that splash, losing most of the composition, whereas the 2:3
    // cardback fits it almost exactly. Optimising the thumbnail would cost the larger
    // surface, so `deck-select.webp` + `splash.webp` stay shipped-but-unwired until a
    // surface can address them separately.
    cardbackUrl: "/evergreen-decks/art/doppelganger/cardback.webp",
    original: true,
    // Engine serves this hero at tier `lab` (server/content.ts: candidate deck,
    // in the lab while the no-winner economy gets live playtesting).
    lab: true,
    tier: "lab",
  },
  {
    // Pro deck (unmatched.cards 5jGPM / version qOz5NtMP3P) — server hero
    // gerry-the-isopod (issue #553 ↔ engine #316/#317/#318). Graduated from the
    // lab 2026-08-17 alongside the engine's tier promotion (engine #389 — the
    // corpse economy and the small-fighter divergence settled in live play). The
    // colony deck: four interchangeable Larrys spent as costs, and the first
    // consumer of the v26 board-object CORPSE kind. Real unmatched.cards page, so
    // no `original` and the lobby deep-link is derived from `id`.
    id: "5jGPM",
    name: "Gerry the Isopod",
    hero: "Gerry the Isopod",
    author: "Emperourrrrr",
    sourceUrl: "https://unmatched.cards/decks/5jGPM/versions/qOz5NtMP3P",
    likes: 0,
    // The deck's own borderColour/highlightColour from the author's appearance block.
    highlightColour: "#5050a0",
    // Repo-relative (malfurion/Vader precedent): the tile art is served out of this
    // app's own public/, so it renders on localhost and preview builds too.
    cardbackUrl: "/evergreen-decks/art/5jGPM/cardback.webp",
  },
  {
    // Pro deck (unmatched.cards 6rDz / version WvW4T24Nq) — server hero kenshiro
    // (issue #596 ↔ engine #362, riding the #359 followup-queue / #360
    // per-fighter-marker train). Graduated from the lab 2026-08-20 alongside the
    // engine's tier promotion (engine #396 — the HOKUTO chain and the MERIDIAN ping
    // settled in live play). Real unmatched.cards page, so no `original` and the
    // lobby deep-link is derived from `id` (Gerry precedent); `sourceUrl` pins the
    // exact version the engine converted from.
    id: "6rDz",
    name: "Kenshiro",
    hero: "Kenshiro",
    author: "Calton_White",
    likes: 0,
    // Hokuto crimson, from the deck's own card banners. No sibling tile is this red
    // (Cairne's rage-crimson lives on a counter badge, not a tile).
    highlightColour: "#b3232c",
    // Repo-relative (Luke/Vader precedent): served out of this app's own public/, so
    // the tile + picker splash render on localhost and preview builds too. This is
    // the author's own `cardsBack` render, mirrored off i.imgur.com per #446 — the
    // same file 6rDz's appearance block hotlinks.
    cardbackUrl: "/evergreen-decks/art/6rDz/cardback.webp",
    sourceUrl: "https://unmatched.cards/decks/6rDz/versions/WvW4T24Nq",
  },
  {
    // Pro deck (unmatched.cards zmGV / version 8AgKtkkwX) — server hero skull-kid
    // (issue #663 ↔ engine #449, engine issue #448). The COUNTDOWN deck: a public
    // TIME dial ticks 5 -> 0 and the Clock Tower detonates for 5 on every opposing
    // fighter.
    //
    // ATTRIBUTION points at the AUTHORS' the-unmatched.club publication, not the
    // unmatched.cards mirror the engine converted from (#665). Both pages are the
    // same deck by the same authors; the club is where the FINISHED art this
    // snapshot ships was published, so that is the page a reader should land on.
    // `sourceUrl` wins over the id-derived unmatched.cards deep-link in
    // deckAttributionHref, so every surface that credits this deck (the /pro
    // roster tile, the /pro/game hero splash) links to the club — `original`
    // stays off because the unmatched.cards page really does exist, it is just
    // not the credit. The exact rules version the engine read (8AgKtkkwX) is
    // recorded in the snapshot's `note` and in evergreen manifest.json instead.
    //
    // Graduated from the lab 2026-09-05 alongside the engine's tier promotion
    // (engine #551 — the TIME countdown dial settled in live play).
    id: "zmGV",
    name: "Skull Kid (Majora's Mask)",
    hero: "Skull Kid",
    // Co-authored on the source page: "This deck was created in collaboration with
    // the user DreamCarver."
    author: "AndSushi + DreamCarver",
    likes: 10,
    // Majora purple, off the deck's own cardback (the source deck's highlightColour).
    highlightColour: "#2e0e4e",
    // Repo-relative (Kenshiro/Luke/Vader precedent): the author's own cardback,
    // mirrored off i.imgur.com so the tile renders on localhost and preview builds
    // and the deck stays evergreen — the same file zmGV's appearance block hotlinks.
    cardbackUrl: "/evergreen-decks/art/zmGV/cardback.webp",
    sourceUrl: "https://www.the-unmatched.club/c/heroes/skull-kid-the-legend-of-zelda.2748",
  },
  {
    // Pro deck (unmatched.cards 37z5 / version OGgotQEeJ "Rework") — server hero
    // cecil-palmer (issue #668 ↔ engine #456, engine issue #455). The BROADCAST
    // TOKEN deck: a public 0→6 dial that Cecil earns by ending movement on
    // multi-zone spaces and SPENDS to buy attack range.
    //
    // `sourceUrl` is the AUTHOR'S OWN publication on the-unmatched.club, not the
    // unmatched.cards mirror the rules text was converted from — the #665 rule, and
    // the club is where the finished art this deck ships was published.
    // `deckAttributionHref` prefers an explicit `sourceUrl` over the id-derived
    // link, so this one field credits the club on the tile, the hero preview modal
    // and the splash at once. `original` stays off: the unmatched.cards page is real,
    // it just isn't the credit.
    //
    // Graduated from the lab 2026-09-05 alongside the engine's tier promotion
    // (engine #551 — the BROADCAST dial settled in live play).
    id: "37z5",
    name: "Cecil Palmer (Welcome To Night Vale)",
    hero: "Cecil Palmer",
    author: "AndSushi",
    likes: 24,
    // Night Vale violet, off the deck's own `appearance.highlightColour`.
    highlightColour: "#653e7a",
    // Repo-relative (Kenshiro/Skull Kid precedent): the author's own cardback,
    // mirrored off the imgur file BOTH publications point at — the club's `cardsBack`
    // and 37z5's `appearance.cardbackUrl` are two URLs for the same bytes (identical
    // md5), so there was no version to choose between.
    cardbackUrl: "/evergreen-decks/art/37z5/cardback.webp",
    sourceUrl: "https://www.the-unmatched.club/c/heroes/cecil-palmer.13514",
  },
  {
    // Boba Fett — the-unmatched.club deck 7289 by Inforce (issue #671 ↔ engine
    // #477, epic engine#464). The BOUNTY deck: BOUNTY cards stay in play tucked
    // under an OPPONENT'S hero card, two combat cards scale on how many are down,
    // and Boba "collects" by firing one tucked effect whenever he damages that hero.
    //
    // TUC decks have no unmatched.cards page, so `original: true` suppresses the
    // lobby deep-link and `sourceUrl` credits the club (Vader / Maul / Luke
    // precedent). Graduated from the lab 2026-09-13 alongside the engine's tier
    // promotion (engine #575 — a tier-only change: the one known engine limit,
    // the two-Boba pile collision #481, closed at v0.60.0, and all six author
    // rulings are answered in the rules header).
    id: "boba-fett",
    name: "Boba Fett",
    hero: "Boba Fett",
    author: "Inforce",
    likes: 0,
    // The author's own green, off the hero card's heal dial and the BOUNTIES rule
    // card (`appearance.contentBg` #028000). Luke's is a much darker forest green.
    highlightColour: "#028000",
    original: true,
    // Repo-relative (Kenshiro/Skull Kid/Cecil precedent): the author's own cardback,
    // mirrored off i.imgur.com so the tile renders on localhost and preview builds.
    // It is the ONLY art this deck ships — the 14 card faces render from the
    // generated template until the deck-art pipeline ticket lands, because the
    // author's faces are scraped third-party images across eight hosts.
    cardbackUrl: "/evergreen-decks/art/boba-fett/cardback.webp",
    sourceUrl: "https://www.the-unmatched.club/c/heroes/boba-fett.7289",
  },
  {
    // Ellen Ripley — Aliens, the-unmatched.club deck 2304 by MrBrownieDL (issue
    // #681 ↔ engine #494). Ripley is RANGED with Newt at her side, and the deck's
    // signature is *GET BEHIND ME*: the two may swap spaces mid-combat and THE
    // OTHER FIGHTER BECOMES THE DEFENDER — protocol v34's one new event.
    //
    // Club-only, like Boba: no unmatched.cards page exists, so `original: true`
    // suppresses the lobby deep-link and `sourceUrl` credits the club (Vader /
    // Maul / Luke / Boba precedent). Graduated from the lab 2026-09-08 alongside
    // the engine's tier promotion (engine #557 — the defender swap and the
    // prompting death reaction settled in live play).
    id: "ellen-ripley",
    name: "Ellen Ripley (Aliens)",
    hero: "Ellen Ripley",
    author: "MrBrownieDL",
    likes: 0,
    // The author's own deep Nostromo purple, off the card faces' banner panel and
    // the cardback. No sibling tile sits this far into violet — Skull Kid's Majora
    // purple (#2e0e4e) is darker and bluer.
    highlightColour: "#3b1d63",
    original: true,
    // Repo-relative (Kenshiro/Skull Kid/Cecil/Boba precedent): the author's own
    // cardback, mirrored off i.imgur.com so the tile renders on localhost and
    // preview builds and the deck stays evergreen.
    cardbackUrl: "/evergreen-decks/art/ellen-ripley/cardback.webp",
    sourceUrl: "https://www.the-unmatched.club/c/heroes/ellen-ripley.2304",
  },
  {
    // Appa + Momo — unmatched.cards deck jw9q by JBentz (issue #737 ↔ engine
    // #522/#525). Appa is LARGE with reach and out-zones for +1; Momo is a SMALL
    // sidekick at move 3. The deck's signature is *Hallucinations*, the second
    // card ever to emit protocol v34's `COMBAT_DEFENDER_CHANGED` — and the first
    // to fire it at the OPPONENT's fighters rather than its own.
    //
    // A real unmatched.cards page exists, so NO `original` flag: the lobby tile's
    // attribution deep-links to unmatched.cards/decks/jw9q on its own.
    //
    // Graduated from the lab 2026-11-13 alongside the engine's tier promotion
    // (engine #1049 — the author's 2026-10-01 rebalance and the Hallucinations
    // fixes settled in live play).
    id: "jw9q",
    name: "Appa",
    hero: "Appa",
    author: "JBentz",
    likes: 1,
    // The deep Air Nomad blue sampled off the author's own cardback spiral. The
    // nearest sibling blues are lighter (#236aa4) or more violet (#3657ae).
    highlightColour: "#184a88",
    // Repo-relative (Kenshiro/Skull Kid/Cecil/Boba/Ripley precedent): the author's
    // own cardback, self-hosted so the tile renders on localhost and preview builds.
    cardbackUrl: "/evergreen-decks/art/appa/cardback.webp",
  },
  {
    // Jason Voorhees — unmatched.cards deck DOPE, Hubaris's HSR remaster (issue #749 ↔
    // engine #541/#543). Graduated from the lab 2026-09-08 alongside the engine's
    // tier promotion (engine #563 — the author's playtest came back clean once
    // `resolveOrder:'LAST'` landed as engine #560). No `original` flag — the tile
    // deep-links to unmatched.cards/decks/DOPE.
    id: "DOPE",
    name: "Jason Voorhees",
    hero: "Jason Voorhees",
    author: "Hubaris",
    likes: 25,
    highlightColour: "#55ee39",
    // Repo-relative (Kenshiro/Skull Kid/Cecil/Boba/Ripley precedent): self-hosted so
    // the tile renders on localhost and preview builds. The card art, cardback and
    // hero render are the author's own finished renders, published via Calton
    // White's the-unmatched.club deck 13452
    // (https://www.the-unmatched.club/c/heroes/jason-voorhees.13452) and mirrored
    // into public/evergreen-decks/art/DOPE per the #446 self-hosting rule (upstream
    // they are i.ibb.co hotlinks). All 13 faces carry the author's renders — Calton
    // published the two schemes (FURIOUS ZEAL, GRIM OMEN) in a later club update,
    // mirrored at the same 1116 width as the rest but upscaled from their
    // 464×640 sources (a lower-resolution upload; a re-export would sharpen them).
    // Attribution stays this deck's unmatched.cards page — no `sourceUrl`, the club
    // is the art source only (#665 is the inverse shape).
    cardbackUrl: "/evergreen-decks/art/DOPE/cardback.webp",
  },
  {
    // Leon S. Kennedy — unmatched.cards deck NQ5XP, Grovelsey's Resident Evil 4
    // deck (issue #780 ↔ engine #566). Graduated from the lab 2026-09-15
    // alongside the engine's tier promotion (engine #600 — a tier-only change).
    // Frozen by the author after the lab playtest (issue #808 ↔ engine #579,
    // 2026-09-13: LE5 - submachine Gun, Shop - BlackTail Handgun). FINAL art: all 15 card
    // illustrations and the cardback are the author's own, published on their
    // the-unmatched.club deck (hero 14131 — now the canonical source; the
    // unmatched.cards NQ5XP payload is stale) and mirrored into
    // public/evergreen-decks/art/NQ5XP per the #446 self-hosting rule (upstream
    // they are i.ibb.co hotlinks). They are illustrations the template draws
    // inside the frame, so they wire as imageUrl only, never cardImage.
    //
    // `sourceUrl` is the club deck the author's final version is published on
    // (club account "Jah"; Cecil precedent, the #665 rule): `deckAttributionHref`
    // prefers it over the id-derived unmatched.cards link, so it credits the club
    // on the tile, the preview modal and the splash.
    // `original` stays off — the unmatched.cards page is real, it just isn't the
    // credit.
    id: "NQ5XP",
    name: "Leon S. Kennedy",
    hero: "Leon S. Kennedy",
    author: "Grovelsey",
    likes: 0,
    // The deck's own borderColour from the author's appearance block.
    highlightColour: "#273d2c",
    // Repo-relative (Kenshiro/Skull Kid/Cecil/Boba/Ripley precedent): the author's
    // own cardback from the club deck, self-hosted so the tile renders on
    // localhost and preview builds.
    cardbackUrl: "/evergreen-decks/art/NQ5XP/cardback.webp",
    sourceUrl: "https://www.the-unmatched.club/c/heroes/leon-s-kennedy.14131",
  },
  {
    // The Narrator — unmatched.cards VERSION id 5jBEXsA55e (the family id
    // mGY6w 404s), Inforce's deck (issue #844 ↔ engine PR #596). Served at
    // tier `lab`. PAIRED with the engine's `feature/narrator` branch
    // (b6958dc, deck-only conversion): this client PR is DRAFT against
    // feature/narrator and pair-merges with it, so the deck only appears on
    // the deployed roster once both halves land on main. Art: 13 faces plus
    // the cardback self-hosted under public/evergreen-decks/art/narrator
    // (#733/#734 plus one payload mirror and the cardback from the deck's
    // appearance block) — repo-relative so the tile renders on localhost and
    // preview builds. Token art corrected in #857: inforce flagged the #855
    // crops (ArtGen pipeline run) as the wrong art, so both tokens are now
    // re-cropped from the deck's own club-export illustration (the Rising
    // Action art, i.imgur.com/8l65WR1.jpeg, referenced by the club payload).
    sourceUrl: "https://www.the-unmatched.club/c/heroes/the-narrator.13659",
    id: "5jBEXsA55e",
    name: "The Narrator",
    hero: "The Narrator",
    author: "Inforce",
    likes: 0,
    highlightColour: "#000ecc",
    lab: true,
    tier: "lab",
    // Repo-relative (Kenshiro/Skull Kid/Cecil/Boba/Ripley precedent): the
    // author's own cardback, mirrored from the deck's appearance block.
    cardbackUrl: "/evergreen-decks/art/narrator/cardback.webp",
  },
  {
    // Frankestein [sic — the author's spelling, both language versions] —
    // unmatched.cards xd9Qk (serves the English version W6PG_H2D9b), author
    // GabbyTheFlower (issue #1332 ↔ engine #833, PR #837 @c1936b9). Served at
    // tier `lab`. PAIRED with the engine's `feature/frankenstein` train: this
    // client PR targets feature/frankenstein-client and pair-merges with it. Art: the 11 faces
    // (full composed renders via cardImage, The Narrator #859 shape) plus the
    // hero/sidekick card are cropped from the author's card sheet posted
    // 2026-10-03 in Discord #pro-deck-request thread 1555777265592307863; the
    // payload's hot-linked film-still imageUrls are NOT used. Cardback: the
    // author's appearance.cardbackUrl upload (1488x2079, sharper than the sheet
    // crop) — the author credits "whoever made the card back", designer unknown.
    id: "xd9Qk",
    name: "Frankestein",
    hero: "Frankestein",
    author: "GabbyTheFlower",
    likes: 0,
    highlightColour: "#3d493c",
    lab: true,
    tier: "lab",
    // Repo-relative (Narrator precedent): the author's cardback upload, mirrored.
    cardbackUrl: "/evergreen-decks/art/frankenstein/cardback.webp",
  },
  {
    // Superman (SnarkKnight, "Fully Arted - V1.0"): issue #1430 ↔ engine E1 #870 / E1b #872 /
    // E2 #874 (PRs #871/#873/#875, feature/superman). Rights confirmed by the author
    // (2026-10-17). Lab tier. Repo-relative cardback (Narrator precedent): the author's upload, mirrored.
    id: "5zMj",
    name: "Superman",
    hero: "Superman",
    author: "SnarkKnight",
    likes: 0,
    highlightColour: "#437f8f",
    lab: true,
    tier: "lab",
    cardbackUrl: "/evergreen-decks/art/superman/cardback.webp",
  },
  {
    // Xenomorph — the-unmatched.club deck 13536 by MrBrownieDL (issue #1453 ↔ engine
    // E1/E2/E3 #918/#919/#920, feature/xenomorph; PAIRED, train PRs #917 ↔ #1451).
    // Club-only, like Ripley: `original: true` suppresses the unmatched.cards deep-link
    // and `sourceUrl` credits the club. Lab tier. The export's card border (#f6e8dd) is
    // near-white, so the tile takes the cardback's dominant dark green instead.
    id: "xenomorph",
    name: "Xenomorph",
    hero: "Xenomorph",
    author: "MrBrownieDL",
    likes: 0,
    highlightColour: "#0b3210",
    original: true,
    lab: true,
    tier: "lab",
    // Repo-relative (Ripley precedent): the author's own cardback, mirrored off imgur.
    cardbackUrl: "/evergreen-decks/art/xenomorph/cardback.webp",
    sourceUrl: "https://www.the-unmatched.club/c/heroes/xenomorph.13536",
  },
  {
    // William Afton / Springtrap — the-unmatched.club deck 14750 by bobafettIG88 (issue
    // #1530 ↔ engine #1018/#1019, William Afton train). Club-only: `original: true`
    // suppresses the unmatched.cards deep-link and `sourceUrl` credits the club. Lab tier.
    // Tile colour = the cardback's dominant purple (#5e255f).
    id: "william-afton",
    name: "William Afton",
    hero: "William Afton",
    author: "bobafettIG88",
    likes: 0,
    highlightColour: "#5e255f",
    original: true,
    lab: true,
    tier: "lab",
    cardbackUrl: "/evergreen-decks/art/william-afton/cardback.webp",
    sourceUrl: "https://www.the-unmatched.club/c/heroes/william-afton.14750",
  },
  {
    // Pro deck (unmatched.cards 1y_5 / version NVDqtJ4W-) — server hero pomni (issue
    // #1623 ↔ engine #1056, PAIRED with the engine's feature/pomni train). Pomni + Jax
    // and a five-card double-sided Adventure side deck. Real unmatched.cards page, so
    // no `original`; `sourceUrl` pins the version the engine converted from. Tile
    // colour is the deck's own border pink; the cardback is the author's `cardsBack`,
    // self-hosted (Kenshiro precedent, same author).
    id: "1y_5",
    name: "POMNI",
    hero: "Pomni",
    author: "Calton_White",
    likes: 0,
    highlightColour: "#f737ea",
    lab: true,
    tier: "lab",
    cardbackUrl: "/evergreen-decks/art/1y_5/cardback.webp",
    sourceUrl: "https://unmatched.cards/decks/1y_5/versions/NVDqtJ4W-",
  },
  {
    // Harry Dresden — the-unmatched.club deck 2865 (issue #1718 ↔ engine #1092, train
    // feature/dresden). Club-only: `original: true` suppresses the unmatched.cards
    // deep-link and `sourceUrl` points at the club page. The art is uncredited third-party
    // work with its licence unresolved (R7), so the deck is LAB ONLY and the tile credits
    // the club page rather than a person. Tile colour = the cardback's red pentacle.
    id: "harry-dresden",
    name: "Harry Dresden",
    hero: "Harry Dresden",
    author: "the-unmatched.club community",
    likes: 0,
    highlightColour: "#c8202a",
    lab: true,
    tier: "lab",
    original: true,
    cardbackUrl: "/evergreen-decks/art/harry-dresden/cardback.webp",
    sourceUrl: "https://www.the-unmatched.club/c/heroes/harry-dresden-the-dresden-files.2865",
  },
];
