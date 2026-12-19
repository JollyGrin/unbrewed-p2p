/**
 * Harry Dresden's Kinetic Rings, at the two prompts the engine opens about it
 * (issue #1752 ↔ engine #1119 / #1111).
 *
 * 1. THE PLACEMENT PROMPT. "When you draw a card, you may place it here": a YES_NO whose
 *    PUBLIC description names no card ("Place the drawn card on Kinetic Rings"). Only the
 *    drawer's option labels name it ("Place <title> on Kinetic Rings" / "Keep <title> in
 *    hand"). The wire carries no instance id, so the drawn card is found by TITLE in the
 *    drawer's own hand: every copy of a title has the same face and the same BOOST, so any
 *    copy answers the question the player is asking, "what would I give up, and how much
 *    BOOST does it add to the release?". The author could not remember each BOOST.
 * 2. THE RELEASE OFFER. A CHOOSE_OPTION ("Discard Kinetic Rings: deal N damage …") asked on
 *    Dresden's own turn. It is a free bonus, like the dock's "Release Kinetic Rings" row,
 *    and the option text alone does not say so.
 *
 * Pure and view-shaped: no React, no protocol change. Both helpers answer null for every
 * other prompt in every other game, so callers can compute them unconditionally.
 */
import type { CardInstanceId, CardMeta, PlayerId, ViewPrompt } from "./protocol";

/** What the placement prompt's "yes" label ends with ("Place {card} on Kinetic Rings"). */
const PLACE_SUFFIX = " on Kinetic Rings";
const PLACE_PREFIX = "Place ";

export interface DrawnCardPlacement {
  /** a copy of the drawn card in the viewer's hand (all copies share face and BOOST) */
  instance: CardInstanceId;
  title: string;
  /** the card's BOOST, or null when the printed card has none */
  boost: number | null;
}

/** The title out of a "Place <title> on Kinetic Rings" label, or null. */
const placedTitle = (label: string): string | null =>
  label.startsWith(PLACE_PREFIX) && label.endsWith(PLACE_SUFFIX) && label.length > PLACE_PREFIX.length + PLACE_SUFFIX.length
    ? label.slice(PLACE_PREFIX.length, label.length - PLACE_SUFFIX.length)
    : null;

/**
 * The drawn card a Kinetic Rings placement prompt is asking about, for the seat that is
 * choosing; null for any other prompt, any other seat, or when the card is not in the
 * hand (a reconnect mid-prompt, or a label this build does not know).
 */
export const kineticRingsPlacement = (
  prompt: Pick<ViewPrompt, "kind" | "player" | "options"> | null | undefined,
  you: PlayerId,
  hand: readonly CardInstanceId[],
  catalog: Record<string, CardMeta>
): DrawnCardPlacement | null => {
  if (!prompt || prompt.kind !== "YES_NO" || prompt.player !== you) return null;
  const title = prompt.options.map((o) => (o.id === "yes" ? placedTitle(o.label) : null)).find((t) => t !== null);
  if (!title) return null;
  // the catalog is keyed by definition id; an instance id is `<defId>#<n>`
  const instance = hand.find((c) => catalog[c.split("#")[0]]?.title === title);
  if (!instance) return null;
  return { instance, title, boost: catalog[instance.split("#")[0]]?.boost ?? null };
};

/** The release offer's first option reads "Discard Kinetic Rings: deal N damage …". */
const RELEASE_OPTION = "Discard Kinetic Rings:";

/** One line saying the release offer is free, or null when this is not that prompt. */
export const kineticRingsReleaseLine = (
  prompt: Pick<ViewPrompt, "kind" | "options"> | null | undefined
): string | null =>
  prompt?.kind === "CHOOSE_OPTION" && prompt.options.some((o) => o.label.startsWith(RELEASE_OPTION))
    ? "Free: releasing the Rings does not use an action."
    : null;
