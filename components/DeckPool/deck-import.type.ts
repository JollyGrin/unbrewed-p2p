import { DateString, HexColorString, ValidUrlString } from "@/lib/generic.type";
// type-only: position.type imports DeckImportCardType back from here, and
// erasing both sides keeps that cycle out of the emitted module graph.
import type { SavedToken } from "@/components/Positions/position.type";
// type-only: the cosmetic ladder's tier names live with the ladder itself
// (lib/pro/cosmetics.ts), so a re-tune can never leave this field behind.
import type { CosmeticRimTier } from "@/lib/pro/cosmetics";
import type { DeckSource } from "@/lib/deckAnalytics";

export type DeckImportType = {
  bgg_link: string | null;
  created_on: DateString;
  deck_first_published_on: DateString;
  deck_data: DeckImportDataType;
  deck_published: boolean;
  family_id: string;
  id: string;
  liked: boolean;
  likes: Number;
  name: string;
  note: string;
  published: boolean;
  published_on: DateString;
  /**
   * The deck's page on the site it was imported from: unmatched.cards (stamped
   * by fetchDeckById), Unmatched Labs (the share link), or an external
   * attribution page such as the-unmatched.club. Optional and additive: mirrors
   * the `sourceUrl` on PopularDeckMeta so the committed snapshot is
   * self-describing. Sandbox telemetry reads it (lib/deckSource.ts); decks with
   * none report no source.
   */
  sourceUrl?: string;
  /**
   * Token loadout for this deck: starring it and joining a game spawns these
   * on the board automatically (GameShell), so a sandbox player stops
   * rebuilding the same markers every session. Edited in /bag.
   *
   * Optional and additive — decks without it behave exactly as before, and
   * because decks serialize whole these ride through export/import untouched.
   * Image tokens are URLs only, never base64: DECKS is capped at ~5MB and the
   * position blob is rebroadcast over the websocket on every action.
   */
  savedTokens?: SavedToken[];
  /**
   * Preferred player color for this deck; tints the spawned tokens. Typed as
   * a plain string (not HexColorString) because it is copied straight into
   * PositionBlob.color, which the relay carries untyped.
   */
  savedTokenColor?: string;
  /**
   * Unmatched Labs components (#1001) this import put into `savedTokens`, by
   * the Labs figure id, with the image each one had. A refresh uses it to find
   * those tokens again (the hosted image url changes on every republish, so
   * the url alone can't) — to swap their images and to append new ones —
   * without ever touching a token the player added.
   */
  labsComponents?: LabsComponentRecord[];
  /**
   * How this deck came into the bag (#1512): the `source` of its `deck_added`
   * event, stamped by `pushDeck`. Optional and additive — absent on decks added
   * before it existed, and on bulk imports, which keep whatever they carried.
   */
  addSource?: DeckSource;
  tags: string[];
  updated_on: DateString;
  user: string;
  version_id: string;
  version_name: string;
  versions: DeckImportVersionType[];
};

export type LabsComponentRecord = {
  /** the Labs figure id */
  key: string;
  kind: "dial" | "piece" | "token" | "figure";
  /** the image url the token was given */
  url: string;
  /**
   * A `figure`/`token` component that is a fighter's own standee art: the
   * hero, the sidekick, or an index into `deck_data.extraCharacters`. The
   * saved token itself never says whose it is (the sandbox wire shape stays).
   */
  fighter?: "hero" | "sidekick" | number;
};

export type DeckImportDataType = {
  appearance: DeckImportAppearanceType;
  cards: DeckImportCardType[];
  hero: DeckImportHeroType;
  sidekick: DeckImportSidekickType;
  /**
   * Every sidekick the player can CHOOSE between at game start (issue #1717 ↔
   * engine #1087, protocol v42; Harry Dresden: Mouse or Karrin Murphy). Absent for
   * the usual one-sidekick deck. Pro reads it only to find a chosen sidekick's
   * token art by name (useProCardArt `sidekickTokenFor`); `sidekick` stays the
   * primary entry every other surface reads.
   */
  sidekickOptions?: DeckImportSidekickType[];
  name: string;
  ruleCards?: DeckImportRuleCardType[];
  /**
   * Printed cards that are NOT part of the shuffled deck (issue #671) — a card
   * some other card NAMES and the engine can put into a combat, but which is
   * never drawn, never counted in the 30, and has no entry in `cards`. Boba
   * Fett's SEISMIC CHARGE is the first: *Slave I* opens a real combat with it.
   *
   * Kept as a SEPARATE array, not a `quantity: 0` member of `cards`, because
   * `cards` is the deck: it drives the sandbox pool, the deck-stats breakdown,
   * the preview list and the rules-lock digest, and none of those should move
   * because a linked card exists. Art resolution merges the two (see
   * useProCardArt) so a face still renders when the engine names one.
   */
  extraCards?: DeckImportCardType[];
  /**
   * Character cards beyond the primary hero + sidekick (issue #500) — e.g.
   * Skeleton King's two summonable skeleton types, Victor Frankenstein's
   * Monster, One Punch Man's Genos. unmatched.cards' Maker emits them as
   * hero/sidekick PAIRS, reusing the same two shapes, and most carry the
   * builder's empty sidekick stub (`{ name: "Sidekick", quantity: 0 }`) —
   * see `hasSidekick` before rendering the sidekick half.
   */
  extraCharacters?: DeckImportExtraCharacterType[];
};

export type DeckImportExtraCharacterType = {
  hero: DeckImportHeroType;
  sidekick: DeckImportSidekickType;
};

export type DeckImportAppearanceType = {
  borderColour: HexColorString;
  cardbackUrl: string;
  highlightColour: HexColorString;
  isPNP: boolean;
  patternName: string;
};

export type UnmatchedCardType = "scheme" | "defence" | "versatile" | "attack";

/**
 * Whole-card image reference. When present on a card, the face IS this
 * image (rendered by Card instead of the generated SVG template).
 * URLs only — never base64: the whole pool is rebroadcast over the
 * websocket on every action, and localStorage is capped at ~5MB.
 */
export type CardImageRef = {
  url: string;
  /** sprite-sheet support (Tabletop Simulator exports): omit for single-card images */
  cols?: number;
  rows?: number;
  /** 0-based cell index within the sheet */
  index?: number;
  /**
   * The FILE is a landscape card saved a quarter turn round in a portrait frame
   * (POMNI's Adventure / Reward faces, #1623): "ccw" = turn it a quarter turn
   * counter-clockwise to read it. A property of the upload, so it lives beside the
   * url and every renderer that draws the image turns it. Single images only.
   */
  turn?: "ccw";
};

export type DeckImportCardType = {
  afterText: string;
  basicText: string;
  boost: number;
  characterName: string;
  duringText: string;
  imageUrl: ValidUrlString;
  immediateText: string;
  quantity: number;
  title: string;
  type: UnmatchedCardType;
  value: number | null;
  cardImage?: CardImageRef;
  /**
   * Face-down art for this card. Card-level (not deck-level) because
   * pooled cards detach from deck_data and sync whole over the websocket.
   */
  cardBackUrl?: string;
  /**
   * Hero/rule cards ride along in TTS imports but must not be shuffled
   * into the draw deck. makeDeck skips cards with this flag.
   */
  isCharacterCard?: boolean;
  /**
   * For a deck whose sidekick is chosen at setup (`deck_data.sidekickOptions`,
   * Harry Dresden): the `name` of the option whose pick puts this card in the
   * deck. Absent = a shared card, in the deck whichever sidekick is chosen. Part
   * of the rules lock (scripts/lib/deckManifest.js).
   */
  sidekickOption?: string;
  /**
   * Cosmetic metal-rim tier — the shared bronze/silver/antiqued-gold/iridescent
   * ladder of epic #610, the same four the fighter token wears. CLIENT-RENDER
   * ONLY: never present in deck JSON, never sent over the wire, stamped onto a
   * resolved card by the cosmetics seam (`lib/pro/cardAppearance.ts`) and read
   * by nothing but a renderer. The import is type-only, so this file gains no
   * runtime dependency on /pro.
   */
  cosmeticRimTier?: CosmeticRimTier;
};

export type PoolCardType = Omit<DeckImportCardType, "quantity">;

export type DeckImportHeroType = {
  hp: number;
  isRanged: boolean;
  move: number;
  name: string;
  specialAbility: string;
  quote?: string;
  /**
   * Portrait art for this fighter's board token, clipped into the circle on the
   * Pro board (see ProBoard.fighterToken + lib/pro/useProCardArt). Optional and
   * additive: only the evergreen decks with painted token art set it; converted
   * decks omit it and render initials-only exactly as before.
   */
  tokenImageUrl?: string;
};

export type DeckImportSidekickType = Omit<
  DeckImportHeroType,
  "hp" | "specialAbility" | "move"
> & {
  hp: number | null;
  quantity: number | null;
  quote: string;
};

export type DeckImportRuleCardType = {
  content: string;
  title: string;
};

export type DeckImportVersionType = {
  created_on: DateString;
  id: string;
  name: string;
  published: boolean;
  updated_on: DateString;
  version_name: string;
};
