/**
 * Hero-state flag registry (issue #329). ONE source of truth mapping a public
 * per-player engine `flag` (PlayerView.flags — see protocol.ts; set via the
 * engine `setFlag` op) to its two client surfaces:
 *
 *  - `nameplate` — the always-visible HUD player-card pill (ProHud <FlagChip>).
 *  - `token`     — a corner badge on the fighter's board token (ProBoard).
 *  - `tokenArt`  — a per-state swap of the HERO token's PORTRAIT art (issue #330),
 *                  not just a badge overlay. The deck JSON's fixed `tokenImageUrl`
 *                  stays the default; this override picks a state-specific portrait.
 *
 * A single registry entry lights up ALL THREE surfaces, so a new flag-driven hero
 * state needs only an entry here (+ optionally a bespoke nameplate glyph in
 * ProHud's FLAG_CHIP_ICONS) — ZERO ProHud/ProBoard component changes. This
 * replaces the split systems that predated it: the nameplate-only FLAG_HUD_CHIPS
 * and the token-only, Malfurion-hardcoded druidFormTokenBadge.
 *
 * Two shapes of state are expressed with the same fields:
 *
 *  - Standalone two-state flag (Thetis tide): one entry whose `token.off` /
 *    `nameplate.showWhenAbsent` describe the ABSENT variant, so the surfaces
 *    still render (LOW TIDE) when the flag is off.
 *  - Exclusive group (Malfurion druid forms): several entries sharing a `group`,
 *    of which exactly one is active — the one whose flag is set, or the
 *    `isDefault` entry when none is (an older snapshot may omit the form flag;
 *    Night Elf is the useful default so the surfaces still answer "what form?").
 */
import { CardInstanceId, PileEntry, PlayerId, ViewFighter } from "./protocol";

/** Board-token corner badge presentation (icon + label + colors). */
export interface FlagTokenBadge {
  icon: string;
  label: string;
  title: string;
  bg: string;
  color: string;
  /** draw `label` next to the icon on the board token. Numeric states (a counter
   *  or a set-aside pile) set this so the LIVE VALUE reads off the board itself
   *  rather than only out of the badge tooltip; word-labelled flag states
   *  ("Bear", "High") leave it off — the icon carries them and the words would
   *  not fit the rim badge. */
  showLabel?: boolean;
}

/** HUD nameplate pill presentation for a flag's on/off words. */
export interface FlagNameplate {
  onLabel: string;
  offLabel: string;
  /** render `offLabel` when the flag is absent (public two-state mechanics like
   *  tide). Ignored for exclusive-group entries (the active member always shows
   *  its `onLabel`). */
  showWhenAbsent: boolean;
  /** long-form sentence surfaced as the pill's native `title` tooltip. The label
   *  itself stays short upper-case — the pill is flexShrink: 0 and would never
   *  wrap, so anything explanatory lives here instead. */
  title?: string;
}

export interface HeroStateFlag {
  /** the PlayerView `flags` key this state reads. */
  flag: string;
  /** hero ids the state applies to (the "has the mechanic" gate). An absent flag
   *  on any other hero means nothing, so the state never renders there. */
  heroes: string[];
  /** exclusive-group id: entries sharing it are mutually exclusive; exactly one
   *  renders — the set flag's, or the group's `isDefault`. Omit for standalone
   *  two-state flags. */
  group?: string;
  /** within a group, the entry to show when NONE of the group's flags is set. */
  isDefault?: boolean;
  /** HUD nameplate pill; omit for token-only states. */
  nameplate?: FlagNameplate;
  /** board-token badge (`on` = flag set, `off` = absent variant for two-state
   *  flags); omit for nameplate-only states. */
  token?: { on: FlagTokenBadge; off?: FlagTokenBadge };
  /** per-state HERO-token PORTRAIT art (issue #330): swaps the token image, not
   *  just a corner badge. `on` = flag set, `off` = absent variant. A missing
   *  variant (or no `tokenArt` at all) falls back to the deck's fixed
   *  `tokenImageUrl`, so heroes without an entry render exactly as before. Only
   *  the HERO token swaps; the sidekick keeps its fixed art. */
  tokenArt?: { on: string; off?: string };
  /** when a variant supplies portrait art, suppress its corner badge — the
   *  portrait already conveys the state (recommended for art swaps like tide).
   *  A variant with no art keeps its badge regardless. */
  hideBadgeWhenArt?: boolean;
  /** printed-stat overrides while this state is ACTIVE (flag set, or the group's
   *  active member). The view carries no move field, so the nameplate's move chip
   *  reads the deck JSON's `hero.move`; a state that changes the hero's printed
   *  move (a transform such as Springtrap) declares the new number here and the
   *  nameplate shows it instead. Omit for states that leave the stats alone. */
  stats?: FlagStatOverrides;
}

/** Hero stats a flag-driven state can override on the nameplate. */
export interface FlagStatOverrides {
  move?: number;
}

/**
 * The registry. Each entry declares the surfaces its flag drives.
 *
 * - Thetis `HIGH_TIDE`: standalone two-state — nameplate flips HIGH/LOW TIDE,
 *   token flips the whole PORTRAIT (high- vs low-tide art, both already committed
 *   under public/evergreen-decks/art/thetis/). `hideBadgeWhenArt` drops the corner
 *   badge here since the portrait itself reads as the tide state.
 * - Malfurion `DRUID_FORM_*`: an exclusive `druid-form` group — one form active
 *   at a time; Night Elf is the default. Each form swaps the whole PORTRAIT (elf /
 *   bear / moonkin busts, committed under public/evergreen-decks/art/
 *   malfurion-stormrage/) AND keeps its corner rim badge (🐾 / ☾ / ✦) — unlike
 *   tide, the form is worth calling out on all three surfaces at once (portrait +
 *   rim badge + nameplate), so these entries leave `hideBadgeWhenArt` off (#385).
 * - Doppelgänger `EQUILIBRIUM`: standalone but ONE-SIDED — nameplate pill + token
 *   badge appear only while the stance is held (no `off` variant, no portrait
 *   swap), since "not in equilibrium" is every other fighter's default state.
 */
export const HERO_STATE_FLAGS: HeroStateFlag[] = [
  {
    flag: "HIGH_TIDE",
    heroes: ["thetis", "thetis-spice"],
    nameplate: { onLabel: "HIGH TIDE", offLabel: "LOW TIDE", showWhenAbsent: true },
    token: {
      on: { icon: "🌊", label: "High", title: "High Tide", bg: "#2E6E8E", color: "#EAF6FB" },
      off: { icon: "🐚", label: "Low", title: "Low Tide", bg: "#586A73", color: "#E9F0F3" },
    },
    // Both tide portraits are committed; the board swaps between them by flag. The
    // deck's fixed tokenImageUrl (low tide) remains the safe default if the query
    // hasn't resolved the flag yet.
    tokenArt: {
      on: "https://unbrewed.xyz/evergreen-decks/art/thetis/token-thetis-high.webp",
      off: "https://unbrewed.xyz/evergreen-decks/art/thetis/token-thetis-low.webp",
    },
    hideBadgeWhenArt: true,
  },
  // William Afton (the-unmatched.club 14750, issue #1530 ↔ engine #1018/#1019, William
  // Afton train). ONE-SIDED, like EQUILIBRIUM: the engine sets SPRINGTRAP permanently the
  // moment William's first death is replaced by the revive (the same fighter keeps its
  // space, renamed "Springtrap" on a 12-HP dial). Absent = William, which needs no pill.
  // The portrait swaps to Springtrap on BOTH surfaces (board + replay) by this row alone —
  // the nameplate name and the HP dial already read the live fighter.
  {
    flag: "SPRINGTRAP",
    heroes: ["william-afton"],
    nameplate: { onLabel: "SPRINGTRAP", offLabel: "", showWhenAbsent: false },
    token: { on: { icon: "🐰", label: "Springtrap", title: "Revived as Springtrap", bg: "#4A4A2A", color: "#F2EBC9" } },
    tokenArt: { on: "https://unbrewed.xyz/evergreen-decks/art/william-afton/token-springtrap.webp" },
    hideBadgeWhenArt: true,
    // Springtrap moves 2 (William moves 3, the deck JSON's printed number).
    stats: { move: 2 },
  },
  // Harry Dresden (issue #1718 ↔ engine #1092; key verified against harry-dresden.rules.ts
  // PYRO_FUEGO_FLAG @ca51553b). ONE-SIDED, like EQUILIBRIUM, and it lives for ONE combat:
  // the engine latches it in Fuego!'s IMMEDIATELY window when Dresden has less health than
  // the opposing fighter, and the card is then PYRO FUEGO! (attack 5, "AFTER COMBAT: Move
  // the opposing fighter up to 2 spaces"). Both faces are printed on the one Fuego! card, so
  // the card art already shows PYRO FUEGO!; the pill and badge say WHICH face is live.
  // His other per-combat flag, BOBS_ADVICE_THIS_COMBAT ("only one Bob's Advice per combat"),
  // is bookkeeping and has no row, by decision: the played card is already on the table.
  {
    flag: "DRESDEN_PYRO_FUEGO",
    heroes: ["harry-dresden"],
    nameplate: {
      onLabel: "PYRO FUEGO!",
      offLabel: "",
      showWhenAbsent: false,
      title: "Fuego! is PYRO FUEGO! this combat: attack 5, and after combat move the opposing fighter up to 2 spaces",
    },
    token: { on: { icon: "🔥", label: "Pyro", title: "PYRO FUEGO! this combat", bg: "#B3261E", color: "#FFE9C2" } },
  },
  {
    flag: "DRUID_FORM_BEAR",
    heroes: ["malfurion-stormrage"],
    group: "druid-form",
    nameplate: { onLabel: "BEAR", offLabel: "", showWhenAbsent: false },
    token: { on: { icon: "🐾", label: "Bear", title: "Bear Form", bg: "#5A351C", color: "#FFF1D6" } },
    // Bear-form bust (shipped #334). Keep the rim badge alongside the portrait
    // (#385) so the form reads on the token even at a glance.
    tokenArt: { on: "https://unbrewed.xyz/evergreen-decks/art/malfurion-stormrage/token-malfurion-bear.webp" },
  },
  {
    flag: "DRUID_FORM_MOONKIN",
    heroes: ["malfurion-stormrage"],
    group: "druid-form",
    nameplate: { onLabel: "MOONKIN", offLabel: "", showWhenAbsent: false },
    token: { on: { icon: "☾", label: "Moonkin", title: "Moonkin Form", bg: "#244D7A", color: "#EAF4FF" } },
    tokenArt: { on: "https://unbrewed.xyz/evergreen-decks/art/malfurion-stormrage/token-malfurion-moonkin.webp" },
  },
  {
    flag: "DRUID_FORM_HUMAN",
    heroes: ["malfurion-stormrage"],
    group: "druid-form",
    isDefault: true,
    nameplate: { onLabel: "NIGHT ELF", offLabel: "", showWhenAbsent: false },
    token: { on: { icon: "✦", label: "Night Elf", title: "Night Elf Form", bg: "#2E6B48", color: "#ECFFF4" } },
    // Stated explicitly (== the deck's fixed tokenImageUrl) so the group self-
    // documents its default, and stays correct if that fixed art ever diverges.
    tokenArt: { on: "https://unbrewed.xyz/evergreen-decks/art/malfurion-stormrage/token-malfurion.webp" },
  },
  {
    // Boba Fett's SLAVE I ambush (issue #671 ↔ engine #477). *Slave I: FiresPray
    // Strife* removes Boba FROM THE BOARD and sets this flag; his TURN_START trigger
    // clears it, places him in ANY space and opens a free combat with SEISMIC CHARGE
    // (attack 6, no action spent). Engine flag key is `SLAVE_I`
    // (`const SLAVE_I_FLAG = 'SLAVE_I'` in boba-fett.rules.ts @c3fa75a).
    //
    // NAMEPLATE ONLY, and this is the one entry in the registry where that is not a
    // compromise: while the flag is set Boba HAS NO TOKEN ON THE BOARD, so a token
    // badge would have nothing to sit on. The plate is the only surface left, which
    // is precisely why the state needs one — an opponent watching a hero vanish
    // otherwise has no way to learn that he is coming back next turn swinging a 6,
    // anywhere on the map. It reads on BOTH plates for the usual reason.
    flag: "SLAVE_I",
    heroes: ["boba-fett"],
    nameplate: { onLabel: "SLAVE I — INBOUND", offLabel: "", showWhenAbsent: false },
  },
  {
    // Kenshiro's NUNCHAKU turn buff (issue #596 ↔ engine #362). Engine flag key is
    // `NUNCHAKU` — the scheme grants "all of Kenshiro's attacks this turn are +1
    // value", which is otherwise INVISIBLE: the buff lands on a card that has not
    // been played yet, so without a pill the player has no way to see the +1 is
    // live when they pick their attack. One-sided like EQUILIBRIUM: "no nunchaku"
    // is the default state, so no `off` variant and `showWhenAbsent: false`.
    //
    // NAMEPLATE ONLY, deliberately — and it STAYS that way now that nothing competes
    // for the token's single corner-badge slot. The old reason was that a flag badge
    // would win the slot from his chain-ledger counter (fighterTokenStateByOwner gives
    // flag badges precedence over counter badges); engine #377 deleted that counter, so
    // Kenshiro has no counter badge left to lose. Neither buff is promoted to the badge
    // regardless: both are TURN-scoped and only matter while their owner is choosing an
    // attack — the two nameplate pills already state them where that choice is made, and
    // a single rim badge could carry only one of the two anyway, so the board would
    // narrate half the buff state and imply the other half was off.
    //
    // Kenshiro's whole public state-key contract, as of engine #377: flag `NUNCHAKU`,
    // flag `DRAGON_FORM`, per-fighter marker `MERIDIAN` (lib/pro/fighterStatuses.ts).
    // NO counters — kenshiro.rules.ts declares none, so his `counters` map is empty for
    // the entire game and he owns no HERO_STATE_COUNTERS row.
    flag: "NUNCHAKU",
    heroes: ["kenshiro"],
    nameplate: { onLabel: "NUNCHAKU +1", offLabel: "", showWhenAbsent: false },
  },
  {
    // Kenshiro's DRAGON_FORM turn buff (issue #596 ↔ engine #362). Engine flag key
    // is `DRAGON_FORM`: Hokuto: Dragon Form Breathing Technique makes every HOKUTO
    // card +2 value this turn, but ONLY if an ally fighter was damaged last turn —
    // so the pill answers "did the condition hold?" without replaying the turn.
    // Nameplate only, for the same reason as NUNCHAKU above.
    //
    // The pill is the WHOLE story of the buff: an `ALLY_DAMAGED_LAST_TURN` flag entry
    // used to sit beside this one, showing the scheme's gate, but engine #368 turned
    // that gate into a live `FIGHTER_TOOK_DAMAGE … window:'LAST_TURN'` predicate over
    // the ally selector, so no carry-forward flag is set any more and the key is
    // retired from the contract. Only the RESULT is public now.
    flag: "DRAGON_FORM",
    heroes: ["kenshiro"],
    nameplate: { onLabel: "DRAGON FORM +2", offLabel: "", showWhenAbsent: false },
  },
  {
    // The Doppelgänger's EQUILIBRIUM stance (issue #545 ↔ engine #303). Raw engine
    // flag key is `EQUILIBRIUM` — the deck's two COMBAT_RESOLVED triggers are
    // `setFlag EQUILIBRIUM` on `{is:'UNKNOWN'}` and `setFlag EQUILIBRIUM
    // mode:'CLEAR'` on `{not:{is:'UNKNOWN'}}` (doppelganger-design.md § Hero) —
    // so the gate uses that exact key, not the "STILL WATERS" flavour label of the
    // resolver ability.
    //
    // Standalone but ONE-SIDED, unlike Thetis's tide: the flag is armed by a
    // no-winner combat and broken by ANY decided one (including the Doppelgänger's
    // own wins), and "not in equilibrium" is simply the default state of every
    // fighter on the board — there is nothing to announce. So no `off` variant and
    // `showWhenAbsent: false`: both surfaces appear only while the stance is held,
    // which is exactly when the opponent needs to know that The Omen reads 5 and
    // Shatter the Glass swings +2.
    //
    // No `tokenArt`: the deck has a single hero portrait (the mirror-double), so
    // the corner badge carries the state on the board.
    flag: "EQUILIBRIUM",
    heroes: ["doppelganger"],
    nameplate: { onLabel: "EQUILIBRIUM", offLabel: "", showWhenAbsent: false },
    token: {
      on: {
        icon: "⚖",
        label: "Balance",
        title: "Equilibrium — the last combat had no winner",
        // Silvered-glass slate, distinct from tide blue and the druid-form palettes.
        bg: "#55636F",
        color: "#F0F4F8",
      },
    },
  },
  {
    // Jason Voorhees's *JASON LIVES* vanish (issue #749 ↔ engine #541). The defense
    // snapshots Jason's pre-damage HP into the JASON_LIVES_HP counter, prevents the
    // defeat and removes him FROM THE BOARD alive, setting this flag; his TURN_START
    // trigger clears it and prompts a board-wide `place … 'ANYWHERE'` — the same
    // removeFromBoard + flag + TURN_START-return shape as Boba Fett's SLAVE I above,
    // except Jason stays ALIVE (`space === null`, `defeated` false), so this is a
    // "where is he?" state, not an inbound-attack countdown. Engine flag key is
    // `JASON_RETURN` (`const JASON_RETURN_FLAG = 'JASON_RETURN'` in
    // jason-voorhees.rules.ts @6a8b87e).
    //
    // Nameplate + token badge, though the badge is UNREACHABLE, not merely rare:
    // while the flag is set Jason has NO token on the board, so there is nothing
    // for it to sit on (the reason SLAVE I is nameplate-only). And the pill drops
    // exactly when Jason returns — the engine's TURN_START trigger runs
    // `setFlag CLEAR` BEFORE the `place` op lands, so the return CHOOSE_SPACE
    // prompt opens with the flag already off; no view ever has both a Jason token
    // and this flag set. The badge is defined for completeness only. No
    // `tokenArt`: template art for now (deck-art follow-up pending). The deck's
    // OTHER engine state — the JASON_LIVES_HP pre-damage snapshot counter — is
    // deliberately NOT registered: it is internal bookkeeping (the card's
    // removeAll/gain pair), not a resource, and a HERO_STATE_COUNTERS row would
    // render it as a pill (the Skull Kid MITIGATION suppression-by-omission pattern).
    flag: "JASON_RETURN",
    heroes: ["jason-voorhees"],
    nameplate: {
      onLabel: "VANISHED — RETURNS NEXT TURN",
      offLabel: "",
      showWhenAbsent: false,
      title: "Vanished — returns at turn start",
    },
    token: {
      on: {
        icon: "🔪",
        label: "Vanished",
        title: "Vanished — Jason returns at his turn start",
        // The deck's own blood-red highlight (#7a0000), readable against the board.
        bg: "#7A0000",
        color: "#F5E9E9",
      },
    },
  },
];

// ---------------------------------------------------------------------------
// Counter-driven states (issue #420: Nancy Drew's CLUE economy; issue #539:
// Luke Skywalker's TRAINING pile, counted off a card zone instead of an int)
// ---------------------------------------------------------------------------

/**
 * A public per-player NUMERIC state, from either of two protocol fields:
 *
 *  - `counter` — a `PlayerView.counters` int (moved by the engine `counter` op,
 *    broadcast via COUNTER_CHANGED). Nancy's CLUE, Cairne's RAGE.
 *  - `pile` — the LENGTH of a `PlayerView.piles` set-aside pile (protocol v25 /
 *    DSL v0.29.0: a named, public, face-up per-player zone of cards tucked under
 *    the hero card). Luke's TRAINING pile. A pile is a CARD LIST, not an int, but
 *    its player-facing state is "how many are tucked" — so it projects onto the
 *    same two surfaces through the same entry shape, and additionally exposes the
 *    card ids so the pill can open an inspection overlay (the zone is public, so
 *    EITHER player may read EITHER pile).
 *
 * Both are a DIFFERENT protocol field from `flags`: flags are booleans. Rather
 * than fake a count as N boolean flag states (a hardcoded 0..max group that
 * multiplies per resource deck), each is ONE registry entry here, projected onto
 * the SAME two render surfaces the flag registry drives — the nameplate
 * <FlagChip> pill and the token corner badge. A future counter/pile deck adds a
 * single entry; zero ProHud/ProBoard component changes.
 *
 * Both surfaces are HIDDEN AT 0 (an empty resource / untucked pile reads as no
 * chip / no badge). Counters and piles are public, so they render on BOTH seats'
 * plates.
 *
 * Exactly one of `counter` / `pile` is set — `sourceKey` is the entry's identity
 * either way.
 */
export interface HeroStateCounter {
  /** the PlayerView `counters` key the engine emits. VERIFY against the engine's
   *  rules.ts — the key is the raw counter name (Nancy's is `CLUE`, singular),
   *  which is NOT necessarily the flavor label ("CLUES"). Omit when `pile` is set. */
  counter?: string;
  /** the PlayerView `piles` key (protocol v25). The rendered value is the pile's
   *  LENGTH, and its cards are inspectable. VERIFY against the engine's rules.ts —
   *  Luke's is `TRAINING`. Omit when `counter` is set. */
  pile?: string;
  /** hero ids the counter applies to (the "has the mechanic" gate). Ignored as a
   *  gate when `hostedOnAnySeat` is set — see there. */
  heroes: string[];
  /** the pile is HOSTED on a seat that is NOT the hero owning the mechanic
   *  (protocol v0.49.0 / engine #459 cross-player tuck: `CARD_TUCKED.controller`
   *  + `ViewPlayer.pileControllers`). Boba Fett tucks each BOUNTY card under the
   *  VICTIM'S hero card, so the pile arrives on the victim's `piles` — and the
   *  victim can be any hero at all. Gating on the host seat's `heroId` would
   *  therefore render the stack nowhere.
   *
   *  When set, the `heroes` gate does not apply: the entry renders on WHICHEVER
   *  seat carries the pile key, which is exactly the wire's own signal (the engine
   *  creates the key only when something is tucked and prunes it when the pile
   *  empties — see `rendersAt`). `heroes` still names the hero that OWNS the
   *  mechanic, for provenance and for tests. */
  hostedOnAnySeat?: boolean;
  /** entries sharing a `tokenGroup` collapse into ONE token badge whose value is
   *  the SUM of theirs, presented by the first grouped entry that declares
   *  `token`. Boba's four one-card BOUNTY piles are four nameplate pills (a player
   *  needs to know WHICH bounties are on them) but a single board badge reading
   *  "3" — the board has room for one number, and the number that matters is how
   *  many bounties are on that fighter, not whichever pile sorts first. */
  tokenGroup?: string;
  /** human-readable name for the pill's inspection overlay title, when the raw
   *  engine pile key would read badly to a player (`BOUNTY_PAYMENT` ->
   *  "Bounty · PAYMENT"). Falls back to the key. */
  pileLabel?: string;
  /** How the pile's inspection overlay describes WHERE the cards are, in brackets
   *  after the pile name. Defaults to "tucked under hero card", which is what every
   *  pile was before POMNI's EXILE: cards removed from the game are under nobody's
   *  hero card, and "" drops the brackets altogether. */
  pileNote?: string;
  /** For a `hostedOnAnySeat` pile whose KEY is not this deck's alone. `EXILE` is the
   *  engine's generic removed-from-the-game pile: Kenshiro has used it since before
   *  POMNI (his Vacuum Finger Strike exiles an opponent's discards onto THEIR seat,
   *  his Death Omen Star onto his own). The bare key therefore says nothing about
   *  which deck is at the table, so the row renders only in a game where one of
   *  `heroes` is SEATED. A game without one keeps exactly what it had before the
   *  row existed: no pill. */
  onlyWithHeroSeated?: boolean;
  /** The pill's reading on a seat whose hero is NOT in `heroes` — only reachable
   *  with `hostedOnAnySeat`. POMNI's Reward 2 removes cards from an OPPONENT's
   *  discard pile into an EXILE pile on THAT opponent's seat, with nothing on the
   *  wire saying who did it (the entries are the host's own cards, so `controller`
   *  is no help). The host needs to read "removed by Pomni", not a pile of its own.
   *  Same substitutions as `nameplate`. `pileLabel` is what the overlay title uses
   *  on such a seat.
   *
   *  The credit is only TRUE while nobody else at the table can fill the same pile.
   *  `unlessSeated` lists the other decks that write this key: with one of them in
   *  the game the pile's contents cannot be attributed from the view, so the seat
   *  falls back to the neutral `nameplate` / `pileLabel`. */
  foreign?: { labelTemplate: string; longLabelTemplate?: string; pileLabel: string; unlessSeated?: string[] };
  /** HUD nameplate pill. `labelTemplate` substitutes `{n}` with the live value
   *  (e.g. "CLUES: {n}" -> "CLUES: 3"). Omit for token-only counters. */
  nameplate?: {
    labelTemplate: string;
    /** Full-word form of the same reading, for when `labelTemplate` is
     *  COMPACTED to an emoji + count to keep a crowded title bar from squeezing
     *  the player name out (issue #786, Leon). Substituted identically; ProHud
     *  surfaces it as the chip's `title` tooltip and `aria-label` so the word
     *  ("MERCHANT: 4") stays reachable even though the pill only shows "🛒 4".
     *  Omit when `labelTemplate` already IS the full word (every other hero). */
    longLabelTemplate?: string;
  };
  /** board-token corner badge. The badge `label` is the live value; `icon`,
   *  `title` prefix, and colors are fixed. Omit for nameplate-only counters. */
  token?: { icon: string; title: string; bg: string; color: string };
  /** the counter's declared ceiling, when the resource reads as "n OF max" rather
   *  than an open-ended pool. Substituted for `{max}` in `labelTemplate` and drawn
   *  on the token badge as "n/max", so both surfaces say the same thing the printed
   *  card does. Omit for open-ended counters (Nancy's CLUE, Cairne's RAGE), which
   *  render the bare value exactly as before. */
  outOf?: number;
  /** render both surfaces AT ZERO instead of hiding them (issue #663). The default
   *  is right for an UP counter — an empty pool is nothing to announce — and exactly
   *  wrong for a DOWN counter, where 0 is the loudest state on the board: Skull Kid's
   *  clock reads TIME 0/5 for the whole Clock Tower strike, which is the one moment
   *  both players most need the pill. */
  showAtZero?: boolean;
}

/**
 * Boba Fett's four BOUNTY piles (issue #671 ↔ engine #477), one per BOUNTY card,
 * named for the effect its band prints. THE ONE PLACE these keys are written: the
 * registry entries below are generated from this list.
 *
 * VERIFIED VERBATIM against `data/heroes/boba-fett.rules.ts` @c3fa75a, where they
 * are `BOBA_BOUNTY_PILES` and the header calls them out as the client contract:
 * "The four pile names are part of the client contract — they are what the p2p
 * heroStateFlags.ts entry renders under the *victim's* nameplate".
 *
 * FOUR PILES RATHER THAN ONE is the engine's doing and worth knowing here: the
 * hero ability must resolve ONE NAMED band, `CARDS_IN_PILE` has no title filter,
 * and `whileInPile` cannot "activate card X" — so identity is carried by giving
 * each band its own pile. That is also why the client can render a band's presence
 * as a bare pill and the total as one summed badge: the count IS the identity.
 *
 * Every one of them is hosted on the VICTIM's seat, never on Boba's.
 */
export const BOUNTY_PILES: { pile: string; name: string }[] = [
  // Bounty: It's Just business — "PAYMENT: Reveal the top card of your deck."
  { pile: "BOUNTY_PAYMENT", name: "PAYMENT" },
  // Bounty: Supposed to pay me — "INHIBITOR: You can't draw cards this turn."
  { pile: "BOUNTY_INHIBITOR", name: "INHIBITOR" },
  // Bounty: No Good to me dead — "CARBONITE: Your hero cannot leave their space this turn."
  { pile: "BOUNTY_CARBONITE", name: "CARBONITE" },
  // BOUNTY: Never unarmed — "FLAMETHROWER: Deal 1 damage to 1 of your fighters."
  { pile: "BOUNTY_FLAMETHROWER", name: "FLAMETHROWER" },
];

/**
 * Public piles that sit ON an ongoing scheme rather than under a hero card (issue #1718
 * ↔ engine #1092). Harry Dresden's *Kinetic Rings*: "ONGOING: When you draw a card, you
 * may place it here. While 2 cards are placed here, you may discard this card to deal
 * damage … equal to half the total BOOST value of those 2 cards". The engine tucks each
 * placed card into the seat's public `KINETIC` pile (face up, placement order, at most 2)
 * while the Rings are that seat's `ongoingScheme`, and empties it when the Rings go.
 *
 * Deliberately NOT a HERO_STATE_COUNTERS row: those draw a nameplate pill, and these cards
 * belong on the scheme. The seat plate's ONGOING row draws them beside the scheme's name
 * (ProHud), and the pile overlay's title reads the `name` below.
 *
 * `scheme` is the CardDef id (an instance id is `<defId>#<n>`), verified against
 * harry-dresden.rules.ts @ca51553b, as is `pile` (KINETIC_PILE).
 */
export interface SchemePile {
  scheme: string;
  pile: string;
  /** player-facing name of the pile: the scheme's printed title */
  name: string;
  /** how many cards the scheme holds when full */
  capacity: number;
}

export const SCHEME_PILES: readonly SchemePile[] = [
  { scheme: "harry-dresden/kinetic-rings", pile: "KINETIC", name: "Kinetic Rings", capacity: 2 },
];

/** The registry row for a pile key, if it is a scheme pile. */
export const schemePileByKey = (pile: string): SchemePile | undefined =>
  SCHEME_PILES.find((e) => e.pile === pile);

/**
 * The cards placed on a seat's ongoing scheme, or null when that scheme holds none (no
 * scheme, a scheme with no pile, or an empty pile — the engine prunes an emptied key).
 */
export const schemePileFor = (
  ongoingScheme: CardInstanceId | null | undefined,
  piles: Record<string, PileEntry[]> | undefined
): { entry: SchemePile; cards: CardInstanceId[] } | null => {
  if (!ongoingScheme) return null;
  const defId = ongoingScheme.split("#")[0];
  const entry = SCHEME_PILES.find((e) => e.scheme === defId);
  if (!entry) return null;
  const cards = pileCardIds(piles?.[entry.pile]);
  return cards.length > 0 ? { entry, cards } : null;
};

export const HERO_STATE_COUNTERS: HeroStateCounter[] = [
  {
    // Nancy Drew's CLUE economy (issue #420 ↔ engine #225). Engine counter key is
    // `CLUE` (singular; { name: 'CLUE', max: 5 } in nancy-drew.rules.ts) — the
    // "CLUES" plural is only flavor, so the pill/badge label carry it, the gate
    // uses the exact key.
    counter: "CLUE",
    heroes: ["nancy-drew"],
    nameplate: { labelTemplate: "CLUES: {n}" },
    token: { icon: "🔍", title: "CLUES", bg: "#6D4C8D", color: "#F3ECFA" },
  },
  {
    // Cairne Bloodhoof's RAGE economy (issue #480-family ↔ engine #241). Engine
    // counter key is `RAGE` (counters: [{ name: 'RAGE' }] in cairne-bloodhoof.rules.ts).
    // Rage-crimson bg / cream text match the deck's POSTER-STYLE palette. Hidden at
    // 0 like every counter (an empty rage pool reads as no chip / no badge).
    counter: "RAGE",
    heroes: ["cairne-bloodhoof"],
    nameplate: { labelTemplate: "RAGE: {n}" },
    token: { icon: "😡", title: "RAGE", bg: "#A61C1C", color: "#FDF3E3" },
  },
  {
    // Luke Skywalker's TRAINING pile (issue #539 ↔ engine #293/#294). PILE-sourced,
    // not a counter: the engine tucks each played "Training: …" scheme under the
    // hero card into the public `TRAINING` pile (const PILE = 'TRAINING' in
    // luke-skywalker.rules.ts), and two combat cards plus his maneuver allowance
    // scale off CARDS_IN_PILE. The count is therefore the pile's LENGTH, and the
    // pill opens the pile so either player can read WHICH Training cards are down.
    // Jedi-green/saber-blue palette, distinct from Nancy's purple and Cairne's red.
    pile: "TRAINING",
    heroes: ["luke-skywalker"],
    nameplate: { labelTemplate: "TRAINING: {n}" },
    token: { icon: "🌱", title: "TRAINING", bg: "#2E6B48", color: "#ECFFF4" },
  },
  {
    // Skull Kid's Clock Tower dial (issue #663 ↔ engine #449). Engine counter key is
    // `TIME` (`counters: [{ name: 'TIME', max: 5 }]` in skull-kid.rules.ts), seeded to
    // 5 by setupOps and ticked DOWN; at 0 the tower deals 5 to every opposing fighter
    // and the dial reverts to 5 in the same run.
    //
    // The deck is unreadable without this: every card in it is priced off "how close is
    // the clock", and Final Hour literally reads its value off `5 - TIME`. So it is
    // registered on BOTH surfaces — the nameplate pill AND the token badge — per the
    // Cairne lesson: a counter on only one surface is a resource the OPPONENT cannot
    // see, and this one is aimed squarely at them.
    //
    // `outOf: 5` mirrors the declared max so both surfaces read "3/5" the way the rule
    // card does, and `showAtZero` keeps them up at TIME 0 — the instant of the strike,
    // when the mitigation prompts are parked and the clock is the whole story. That 0 is
    // an ABSENT key on the wire, not a zero value: the engine drops a counter key when
    // it empties, so "no TIME on a Skull Kid seat" IS "TIME 0/5".
    //
    // The deck's OTHER declared counter, `MITIGATION`, is deliberately absent: it is
    // engine bookkeeping, non-zero only between the mitigation discards and the damage
    // inside a single strike run. This registry is OPT-IN — a counter with no row here
    // renders on neither surface — so its absence IS the suppression. Its live value is
    // surfaced in exactly one place where it is actionable: the mitigation prompt's own
    // running-total line (lib/pro/clockTower.ts).
    counter: "TIME",
    heroes: ["skull-kid"],
    outOf: 5,
    showAtZero: true,
    nameplate: { labelTemplate: "TIME {n}/{max}" },
    token: { icon: "⏳", title: "TIME", bg: "#2E0E4E", color: "#E7D6FF" },
  },
  {
    // Cecil Palmer's Broadcast dial (issue #668 ↔ engine #456). Engine counter key is
    // `BROADCAST` (`counters: [{ name: 'BROADCAST', max: 6 }]` in
    // cecil-palmer.rules.ts), earned 1 at a time whenever one of his fighters ends a
    // movement on a multi-zone space, and SPENT — automatically, at declare time —
    // to buy attack range.
    //
    // BOTH surfaces, per the Cairne lesson, and here the opponent's need is sharper
    // than usual: the dial is literally the radius of Cecil's threat. A player who
    // cannot see it cannot tell which of their fighters are safe, and the bought-range
    // highlight on their own screen would be the first they hear of it. So the pill
    // AND the token badge render on BOTH seats' plates.
    //
    // `outOf: 6` mirrors the declared max so both surfaces read "4/6" the way the rule
    // card's "You have 6 Broadcast tokens" does. NO `showAtZero`: this is an UP
    // counter starting empty, and "Cecil has no tokens" is the game's default state,
    // not an event — the default hide-at-0 is exactly right, and matches the wire
    // (the engine deletes a counter key when it empties, so 0 arrives as an absent
    // key either way).
    counter: "BROADCAST",
    heroes: ["cecil-palmer"],
    outOf: 6,
    nameplate: { labelTemplate: "BROADCAST {n}/{max}" },
    // Night Vale violet + the deck's own on-air motif, distinct from Skull Kid's
    // deeper Majora purple and from Nancy's plum.
    token: { icon: "📻", title: "BROADCAST", bg: "#653E7A", color: "#F6E8DD" },
  },
  // -------------------------------------------------------------------------
  // Boba Fett's four BOUNTY piles (issue #671 ↔ engine #477, epic engine#464).
  //
  // These are the registry's FIRST cross-seat piles. Every pile above sits on the
  // seat that owns the mechanic; a bounty sits on its VICTIM — Boba plays a BOUNTY
  // card and tucks it under an OPPONENT'S hero card (protocol v0.49.0, engine
  // #459), so the pile key arrives on the victim's `ViewPlayer.piles` and
  // `pileControllers` records that the card is still Boba's. That is the whole
  // point of a bounty and it is what `hostedOnAnySeat` expresses: the stack renders
  // under the OPPONENT'S nameplate, and in ffa-3 / 2v2 each bountied opponent shows
  // their own.
  //
  // FOUR entries, not one, because the four bounties are four different threats and
  // the victim needs to know WHICH are on them: PAYMENT reveals, INHIBITOR denies a
  // draw, CARBONITE pins the hero, FLAMETHROWER burns one of their fighters. Each
  // BOUNTY card has quantity 1, so each pile holds 0 or 1 card and the pill is
  // presence, not a count. They share a `tokenGroup` so the board token carries ONE
  // badge with the TOTAL — which is also the number two of Boba's cards read
  // (Durasteel Armor and Disintegration scale off the SUM of the four).
  //
  // BOTH surfaces per the Cairne lesson, and here the argument is at its strongest:
  // the state lives on the OPPONENT, is invisible to them unless we draw it, and
  // decides how hard the next Disintegration hits.
  //
  // Pile keys, the hero id and every card stat are VERIFIED against
  // boba-fett.rules.ts @c3fa75a (engine #477). `BOUNTY_PILES` is the single place
  // they are written, and a test pins the list so an engine rename is caught rather
  // than silently rendering nothing.
  ...BOUNTY_PILES.map(
    (b): HeroStateCounter => ({
      pile: b.pile,
      pileLabel: `Bounty · ${b.name}`,
      heroes: ["boba-fett"],
      hostedOnAnySeat: true,
      tokenGroup: "boba-bounties",
      nameplate: { labelTemplate: `BOUNTY: ${b.name}` },
      // Mandalorian-armour green on cream, the deck's own palette (the author's
      // #028000 heal dial / rule card). One shared presentation: the token badge is
      // the group's total, so all four must agree on it anyway.
      token: { icon: "🎯", title: "BOUNTIES", bg: "#1F6B2A", color: "#F2EAD3" },
    })
  ),
  // -------------------------------------------------------------------------
  // Leon S. Kennedy's Treasure economy + Merchant shop (issue #780 ↔ engine
  // #566, PAIRED with the engine's `feature/leon` branch). THREE entries:
  //
  //  - `TREASURE`, a plain counter — the hero ability banks each winning
  //    combat card's boost into it, and *Treasure Hunting* adds more; it is
  //    spent at starting spaces to buy from the Merchant. Unbounded (no max in
  //    the rules), so no `outOf` — it renders the bare value like CLUE/RAGE.
  //  - The `SHOP` pile — the Merchant's stock. The four `Shop - …` cards start
  //    the game OUTSIDE the draw deck (engine `startsInPile:'SHOP'`, DSL
  //    v0.75.0), so this pile begins at 4 and shrinks as items are bought. The
  //    value is the pile's LENGTH, and the pill opens the pile so either player
  //    can read what is left to buy — that behaviour is generic to the `pile`
  //    kind (ProHud's <FlagChip> renders every pile-sourced chip as a
  //    clickable inspection affordance; no per-hero code).
  //  - The `EQUIPMENT` pile — worn items (*Shop - Tactical vest* → +1 defence,
  //    *Shop - BlackTail Handgun* → +1 attack; permanent, the card self-tucks when
  //    played). Public like SHOP, so the opponent can read the +1s.
  //
  // All three are Leon's OWN piles — they arrive on his seat's `piles`, so the
  // plain `heroes` gate applies (no `hostedOnAnySeat`, unlike Boba's bounties).
  // Each hides at 0 by the default: an empty STOCK or nothing worn yet reads as
  // no pill/badge, and the engine prunes an emptied pile's key anyway. The
  // engine rules file was not on `feature/leon` when this landed (issue #566 in
  // progress) — the keys are the engine's Gate-0 draft, field for field, and
  // must be re-verified against leon-s-kennedy.rules.ts at the pair merge.
  //
  // Palettes are the deck's own RE4 green (#273d2c border) plus two neighbouring
  // tones — distinct from Luke's TRAINING green (#2E6B48) and Boba's bounty
  // green (#1F6B2A) on the same board.
  {
    counter: "TREASURE",
    heroes: ["leon-s-kennedy"],
    // COMPACT labels (issue #786): with all three chips + the TURN tag up, the
    // words ("TREASURE: 2") overflowed the 15rem plate and squeezed the player
    // name — the hero-ability tooltip's only trigger — down to nothing. The
    // emoji are the SAME glyphs the token badges already use, so the board and
    // the plate read identically; `longLabelTemplate` keeps the full word on
    // the hover title and aria-label.
    nameplate: { labelTemplate: "💰 {n}", longLabelTemplate: "TREASURE: {n}" },
    token: { icon: "💰", title: "TREASURE", bg: "#273d2c", color: "#E9F3EB" },
  },
  {
    pile: "SHOP",
    heroes: ["leon-s-kennedy"],
    nameplate: { labelTemplate: "🛒 {n}", longLabelTemplate: "MERCHANT: {n}" },
    token: { icon: "🛒", title: "MERCHANT", bg: "#7A5A2E", color: "#F7EFD8" },
  },
  {
    pile: "EQUIPMENT",
    heroes: ["leon-s-kennedy"],
    nameplate: { labelTemplate: "🦺 {n}", longLabelTemplate: "EQUIPPED: {n}" },
    token: { icon: "🦺", title: "EQUIPPED", bg: "#4A3B22", color: "#F0E9DA" },
  },
  // William Afton's set-aside SPRINGTRAP pile (engine `startsInPile:'SPRINGTRAP'`): the 10
  // Springtrap cards sit outside the deck from setup until the revive shuffles the whole
  // pile in, after which the engine prunes the key and the chip disappears. Public, so the
  // opponent can inspect what Springtrap will bring.
  {
    pile: "SPRINGTRAP",
    heroes: ["william-afton"],
    pileLabel: "Springtrap cards",
    nameplate: { labelTemplate: "🐰 {n}", longLabelTemplate: "SPRINGTRAP CARDS: {n}" },
    token: { icon: "🐰", title: "SPRINGTRAP CARDS", bg: "#4A4A2A", color: "#F2EBC9" },
  },
  // -------------------------------------------------------------------------
  // POMNI (issue #1623 ↔ engine #1056, PAIRED with the engine's `feature/pomni`).
  // Pile keys VERIFIED against data/heroes/pomni.rules.ts @ca51553b.
  //
  // The deck's five ADV_* piles ARE its Adventure track, and the track is not a
  // count: it is drawn by its own plate row from the PILE_TRACKS registry
  // (lib/pro/pileTracks.ts). Only two things come through this registry:
  //
  //  - `ADV_DONE` as a TOKEN BADGE only — the rewards she HOLDS, which is the number
  //    three of her cards read as "completed Adventures" and add to their value (*ricochet super move*, *Fear not*,
  //    *Welcome*), so it belongs on the board where the opponent weighs an attack.
  //    No pill: the plate row already says which rewards are held. Hidden at 0.
  //  - `EXILE`, the removed-from-the-game pile, on whichever seat carries it — IN A
  //    GAME WITH A POMNI SEATED. On Pomni's own seat it holds a used Reward 3 and
  //    played *ricochet super move*s. On an OPPONENT's seat it holds the cards her
  //    Reward 2 took out of their discard pile — the one place this deck reads wrong
  //    if the client guesses, so that seat's pill and overlay say who removed them
  //    (`foreign`). EXILE is NOT hers alone (Kenshiro): a game without Pomni keeps
  //    its pre-#1623 no-pill behaviour, and Pomni vs Kenshiro reads neutral.
  //
  // ADV_PENDING / ADV_ACTIVE have no row (the track row draws them); ADV_REWARDS /
  // ADV_FLIPPED are the hidden backs of the cards and render nowhere. The deck's
  // two flags (POMNI_ADV2_ONCE, POMNI_R4_USED; the two reward-snooze flags were
  // retired with engine #1080, when Rewards 2 / 3 became buttons)
  // are bookkeeping: this registry is opt-in, so having no HERO_STATE_FLAGS row IS
  // the suppression, and a test pins it.
  {
    pile: "ADV_DONE",
    heroes: ["pomni"],
    // Circus gold on the deck's own deep blue, clear of every other badge here.
    token: { icon: "⭐", title: "REWARDS HELD", bg: "#2B3A8C", color: "#FFE58A" },
  },
  {
    pile: "EXILE",
    heroes: ["pomni"],
    hostedOnAnySeat: true,
    // The key is the engine's generic one — see `onlyWithHeroSeated`.
    onlyWithHeroSeated: true,
    pileLabel: "Removed from the game",
    pileNote: "",
    nameplate: { labelTemplate: "🚫 {n}", longLabelTemplate: "REMOVED FROM THE GAME: {n}" },
    foreign: {
      labelTemplate: "🚫 {n} BY POMNI",
      longLabelTemplate: "REMOVED FROM THE GAME BY POMNI: {n}",
      pileLabel: "Removed from the game by Pomni's Reward 2",
      // Kenshiro (kenshiro.rules.ts: Vacuum Finger Strike, Death Omen Star) writes
      // EXILE too. Pomni vs Kenshiro: neutral on every seat.
      unlessSeated: ["kenshiro"],
    },
  },
];

/** An entry's identity key — its counter name or its pile name. */
const sourceKey = (e: HeroStateCounter): string => e.counter ?? e.pile ?? "";

/**
 * The live value an entry renders: a `counters` int, or a `piles` pile's length.
 * A missing counter/pile (older server, or nothing tucked — the engine prunes an
 * emptied pile's key) reads 0, which hides both surfaces.
 */
const valueOf = (
  e: HeroStateCounter,
  counters: Record<string, number> | undefined,
  piles: Record<string, PileEntry[]> | undefined
): number =>
  e.pile ? piles?.[e.pile]?.length ?? 0 : counters?.[e.counter!] ?? 0;

/**
 * Does this entry render at value `n`? Every counter/pile is hidden at 0 — an empty
 * resource or untucked pile reads as no chip and no badge — EXCEPT one that sets
 * `showAtZero`, which is how a DOWN counter (Skull Kid's clock) keeps both surfaces
 * up at its most significant reading.
 *
 * There is no "is the key present?" refinement to make here: the engine DELETES a
 * counter key the moment it reaches 0 (engine/effects.ts `counter` op — "a zero result
 * drops the key, COUNTER reads default to 0"), so an empty clock and an absent one are
 * the same wire state by design. The `heroes` gate is what keeps the 0 reading off
 * every other deck's plate.
 */
const rendersAt = (e: HeroStateCounter, n: number): boolean => n > 0 || !!e.showAtZero;

/**
 * The registry entries that can render on ONE seat's surfaces: the ones its hero
 * owns, plus every cross-seat entry (`hostedOnAnySeat`), which is gated by the
 * pile key's PRESENCE on that seat instead of by its heroId — see the field's doc.
 * A cross-seat pile on a seat that has none simply reads 0 and hides.
 */
const counterEntriesForHero = (heroId: string) =>
  HERO_STATE_COUNTERS.filter((e) => e.hostedOnAnySeat || e.heroes.includes(heroId));

/** Player-facing name for a pile's inspection overlay: the entry's `pileLabel`
 *  when it declares one, else the raw engine key. */
/**
 * Does the `foreign` ("removed by <the deck>") reading apply to this entry on a seat
 * playing `hostHeroId`? Only when the host is not the mechanic's own hero, a hero
 * that IS is seated, and no other deck that writes the same pile is (`unlessSeated`).
 * `table` is every seat's hero id; without it nothing can be credited.
 */
const foreignReadingApplies = (
  e: HeroStateCounter,
  hostHeroId: string | undefined,
  table: readonly string[] | undefined
): boolean =>
  !!e.foreign &&
  hostHeroId !== undefined &&
  !e.heroes.includes(hostHeroId) &&
  !!table &&
  table.some((h) => e.heroes.includes(h)) &&
  !table.some((h) => e.foreign!.unlessSeated?.includes(h));

/** `table` = every seat's hero id, for the entries that depend on who is playing. */
export const pileDisplayName = (pile: string, hostHeroId?: string, table?: readonly string[]): string => {
  const onScheme = schemePileByKey(pile);
  if (onScheme) return onScheme.name;
  const e = HERO_STATE_COUNTERS.find((x) => x.pile === pile);
  if (!e) return pile;
  if (foreignReadingApplies(e, hostHeroId, table)) return e.foreign!.pileLabel;
  return e.pileLabel ?? pile;
};

/** Where a pile's cards are, for the inspection overlay's title (see `pileNote`). */
export const pileDisplayNote = (pile: string): string =>
  schemePileByKey(pile)
    ? "placed on the ongoing scheme"
    : HERO_STATE_COUNTERS.find((e) => e.pile === pile)?.pileNote ?? "tucked under hero card";

/**
 * The card id of a pile entry (protocol v33 / engine #481). An entry is either the
 * bare instance id — the host seat controls it, which is every entry in the game
 * before Boba Fett — or `{card, controller}` for a card another seat tucked here.
 */
export const pileEntryCard = (entry: PileEntry): CardInstanceId =>
  typeof entry === "string" ? entry : entry.card;

/** Who controls a pile entry sitting on `host`. A bare id means the host does. */
export const pileEntryController = (entry: PileEntry, host: PlayerId): PlayerId =>
  typeof entry === "string" ? host : entry.controller;

/** Just the card ids of a pile, in pile order. */
export const pileCardIds = (entries: PileEntry[] | undefined): CardInstanceId[] =>
  (entries ?? []).map(pileEntryCard);

/**
 * Attribution suffix for a pile whose cards are not all the host seat's, read off
 * the pile ENTRIES (protocol v33 / engine #481; v0.49.0–v32 carried the same fact
 * on a separate `pileControllers` id map, which could not tell two same-deck seats'
 * identically-named cards apart). A cross-player tuck leaves the card SITTING on
 * the host — which is where `piles` renders it — while it still belongs to whoever
 * tucked it: Boba Fett's bounties sit under their victim. Empty string when nothing
 * is foreign, which is every pile in the game before this deck, so no existing
 * overlay title changes.
 *
 * Distinct controllers, in first-seen order (the wire's own), so a stack tucked by
 * two different players in an FFA credits both — and since v33 that includes two
 * seats whose cards share an instance id, which is exactly the case the old id map
 * could not represent.
 */
export const pileCreditFor = (
  entries: PileEntry[] | undefined,
  host: PlayerId | undefined,
  nameOf?: (id: PlayerId) => string
): string => {
  if (!host) return "";
  const owners = [
    ...new Set((entries ?? []).map((e) => pileEntryController(e, host)).filter((o) => o !== host)),
  ];
  if (owners.length === 0 || !nameOf) return "";
  return ` — ${owners.map(nameOf).join(", ")}'s cards`;
};

/**
 * Nameplate chips a hero's counters/piles contribute, in the SAME `{ chip, on }[]`
 * shape `flagChipsFor` returns — so ProHud renders both through one <FlagChip> map
 * with no branching. Each positive value yields one chip (`on: true`, label with
 * `{n}` filled); a value of 0/absent yields nothing (hidden at 0). The chip's
 * `flag` key is namespaced `counter:` / `pile:` so it never collides with a
 * boolean-flag glyph in FLAG_CHIP_ICONS (these render text-only, which is what we
 * want). A pile-sourced chip also carries `pile` + `cards`, which is what makes the
 * pill an inspection affordance — the zone is public, so this is filled for EITHER
 * seat's plate.
 */
export const counterChipsFor = (
  heroId: string,
  counters: Record<string, number> | undefined,
  piles?: Record<string, PileEntry[]>,
  /** every seat's hero id — needed by entries whose pile key is shared between
   *  decks (`onlyWithHeroSeated`); such an entry renders nothing without it */
  table?: readonly string[]
): { chip: FlagHudChip; on: boolean }[] => {
  const chips: { chip: FlagHudChip; on: boolean }[] = [];
  for (const e of counterEntriesForHero(heroId)) {
    if (!e.nameplate) continue;
    if (e.onlyWithHeroSeated && !table?.some((h) => e.heroes.includes(h))) continue;
    const n = valueOf(e, counters, piles);
    if (!rendersAt(e, n)) continue; // hidden at 0 unless the entry opts in
    const fill = (t: string) =>
      t.replace("{n}", String(n)).replace("{max}", String(e.outOf ?? ""));
    // On a seat that does not own the mechanic the pill says whose doing it is.
    const reading = foreignReadingApplies(e, heroId, table) ? e.foreign! : e.nameplate;
    chips.push({
      chip: {
        flag: `${e.pile ? "pile" : "counter"}:${sourceKey(e)}`,
        onLabel: fill(reading.labelTemplate),
        offLabel: "",
        // A compacted pill carries the full-word reading so the hover title and
        // aria-label still say "MERCHANT: 4" while the pill shows "🛒 4".
        ...(reading.longLabelTemplate
          ? { fullLabel: fill(reading.longLabelTemplate) }
          : {}),
        ...(e.pile ? { pile: e.pile, cards: pileCardIds(piles?.[e.pile]) } : {}),
      },
      on: true,
    });
  }
  return chips;
};

/**
 * The token corner badge a hero's counters/piles contribute, or null. First
 * positive entry wins (registry order); a value of 0/absent contributes nothing
 * (hidden at 0). Reuses FlagTokenBadge so it drops straight into ProBoard's
 * existing `fighterTokenBadge` path — the numeric value is the badge `label`, and
 * `showLabel` draws it on the token beside the icon so the live count reads off
 * the BOARD, not just the tooltip.
 */
export const fighterTokenCounterBadgeFor = (
  heroId: string | undefined,
  counters: Record<string, number> | undefined,
  piles?: Record<string, PileEntry[]>
): FlagTokenBadge | null => {
  if (!heroId) return null;
  for (const e of counterEntriesForHero(heroId)) {
    if (!e.token) continue;
    // A grouped entry (Boba's four BOUNTY piles) badges the group's TOTAL, drawn
    // once by the first grouped entry that declares a `token`. Scanning in registry
    // order means the first member reached IS that one, so the later members are
    // skipped rather than each drawing their own badge into the single slot.
    const group = e.tokenGroup
      ? counterEntriesForHero(heroId).filter((x) => x.tokenGroup === e.tokenGroup)
      : [e];
    const n = group.reduce((sum, x) => sum + valueOf(x, counters, piles), 0);
    if (!group.some((x) => rendersAt(x, valueOf(x, counters, piles)))) continue;
    const reading = e.outOf == null ? String(n) : `${n}/${e.outOf}`;
    return {
      icon: e.token.icon,
      label: reading,
      title: `${e.token.title}: ${reading}`,
      bg: e.token.bg,
      color: e.token.color,
      showLabel: true,
    };
  }
  return null;
};

/** All registry entries a hero participates in, in registry order. */
const entriesForHero = (heroId: string) =>
  HERO_STATE_FLAGS.filter((e) => e.heroes.includes(heroId));

/** The active member of an exclusive group: the entry whose flag is set, else
 *  the group's `isDefault`, else none. */
const activeGroupEntry = (
  group: HeroStateFlag[],
  flags: Record<string, boolean> | undefined
): HeroStateFlag | null =>
  group.find((e) => flags?.[e.flag]) ?? group.find((e) => e.isDefault) ?? null;

/**
 * Nameplate chip shape consumed by ProHud's <FlagChip>. A thin projection of a
 * registry entry — just the fields the pill renders (flag for its optional glyph
 * lookup, on/off words) — so the component stays a dumb consumer of this output.
 */
export interface FlagHudChip {
  flag: string;
  onLabel: string;
  offLabel: string;
  /** native tooltip for a NON-clickable pill (registry `nameplate.title`). A
   *  pile-sourced chip renders its own pile title instead. */
  title?: string;
  /** full-word reading of a COMPACTED label (issue #786): what the pill would
   *  say if the words fit ("TREASURE: 2" behind "💰 2"). Feeds the pill's
   *  `aria-label` and, for clickable pile pills, the pile-inspection title.
   *  Absent when the label already is the full word — the default. */
  fullLabel?: string;
  /** set-aside pile this chip counts (protocol v25) — present ONLY for
   *  pile-sourced chips. Its presence is what turns the pill into a clickable
   *  inspection affordance; `cards` are the tucked instances to show. */
  pile?: string;
  cards?: CardInstanceId[];
}

const toChip = (e: HeroStateFlag): FlagHudChip => ({
  flag: e.flag,
  onLabel: e.nameplate!.onLabel,
  offLabel: e.nameplate!.offLabel,
  title: e.nameplate!.title,
});

/**
 * Resolve the nameplate chips to render for one player card. Pure + generic over
 * the registry: a standalone two-state flag yields a chip when set OR when
 * `showWhenAbsent`; an exclusive group yields exactly its active member's chip.
 * Non-registered heroes get [] (no stray "off" pill). Each chip is paired with
 * its live on/off state so ProHud can pick the label/palette.
 */
export const flagChipsFor = (
  heroId: string,
  flags: Record<string, boolean> | undefined
): { chip: FlagHudChip; on: boolean }[] => {
  const entries = entriesForHero(heroId).filter((e) => e.nameplate);
  const chips: { chip: FlagHudChip; on: boolean }[] = [];
  const seenGroups = new Set<string>();
  for (const e of entries) {
    if (e.group) {
      if (seenGroups.has(e.group)) continue;
      seenGroups.add(e.group);
      const active = activeGroupEntry(
        entriesForHero(heroId).filter((x) => x.group === e.group),
        flags
      );
      if (active?.nameplate) chips.push({ chip: toChip(active), on: true });
    } else {
      const on = !!flags?.[e.flag];
      if (on || e.nameplate!.showWhenAbsent) chips.push({ chip: toChip(e), on });
    }
  }
  chips.push(...denyChipsFor(flags));
  return chips;
};

/**
 * The printed-stat overrides in force for one hero given its live flags: the
 * `stats` of every ACTIVE registry entry (a set standalone flag; a group's active
 * member, its `isDefault` included). The first active entry in registry order
 * wins a stat two entries both set. `{}` for a hero with no active override, so
 * callers fall back to the deck JSON (`overrides.move ?? hero.move`).
 */
export const flagStatOverridesFor = (
  heroId: string,
  flags: Record<string, boolean> | undefined
): FlagStatOverrides => {
  const out: FlagStatOverrides = {};
  const seenGroups = new Set<string>();
  for (const e of entriesForHero(heroId)) {
    let active: HeroStateFlag | null;
    if (e.group) {
      if (seenGroups.has(e.group)) continue;
      seenGroups.add(e.group);
      active = activeGroupEntry(
        entriesForHero(heroId).filter((x) => x.group === e.group),
        flags
      );
    } else {
      active = flags?.[e.flag] ? e : null;
    }
    if (active?.stats?.move !== undefined && out.move === undefined) out.move = active.stats.move;
  }
  return out;
};

// ---------------------------------------------------------------------------
// "Off the board" — derived from the POSE, not an engine flag (xenomorph train N6)
// ---------------------------------------------------------------------------

/** Engine flags whose registry pill already says the hero is off the board
 *  (SLAVE I, JASON_RETURN) — a second "off the board" pill beside them is noise. */
const OFF_BOARD_COVERED_BY_FLAG = ["SLAVE_I", "JASON_RETURN"];

/** A hero that is ALIVE but has no space on the board: a card removed it (Boba,
 *  Jason, Gerry's benign removal) or the deck starts it there (the Xenomorph). HP
 *  alone renders fine and reads as "on the board"; nothing else says otherwise.
 *  A defeated hero is also space-less but is dead, not off the board — never. */
export const isHeroOffBoard = (
  hero: Pick<ViewFighter, "space" | "defeated"> | null | undefined
): boolean => !!hero && !hero.defeated && !hero.space;

/** Sibling of `flagChipsFor` for the pose-keyed pill: [] unless the hero is off
 *  the board and no flag pill already says so. Same `{chip,on}` shape. */
export const offBoardChipsFor = (
  hero: Pick<ViewFighter, "space" | "defeated"> | null | undefined,
  flags: Record<string, boolean> | undefined
): { chip: FlagHudChip; on: boolean }[] =>
  isHeroOffBoard(hero) && !OFF_BOARD_COVERED_BY_FLAG.some((f) => flags?.[f])
    ? [
        {
          on: true,
          chip: {
            flag: "OFF_BOARD",
            onLabel: "OFF THE BOARD",
            offLabel: "",
            title: "This hero is not on the board right now",
          },
        },
      ]
    : [];

// ---------------------------------------------------------------------------
// Action-denial flags — the `DENY:` reserved namespace (protocol v0.51.0, engine
// #462). NOT a hero mechanic: any seat can be denied by any deck, so these are
// deliberately outside HERO_STATE_FLAGS' hero-gated registry.
// ---------------------------------------------------------------------------

/**
 * The `flags` prefix that marks an ACTION DENIAL rather than a hero state. The
 * protocol reserves it: `DENY:DRAW` / `DENY:MANEUVER` / `DENY:SCHEME` /
 * `DENY:ATTACK` mean the seat may not do that thing (the engine enforces it, the
 * client only has to SAY it), `DENY:TURN` means its next turn is skipped, and any
 * other `DENY:<X>` means it may not enter the flag `<X>`.
 */
export const DENY_PREFIX = "DENY:";

/** Player-facing words for the denials the protocol names. Anything else falls
 *  back to `NO <X>` — the namespace is open, and an unrendered denial is worse
 *  than a generically-worded one. */
const DENY_LABELS: Record<string, string> = {
  DRAW: "NO DRAW",
  MANEUVER: "NO MANEUVER",
  SCHEME: "NO SCHEME",
  ATTACK: "NO ATTACK",
  TURN: "TURN SKIPPED",
};

export const denyLabel = (flag: string): string => {
  const what = flag.slice(DENY_PREFIX.length);
  return DENY_LABELS[what] ?? `NO ${what}`;
};

/**
 * Nameplate chips for every denial on a seat, in sorted-key order so two seats
 * with the same denials read the same way. Boba Fett's INHIBITOR bounty is the
 * first consumer (`DENY:DRAW` for the current turn), but nothing here is
 * Boba-specific — the protocol reserved the namespace for Flash and the Black
 * Knight too, and they get this for free.
 *
 * A denied seat is otherwise unexplained: a turn that opens and immediately ends,
 * or a draw that silently does not happen, reads as a bug. Note the wire collapses
 * duplicates (denials append in the engine, two overlapping ones arrive as one
 * key), so this renders PRESENCE, never a count.
 */
export const denyChipsFor = (
  flags: Record<string, boolean> | undefined
): { chip: FlagHudChip; on: boolean }[] =>
  Object.keys(flags ?? {})
    .filter((f) => f.startsWith(DENY_PREFIX) && flags![f])
    .sort()
    .map((f) => ({ chip: { flag: f, onLabel: denyLabel(f), offLabel: "" }, on: true }));

/**
 * The board-token badge for a denied seat, or null. One badge however many
 * denials are live — the board has a single badge slot and "this seat is under a
 * denial" is the readable part; the nameplate pills name which. Sorted so the
 * badge is deterministic.
 */
export const denyTokenBadgeFor = (
  flags: Record<string, boolean> | undefined
): FlagTokenBadge | null => {
  const denials = Object.keys(flags ?? {})
    .filter((f) => f.startsWith(DENY_PREFIX) && flags![f])
    .sort();
  if (denials.length === 0) return null;
  return {
    icon: "🚫",
    label: denyLabel(denials[0]),
    title: denials.map(denyLabel).join(" · "),
    // Warning amber on near-black: not the cold slate of PINNED (which can sit on
    // the very same token — CARBONITE pins while INHIBITOR denies), and not any
    // deck's palette.
    bg: "#7A4A0B",
    color: "#FFE9C2",
  };
};

/**
 * The winning token variant for one fighter's hero given its live flags: which
 * registry entry, and whether its `on` (flag set / group-default) or `off`
 * (absent two-state variant) presentation applies. A set flag wins (first in
 * registry order); with none set, an exclusive group falls back to its
 * `isDefault` (`on`), and a standalone two-state flag shows its `off`. Considers
 * entries bearing EITHER a badge or portrait art, so badge and art always resolve
 * the SAME variant and never disagree. Null when the hero has no token entry.
 */
const activeTokenVariant = (
  heroId: string | undefined,
  flags: Record<string, boolean> | undefined
): { entry: HeroStateFlag; on: boolean } | null => {
  if (!heroId) return null;
  const entries = entriesForHero(heroId).filter((e) => e.token || e.tokenArt);
  for (const e of entries) if (flags?.[e.flag]) return { entry: e, on: true };
  for (const e of entries) {
    if (e.isDefault) return { entry: e, on: true };
    if (e.token?.off || e.tokenArt?.off) return { entry: e, on: false };
  }
  return null;
};

const badgeOf = (v: { entry: HeroStateFlag; on: boolean }): FlagTokenBadge | null =>
  (v.on ? v.entry.token?.on : v.entry.token?.off) ?? null;

const artOf = (v: { entry: HeroStateFlag; on: boolean }): string | null =>
  (v.on ? v.entry.tokenArt?.on : v.entry.tokenArt?.off) ?? null;

/**
 * Resolve the single token badge for one fighter's hero, or null. Heroes with no
 * token-bearing entry get null (initials-only token as before). This is the badge
 * a state DECLARES; art-driven suppression (`hideBadgeWhenArt`) is applied by the
 * composed `fighterTokenStateFor`, so this stays a pure per-state unit.
 */
export const fighterTokenBadgeFor = (
  heroId: string | undefined,
  flags: Record<string, boolean> | undefined
): FlagTokenBadge | null => {
  const v = activeTokenVariant(heroId, flags);
  return v ? badgeOf(v) : null;
};

/**
 * Resolve the per-state HERO-token PORTRAIT art override for one fighter's hero,
 * or null to fall back to the deck's fixed `tokenImageUrl`. Reads the same active
 * variant as the badge, so tide art and tide badge always agree.
 */
export const fighterTokenArtFor = (
  heroId: string | undefined,
  flags: Record<string, boolean> | undefined
): string | null => {
  const v = activeTokenVariant(heroId, flags);
  return v ? artOf(v) : null;
};

/**
 * Combined token presentation for one fighter's hero: the corner `badge` and the
 * HERO-token portrait art override (`heroArtUrl`). When the active variant swaps
 * art AND its entry sets `hideBadgeWhenArt`, the badge is dropped (the portrait
 * conveys the state). Both fields null for a hero with no token entry.
 */
export interface FighterTokenState {
  badge: FlagTokenBadge | null;
  /** HERO-token portrait override URL, or null to keep the deck's fixed art. */
  heroArtUrl: string | null;
}

export const fighterTokenStateFor = (
  heroId: string | undefined,
  flags: Record<string, boolean> | undefined
): FighterTokenState => {
  const v = activeTokenVariant(heroId, flags);
  if (!v) return { badge: null, heroArtUrl: null };
  const heroArtUrl = artOf(v);
  const badge = heroArtUrl && v.entry.hideBadgeWhenArt ? null : badgeOf(v);
  return { badge, heroArtUrl };
};

/**
 * Per-owner token state for a set of seats. ProBoard resolves both the badge and
 * the portrait-art swap by fighter owner (ViewFighter carries owner, not heroId),
 * so callers pre-resolve here — ONE map feeding both the `fighterTokenBadge` and
 * `fighterTokenArt` props. Owners whose state has neither a badge nor an art
 * override are omitted.
 *
 * The corner badge merges three state families into the single slot, in this
 * precedence: a flag-driven badge (tide / druid form) wins; then an ACTION DENIAL
 * (`DENY:*`); then a counter/pile-driven badge (Nancy's CLUE, Luke's TRAINING pile,
 * Boba's bounty count).
 *
 * Denial outranks the counter deliberately. A denial is transient — one turn, then
 * gone — and unexplained if unseen, whereas a counter is durable and also on the
 * nameplate pill, so it loses the slot for a turn and comes straight back. The one
 * place this bites is a bountied seat that is ALSO inhibited: the board shows 🚫
 * that turn instead of the bounty count, which the plate still spells out in full.
 */
export const fighterTokenStateByOwner = (
  players: Array<{
    id: PlayerId;
    heroId: string;
    flags?: Record<string, boolean>;
    counters?: Record<string, number>;
    /** v25 set-aside piles (v33: entries, see PileEntry); absent on an untucked seat. */
    piles?: Record<string, PileEntry[]>;
  }>
): Partial<Record<PlayerId, FighterTokenState>> =>
  Object.fromEntries(
    players
      .map((p) => {
        const flagState = fighterTokenStateFor(p.heroId, p.flags);
        const badge =
          flagState.badge ??
          denyTokenBadgeFor(p.flags) ??
          fighterTokenCounterBadgeFor(p.heroId, p.counters, p.piles);
        return [p.id, { badge, heroArtUrl: flagState.heroArtUrl }] as const;
      })
      .filter(([, st]) => st.badge || st.heroArtUrl)
  );
