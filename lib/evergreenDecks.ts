/**
 * Evergreen decks: ids with rule enforcement in Unbrewed Pro. For these, the
 * rules-locked snapshot in /public/evergreen-decks is the source of truth
 * EVERYWHERE — sandbox included. Pro's engine froze the deck's rules at
 * conversion time, so upstream edits on unmatched.cards must not change what
 * the sandbox deals either; sandbox and pro stay in parity by construction.
 *
 * Everything else keeps the old behavior: live API first (latest deck
 * version), snapshot as an availability fallback.
 *
 * Derived from HERO_DECK_IDS (lib/pro/useProCardArt.ts) — the one hero<->deck
 * mapping for every hero with rules in unbrewed-pro-server — so this set
 * never drifts out of sync with the Pro roster. Add a hero there (plus its
 * snapshot + manifest entry in /public/evergreen-decks) and it shows up here
 * automatically.
 */
import axios from "axios";
import { DeckImportType } from "@/components/DeckPool/deck-import.type";
import { POPULAR_DECKS } from "@/lib/constants/top-decks";
import { HERO_DECK_IDS } from "@/lib/pro/useProCardArt";

export const EVERGREEN_DECK_IDS = new Set<string>(Object.values(HERO_DECK_IDS));

/**
 * Pro-only decks: rules-enforced in Pro, but their snapshot CANNOT be dealt by
 * hand, so every surface that deals a deck without the rules engine (the
 * sandbox bag, /table, /connect, invites and deck links, IRL Mode) leaves them
 * out. Pro reads the snapshot directly (useProCardArt, useDeckPreview) and is
 * unaffected.
 *
 * Harry Dresden (#1718) chooses Mouse or Karrin Murphy at setup and the engine
 * builds his 30 from that pick. His snapshot lists all 34 printed copies (both
 * sidekicks' cards), so a hand-dealt game would shuffle the unchosen
 * sidekick's cards in too.
 */
export const PRO_ONLY_DECK_IDS: ReadonlySet<string> = new Set(["harry-dresden"]);

/**
 * Thrown by `fetchDeckById` for a Pro-only deck. Its message is the toast a
 * caller shows instead of its generic "try again" line (`proOnlyMessage`);
 * deck analytics record it as `pro_only` (lib/deckAnalytics `failureReason`).
 */
export class ProOnlyDeckError extends Error {
  constructor(id: string) {
    super(`${id} can only be played in Pro: its sidekick is chosen when the game starts`);
    this.name = "ProOnlyDeckError";
  }
}

/** The player-facing reason when `err` is a Pro-only refusal, else null. */
export const proOnlyMessage = (err: unknown): string | null =>
  err instanceof ProOnlyDeckError ? err.message : null;

// The deck-fetch CORS proxy now lives in the engine server (folded in from the
// standalone unbrewed-api Vercel app): same path, same body, CORS-open for GET.
// NEXT_PUBLIC_DECK_API_URL can override for local-engine testing, but note it's
// build-time-inlined (same caveat as NEXT_PUBLIC_PRO_WS_URL), so the fallback
// must stay the prod engine URL.
export const DEFAULT_DECK_API =
  process.env.NEXT_PUBLIC_DECK_API_URL ??
  "https://engine.unbrewed.xyz/api/unmatched-deck/";

const fromSnapshot = (id: string) =>
  axios.get<DeckImportType>(`/evergreen-decks/${id}.json`).then((r) => r.data);
const fromApi = (id: string) =>
  axios.get<DeckImportType>(DEFAULT_DECK_API + id).then((r) => r.data);

// Unbrewed evergreen originals: ids that are ours, with no unmatched.cards page.
const ORIGINAL_DECK_IDS = new Set(
  POPULAR_DECKS.filter((d) => d.original).map((d) => d.id),
);

/**
 * Record where an unmatched.cards deck lives, so sandbox telemetry can link it
 * (lib/deckSource.ts). An existing `sourceUrl` (a the-unmatched.club
 * attribution) is kept, and an original never gets a link to a page that
 * doesn't exist.
 */
const withSourceUrl = (deck: DeckImportType): DeckImportType =>
  deck.sourceUrl || !deck.family_id || ORIGINAL_DECK_IDS.has(deck.id) || ORIGINAL_DECK_IDS.has(deck.family_id)
    ? deck
    : { ...deck, sourceUrl: `https://unmatched.cards/decks/${deck.family_id}` };

export const fetchDeckById = async (id: string): Promise<DeckImportType> => {
  // Every caller deals the result by hand (see PRO_ONLY_DECK_IDS).
  if (PRO_ONLY_DECK_IDS.has(id)) throw new ProOnlyDeckError(id);
  if (EVERGREEN_DECK_IDS.has(id)) {
    try {
      return withSourceUrl(await fromSnapshot(id));
    } catch (err) {
      console.warn("evergreen snapshot missing, falling back to deck api", err);
      return withSourceUrl(await fromApi(id));
    }
  }
  try {
    return withSourceUrl(await fromApi(id));
  } catch (err) {
    console.warn("deck api failed, trying bundled snapshot", err);
    return withSourceUrl(await fromSnapshot(id));
  }
};
