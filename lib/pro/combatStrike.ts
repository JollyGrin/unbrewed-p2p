/**
 * "The strike beat" (issue #381, part of the #379 battle-sequence epic). After the
 * combat flip settles, the attack card lunges across the panel and slams into the
 * defense card; the defense card reacts by outcome (knocked back on a win, a
 * shield-bounce when blocked, a mutual shove on a tie). This module owns the PURE
 * derivation: diffing a snapshot into a single `CombatStrike` descriptor (variant +
 * damage + a stable per-combat key), and freezing the just-resolved combat into a
 * `ViewCombat` the panel can keep rendering while the strike plays.
 *
 * Presentation only — nothing here feeds back into play. Everything the strike
 * draws is captured HERE at diff time (faces, effective values, outcome, damage),
 * never re-read from the live view mid-animation, exactly like combatFx.ts's snuff
 * callout: a combat that RESOLVES and ENDS in one STATE batch already carries
 * `combat: null` by the time the panel would mount, so the strike would have no
 * panel to play in. The linger snapshot bridges that gap.
 */
import { useEffect, useRef, useState } from "react";
import {
  CardInstanceId,
  CardMeta,
  CombatOutcome,
  FighterId,
  GameEvent,
  PlayerId,
  PlayerView,
  ViewCombat,
  ViewCombatCard,
} from "./protocol";
import { LINGER_HOLD_MS, LINGER_TTL_MS, STRIKE_TTL_MS, scaledCombatTiming } from "./combatTiming";
import { isNoWinner } from "./combatOutcome";
import { isFaceUpPreRevealAttack } from "./faceUpCommit";
import { SUB_ATTACK_PREFIX } from "./subAttackChain";

/** win = attacker dealt damage (defense knocked back); blocked = defender won / 0
 *  damage (attack bounces off a shield); tie = resolved but neither side dealt
 *  damage (a neutral mutual shove). The `tie` variant is also where a ternary
 *  `UNKNOWN` outcome lands — a genuine no-winner combat (the Doppelgänger, engine
 *  #303) is exactly the mutual shove this variant was choreographed for, and its
 *  neutral compare pulse is the correct read: nobody's value glows gold. */
export type StrikeVariant = "win" | "blocked" | "tie";

export interface CombatStrike {
  /** Stable per-combat identity — the hook emits each key exactly once, so the
   *  strike plays once even if two consecutive batches satisfy the resolve test. */
  key: string;
  variant: StrikeVariant;
  /** Net damage dealt this combat (0 for blocked/tie); scales the knockback. */
  damage: number;
  /** The resolved outcome, stamped onto the frozen linger combat's outcome text. */
  outcome: CombatOutcome | null;
  /** True when this resolve was a Feint / "The Snuff" (an EFFECT_CANCELED that ENDED
   *  the combat this batch): the strike beat is suppressed so it doesn't double-animate
   *  against the Snuff callout, but the descriptor is still returned so the panel can
   *  LINGER — the strike and the panel-linger are decoupled (issue #147). The hook
   *  reads this to skip `setStrike` while still freezing the panel snapshot. */
  suppressStrike: boolean;
}

/* Both TTLs are DERIVED from the damage arc's clock in combatTiming.ts and re-exported
 * here for the panel's existing call sites. They used to be hand-tuned numbers that
 * drifted under the arc, unmounting the panel mid-flight (issue #517). */
export { LINGER_HOLD_MS, LINGER_TTL_MS, STRIKE_TTL_MS };

/** The instances that identify one combat — used to build the strike key so a new
 *  combat (fresh card instances) can never collide with the one just resolved. */
export const combatKey = (attackerCard: string | null, defenderCard: string | null): string =>
  `strike:${attackerCard ?? "none"}->${defenderCard ?? "none"}`;

/**
 * The defence face of a combat that was revealed by a singular `CARD_REVEALED` (#1733).
 * A follow-up attack (`SUB_ATTACK_INITIATED`, e.g. COVER FIRE) has its synthetic attack
 * face public from the start, so the engine reveals only the defence — as
 * `CARD_REVEALED {player, card}`, never `CARDS_REVEALED`. Only a reveal by the
 * DEFENDING seat that lands before the combat resolves counts; any other
 * `CARD_REVEALED` (a hand reveal by an effect) is not a combat face.
 */
export function revealedDefenseCard(
  events: GameEvent[],
  defenderPlayer: PlayerId | null | undefined
): CardInstanceId | null {
  if (!defenderPlayer) return null;
  for (const e of events) {
    if (e.type === "COMBAT_RESOLVED" || e.type === "COMBAT_ENDED") return null;
    if (e.type === "CARDS_REVEALED") return null;
    if (e.type === "CARD_REVEALED" && e.player === defenderPlayer) return e.card;
  }
  return null;
}

/**
 * The combat a strike belongs to: the frozen or the live one, whichever carries the
 * strike's own card instances — or null when neither does (#962 review). The strike
 * outlives the linger (`dropLinger` clears the frozen combat while the strike runs
 * out its TTL), so in a chained attack the live combat is a DIFFERENT one; pairing
 * the two would hand combat 1's lunge to combat 2's fighters.
 */
export function combatForStrike(
  strike: Pick<CombatStrike, "key">,
  lingering: ViewCombat | null,
  live: ViewCombat | null
): ViewCombat | null {
  for (const c of [lingering, live]) {
    if (c && combatKey(c.attackerCard?.instance ?? null, c.defenderCard?.instance ?? null) === strike.key) return c;
  }
  return null;
}

/**
 * Has this LIVE combat got past its face-down commit stage — i.e. are its own cards
 * revealed or is it already resolving? Used to collapse the linger hold (#602): a
 * frozen previous combat may cover a new combat's "deciding…" stage, but the instant
 * the new one shows faces or lands damage it outranks the old snapshot — never show
 * stale cards over a combat that is resolving right now.
 *
 * Event-first (the batch that reveals is authoritative even before the view catches
 * up), then the view: any outcome, a revealed attacker face (the view carries public
 * cards, which before the reveal means a sub-attack, a linked card or — #772 — a
 * face-up commit), or a stage past the two COMMIT stages.
 */
export function combatHasRevealed(combat: ViewCombat, events: GameEvent[]): boolean {
  if (
    events.some(
      (e) =>
        e.type === "CARDS_REVEALED" ||
        e.type === "COMBAT_RESOLVED" ||
        e.type === "COMBAT_DAMAGE"
    )
  )
    return true;
  if (combat.outcome !== null || combat.attackDamageDealt !== null) return true;
  // A pre-reveal FACE-UP attack card (#772 ↔ engine #555) is a commit, not a reveal:
  // it lands at COMMIT_DEFENSE with the defender still to answer, so counting it here
  // would collapse the previous combat's strike hold a whole decision early. The two
  // OTHER pre-reveal faces — a synthetic sub-attack and a linked effect attack — keep
  // counting as revealed exactly as they did before.
  if (combat.attackerCard && !isFaceUpPreRevealAttack(combat)) return true;
  if (combat.defenderCard) return true;
  return combat.stage !== "COMMIT_ATTACK" && combat.stage !== "COMMIT_DEFENSE";
}

/**
 * Which combat the panel should render (#602). Normally the live combat wins and the
 * frozen snapshot only covers the gap after it clears — but while a HOLD is active
 * the frozen combat keeps the panel, so a chained attack's commit can't yank combat
 * 1's faces out from under its still-flying damage arc. Pure, so the page has no
 * branching of its own.
 */
export function panelCombatFor(
  live: ViewCombat | null,
  lingering: ViewCombat | null,
  hold: boolean
): ViewCombat | null {
  if (hold && lingering) return lingering;
  return live ?? lingering;
}

/** How a value pill pulses on the comparison beat (issue #382): the winner glows
 *  gold, the loser dims/cracks, a tie flashes both neutrally, null = no pulse. */
export type CompareBeat = "gold" | "dim" | "neutral" | null;

/**
 * The comparison beat, derived from the strike variant so the value pulse and the
 * strike choreography never disagree about who won:
 *  - win → the attacker's value glows gold, the defender's dims.
 *  - blocked (defender won) → the defender's value glows gold, the attacker's dims.
 *  - tie → BOTH values flash neutrally, so a 0-damage draw still reads as a resolved
 *    clash rather than "nothing happened" (the #382 0-damage regression).
 */
export function comparePulseFor(
  variant: StrikeVariant | undefined,
  role: "ATTACK" | "DEFENSE"
): CompareBeat {
  if (variant === "win") return role === "ATTACK" ? "gold" : "dim";
  if (variant === "blocked") return role === "DEFENSE" ? "gold" : "dim";
  if (variant === "tie") return "neutral";
  return null;
}

/**
 * UNKNOWN is checked FIRST and defensively: a no-winner combat cannot deal attack
 * damage under the engine's only resolver (`valuesEqualUnknown` fires on equal
 * values), but if some future resolver ever returned UNKNOWN alongside damage, the
 * neutral shove is still the honest choreography — never the attacker's gold win.
 */
const strikeVariantFor = (outcome: CombatOutcome | null, damage: number): StrikeVariant =>
  isNoWinner(outcome) ? "tie" : damage > 0 ? "win" : outcome === "DEFENDER_WON" ? "blocked" : "tie";

/**
 * Split a batch's events into one run per combat (#1727): each run ends at (and
 * includes) a `COMBAT_ENDED`; whatever follows the last one is the final run. A batch
 * with no `COMBAT_ENDED` is a single run, and so is one whose later runs hold no
 * combat of their own. The engine emits a combat's whole lifecycle
 * before its `COMBAT_ENDED`, so a second combat that opens and resolves in the same
 * batch (an undefendable sub-attack such as Leon's UNLOAD!) lands in its own run.
 */
export function combatSegments(events: GameEvent[]): GameEvent[][] {
  const segments: GameEvent[][] = [];
  let current: GameEvent[] = [];
  for (const e of events) {
    current.push(e);
    if (e.type === "COMBAT_ENDED") {
      segments.push(current);
      current = [];
    }
  }
  if (current.length > 0 || segments.length === 0) segments.push(current);
  // A run with no combat of its own (no opening, no resolve — say a turn change, or a
  // cancel announced after the end) is the tail of the combat before it, not a new one.
  return segments.reduce<GameEvent[][]>((runs, seg) => {
    if (runs.length > 0 && !seg.some((e) => OPENS_OR_RESOLVES_COMBAT.has(e.type))) {
      runs[runs.length - 1] = [...runs[runs.length - 1], ...seg];
    } else runs.push(seg);
    return runs;
  }, []);
}

const OPENS_OR_RESOLVES_COMBAT = new Set<GameEvent["type"]>([
  "ATTACK_DECLARED",
  "SUB_ATTACK_INITIATED",
  "BONUS_ATTACK_STARTED",
  "EFFECT_ATTACK_INITIATED",
  "COMBAT_RESOLVED",
  "COMBAT_DAMAGE",
]);

/** A combat that resolved in the same batch AFTER the batch's first combat (#1727). */
export interface FollowOnStrike {
  strike: CombatStrike;
  /** The frozen panel for it, or null when it is still the live `next.combat` (the
   *  panel then renders the live view, which already carries its outcome). */
  combat: ViewCombat | null;
}

/**
 * The strikes of every combat that resolved in this batch AFTER its first one, in
 * order (#1727). The view never published those combats (or, for the last, publishes
 * it live), so each is rebuilt from its own events: who attacked whom (the run's
 * SUB_ATTACK_INITIATED / BONUS_ATTACK_STARTED / EFFECT_ATTACK_INITIATED /
 * ATTACK_DECLARED), its faces (CARDS_REVEALED, or the synthetic `sub-attack:<fighter>`
 * card the engine gives a sub-attack, which never gets a reveal), its values
 * (COMBAT_VALUE_BREAKDOWN) and its own outcome + damage. Empty for every batch with
 * at most one combat — that is, for almost every batch.
 */
export function followOnStrikes(
  prev: PlayerView | null,
  next: PlayerView,
  events: GameEvent[]
): FollowOnStrike[] {
  if (!prev) return [];
  const segments = combatSegments(events);
  const out: FollowOnStrike[] = [];
  const catalog = next.catalog ?? prev.catalog ?? {};
  const ownerOf = (f: string): PlayerId | null =>
    next.fighters.find((x) => x.id === f)?.owner ?? prev.fighters.find((x) => x.id === f)?.owner ?? null;

  segments.forEach((seg, i) => {
    if (i === 0) return;
    const resolvedEvent = seg.find((e) => e.type === "COMBAT_RESOLVED");
    const damageEvent = seg.find((e) => e.type === "COMBAT_DAMAGE");
    if (!resolvedEvent && !damageEvent) return;
    const live =
      i === segments.length - 1 && !seg.some((e) => e.type === "COMBAT_ENDED") ? next.combat : null;

    let attacker: FighterId | null = live?.attacker ?? null;
    let target: FighterId | null = live?.target ?? null;
    let subAttack = false;
    for (const e of seg) {
      if (
        e.type === "SUB_ATTACK_INITIATED" ||
        e.type === "BONUS_ATTACK_STARTED" ||
        e.type === "EFFECT_ATTACK_INITIATED" ||
        e.type === "ATTACK_DECLARED"
      ) {
        attacker = e.attacker;
        target = e.target;
        subAttack = e.type === "SUB_ATTACK_INITIATED";
        break;
      }
    }

    const revealed = seg.find((e) => e.type === "CARDS_REVEALED");
    const reveal = revealed?.type === "CARDS_REVEALED" ? revealed : null;
    const attackerInstance =
      reveal?.attackerCard ??
      live?.attackerCard?.instance ??
      (subAttack && attacker ? `${SUB_ATTACK_PREFIX}${attacker}` : null);
    const defenderInstance = reveal
      ? reveal.defenderCard
      : live?.defenderCard?.instance ?? revealedDefenseCard(seg, target ? ownerOf(target) : null);

    const outcome: CombatOutcome | null =
      (resolvedEvent?.type === "COMBAT_RESOLVED" ? resolvedEvent.outcome : null) ?? live?.outcome ?? null;
    const damage = damageEvent?.type === "COMBAT_DAMAGE" ? damageEvent.amount : live?.attackDamageDealt ?? 0;
    const strike: CombatStrike = {
      key: combatKey(attackerInstance, defenderInstance),
      variant: strikeVariantFor(outcome, damage),
      damage,
      outcome,
      suppressStrike:
        seg.some((e) => e.type === "EFFECT_CANCELED") && seg.some((e) => e.type === "COMBAT_ENDED"),
    };

    if (live) {
      out.push({ strike, combat: null });
      return;
    }
    const attackerPlayer = attacker ? ownerOf(attacker) : null;
    const defenderPlayer = target ? ownerOf(target) : null;
    if (!attacker || !target || !attackerPlayer || !defenderPlayer) {
      out.push({ strike, combat: null });
      return;
    }
    const breakdown = seg.find((e) => e.type === "COMBAT_VALUE_BREAKDOWN");
    const values = breakdown?.type === "COMBAT_VALUE_BREAKDOWN" ? breakdown : null;
    const face = (
      instance: CardInstanceId,
      role: "ATTACK" | "DEFENSE",
      fallback: number | null
    ): ViewCombatCard => {
      const built = faceFromEvents(instance, role, seg, catalog);
      const announced = role === "ATTACK" ? values?.effectiveAttack : values?.effectiveDefense;
      return { ...built, effectiveValue: announced ?? fallback ?? built.effectiveValue };
    };
    const subValue = seg.find((e) => e.type === "SUB_ATTACK_INITIATED");
    out.push({
      strike,
      combat: {
        attackerPlayer,
        defenderPlayer,
        attacker,
        target,
        stage: "CLEANUP",
        attackerCard: attackerInstance
          ? face(attackerInstance, "ATTACK", subValue?.type === "SUB_ATTACK_INITIATED" ? subValue.value : null)
          : null,
        defenderCard: defenderInstance ? face(defenderInstance, "DEFENSE", null) : null,
        additionalDefenseCard: null,
        outcome,
        attackDamageDealt: damage,
      },
    });
  });
  return out;
}

/**
 * Diff two consecutive snapshots into at most one strike beat, or null. Pure and
 * view+event derived (mirrors combatFx/fxEvents):
 *  - The first snapshot (prev === null) is a state dump / reconnect, never a play,
 *    so it stays silent — no ghost strike on rejoin.
 *  - A strike fires only when the combat RESOLVES this batch: a COMBAT_RESOLVED or
 *    COMBAT_DAMAGE event, or `view.combat.outcome` transitioning off null.
 *    An empty `events` join/reconnect batch yields none (there is no resolve event
 *    and no outcome transition on a mid-combat rejoin).
 *  - The STRIKE is suppressed (but the descriptor is still returned, flagged
 *    `suppressStrike`) when the batch's EFFECT_CANCELED ENDS the combat (a Feint /
 *    "The Snuff", #346/#350): that callout owns the moment, so we don't double-animate
 *    the slam — yet the panel still needs to LINGER so both committed cards + values
 *    stay visible (issue #147). A during-combat cancel that still resolves to a real
 *    hit later keeps its strike.
 */
export function diffCombatStrike(
  prev: PlayerView | null,
  next: PlayerView,
  events: GameEvent[]
): CombatStrike | null {
  if (!prev) return null;

  // Only the batch's FIRST combat is this diff's business (#1727). A batch can end one
  // combat and run a whole second one after it (Leon's undefendable UNLOAD!): reading
  // the batch as a whole stamped combat 2's resolve onto combat 1. Later combats are
  // `followOnStrikes`' job. When the batch holds more than one combat, the surviving
  // `next.combat` belongs to the LAST of them, so it is no fallback for the first.
  const segments = combatSegments(events);
  const ownEvents = segments[0];
  const nextOwn = segments.length === 1 ? next.combat : null;
  events = ownEvents;

  const resolvedEvent = events.find((e) => e.type === "COMBAT_RESOLVED");
  const damageEvent = events.find((e) => e.type === "COMBAT_DAMAGE");
  const ended = events.some((e) => e.type === "COMBAT_ENDED");
  const canceled = events.some((e) => e.type === "EFFECT_CANCELED");

  // The outcome-transition path covers a resolve that arrives without an explicit
  // COMBAT_RESOLVED event (pre-v10 batch) but where the combat survives carrying a
  // fresh outcome. When combat ends in the same batch, next.combat is already null
  // so this can't fire — the events carry the resolve instead.
  //
  // The "unresolved" sentinel is `null`, NOT 'UNKNOWN': engine/combat.ts creates a
  // combat with `outcome: null` and only ever writes a value in resolveCombat. This
  // used to also exclude 'UNKNOWN', which silently dropped the Doppelgänger's
  // no-winner resolve (engine #303) on this fallback path — an UNKNOWN outcome is a
  // RESOLVE, not a placeholder.
  const prevOutcome = prev.combat?.outcome ?? null;
  const nextOutcome = nextOwn?.outcome ?? null;
  const resolvedByView = nextOutcome !== null && prevOutcome !== nextOutcome;

  if (!resolvedEvent && !damageEvent && !resolvedByView) return null;

  // The Snuff owns the feint-cancel moment, so the STRIKE beat is suppressed when the
  // cancel ENDS the combat this batch — a normal combat also ends (COMBAT_ENDED at
  // cleanup) but has no EFFECT_CANCELED, so it is never suppressed. The descriptor is
  // still returned (flagged) rather than dropped to null: the panel-linger is
  // decoupled from the strike so the calm side-by-side reveal stays visible for the
  // Feint-ends-combat case (issue #147).
  const suppressStrike = canceled && ended;

  const outcome: CombatOutcome | null =
    (resolvedEvent?.type === "COMBAT_RESOLVED" ? resolvedEvent.outcome : null) ??
    nextOutcome;

  const damage =
    damageEvent?.type === "COMBAT_DAMAGE"
      ? damageEvent.amount
      : nextOwn?.attackDamageDealt ?? 0;

  const variant = strikeVariantFor(outcome, damage);

  // Card faces identify the combat. CARDS_REVEALED (same STATE batch when a combat
  // resolves at reveal) is authoritative; otherwise fall back to the surviving view.
  const revealed = events.find((e) => e.type === "CARDS_REVEALED");
  const attackerCard =
    (revealed?.type === "CARDS_REVEALED" ? revealed.attackerCard : null) ??
    prev.combat?.attackerCard?.instance ??
    nextOwn?.attackerCard?.instance ??
    null;
  const defenderCard =
    (revealed?.type === "CARDS_REVEALED" ? revealed.defenderCard : null) ??
    prev.combat?.defenderCard?.instance ??
    nextOwn?.defenderCard?.instance ??
    (revealed ? null : revealedDefenseCard(events, prev.combat?.defenderPlayer)) ??
    null;

  return {
    key: combatKey(attackerCard, defenderCard),
    variant,
    damage,
    outcome,
    suppressStrike,
  };
}

/** The printed value of a card instance, from the view catalog (0 when unknown —
 *  a missing pill reads better than a wrong one). */
const printedValueOf = (
  instance: CardInstanceId,
  catalog: Record<string, CardMeta>
): number => catalog[instance.split("#")[0]]?.value ?? 0;

/** The last effective value announced for a role this batch (VALUE_SET wins over an
 *  earlier VALUE_MODIFIED, both in event order), or the printed value if the server
 *  announced no adjustment. Only used for a face the live view never carried. */
const effectiveValueFor = (
  role: "ATTACK" | "DEFENSE",
  instance: CardInstanceId,
  events: GameEvent[],
  catalog: Record<string, CardMeta>
): number => {
  let value = printedValueOf(instance, catalog);
  for (const e of events) {
    if (e.type === "VALUE_SET" && e.role === role) value = e.to;
    else if (e.type === "VALUE_MODIFIED" && e.role === role) value = e.newEffective;
  }
  return value;
};

/** The value the server announced for a role in these events (pass ONE combat's own
 *  events — `combatSegments(events)[0]` for the first), or null when it announced none.
 *  This is how a frozen face learns about a modifier that landed in the very batch that
 *  ended its combat — `prev.combat` still carries the value from before it (#1745).
 *  `COMBAT_VALUE_BREAKDOWN` is authoritative (the numbers the outcome was decided on, and
 *  the only place a `setValue` override plus its deltas/boosts is already summed); with
 *  none, the last `VALUE_MODIFIED.newEffective`. `VALUE_SET.to` is deliberately NOT read:
 *  it is the override, not the card's effective value. */
export const announcedValue = (
  role: "ATTACK" | "DEFENSE",
  events: GameEvent[],
  instance?: CardInstanceId
): number | null => {
  const breakdown = events.find((e) => e.type === "COMBAT_VALUE_BREAKDOWN");
  if (breakdown?.type === "COMBAT_VALUE_BREAKDOWN") {
    const entry = role === "ATTACK" ? breakdown.attack : breakdown.defense.find((d) => d.card === instance);
    if (entry && (role === "ATTACK" || instance)) return entry.total;
  }
  let value: number | null = null;
  for (const e of events) if (e.type === "VALUE_MODIFIED" && e.role === role) value = e.newEffective;
  return value;
};

/** Reconstruct the ViewCombatCard for a face that was revealed by EVENT in the same
 *  batch that ended the combat — the live view never got to publish it. */
const faceFromEvents = (
  instance: CardInstanceId,
  role: "ATTACK" | "DEFENSE",
  events: GameEvent[],
  catalog: Record<string, CardMeta>
): ViewCombatCard => ({
  instance,
  role,
  boosts: events.flatMap((e) =>
    e.type === "CARD_BOOSTED" && e.role === role ? [e.card] : []
  ),
  effectiveValue: effectiveValueFor(role, instance, events, catalog),
});

/**
 * Freeze the just-resolved combat into a ViewCombat the panel can keep rendering
 * for the strike's duration after the live `view.combat` has already cleared. Built
 * from the last live combat (prev.combat) with the resolved outcome/damage stamped on,
 * so both faces + the outcome text survive the unmount.
 *
 * The batch's CARDS_REVEALED is GRAFTED over any face `prev.combat` was still hiding
 * (issue #517): when commit → reveal → resolve → end all arrive in ONE server drive
 * (declined defense, a bot acting in a single batch, a Feint snuff), `prev.combat` is
 * still the PRE-reveal stage with `attackerCard`/`defenderCard` null — freezing it
 * verbatim froze the dashed "no card" placeholder, so the damage arc flew out of a
 * blank card. Everything the panel draws must be captured HERE, at diff time.
 *
 * `strike` may be null when the combat's resolve landed in an EARLIER batch than its
 * end; the base combat already carries the outcome/damage in that case.
 *
 * Returns null when there was no live combat to freeze (defensive — a resolve always
 * has a preceding combat).
 */
export function captureLingeringCombat(
  prev: PlayerView,
  strike: CombatStrike | null,
  events: GameEvent[] = []
): ViewCombat | null {
  const base = prev.combat;
  if (!base) return null;

  const revealed = events.find((e) => e.type === "CARDS_REVEALED");
  const reveal = revealed?.type === "CARDS_REVEALED" ? revealed : null;
  const catalog = prev.catalog ?? {};

  // Prefer the live faces (they carry the server's boosts + effective values); only
  // fill a slot the view still had hidden. A null defenderCard in CARDS_REVEALED means
  // the defense was declined — the empty slot is then the truth, not a bug.
  const attackerCard =
    base.attackerCard ??
    (reveal ? faceFromEvents(reveal.attackerCard, "ATTACK", events, catalog) : null);
  // A follow-up attack's defence is revealed on its own (`CARD_REVEALED`, #1733).
  const soloDefense = reveal ? null : revealedDefenseCard(events, base.defenderPlayer);
  const defenderCard =
    base.defenderCard ??
    (reveal?.defenderCard
      ? faceFromEvents(reveal.defenderCard, "DEFENSE", events, catalog)
      : soloDefense
      ? faceFromEvents(soloDefense, "DEFENSE", events, catalog)
      : null);

  // A modifier announced in the batch that ENDED the combat (SOULFIRE +2, Bob's Advice)
  // never reached `prev.combat`: refresh the faces the live view carried so the frozen
  // result shows the value the outcome was decided on, not the one before the modifier
  // (#1745). Faces rebuilt from events above already read these events. Defence is only
  // refreshed for a single defense card — with an additional one the role is ambiguous.
  const refresh = (card: ViewCombatCard | null, live: ViewCombatCard | null, role: "ATTACK" | "DEFENSE") => {
    if (!card || card !== live) return card;
    if (role === "DEFENSE" && base.additionalDefenseCard) return card;
    const announced = announcedValue(role, events, card.instance);
    return announced === null ? card : { ...card, effectiveValue: announced };
  };

  return {
    ...base,
    attackerCard: refresh(attackerCard, base.attackerCard, "ATTACK"),
    defenderCard: refresh(defenderCard, base.defenderCard, "DEFENSE"),
    stage: "CLEANUP",
    outcome: strike?.outcome ?? base.outcome,
    attackDamageDealt: strike ? strike.damage : base.attackDamageDealt,
  };
}

/**
 * Manage the strike beat for the page. Returns the live `strike` descriptor (or
 * null) and a `lingeringCombat` snapshot to render the panel from once the live
 * `view.combat` has cleared in the resolving batch.
 *
 *  - Each combat's strike is emitted exactly once (deduped by its stable key).
 *  - The panel freezes on the combat → null TRANSITION, whichever batch that lands in
 *    — not only when the resolving batch itself ends the combat (issue #517). A combat
 *    that resolves in batch A (outcome stamped, combat survives for AFTER-window
 *    prompts) and ends in a later batch B used to get NO linger at all: `diffCombatStrike(B)`
 *    is null, so the panel unmounted instantly at B — mid-arc when bot cleanup drives
 *    follow fast. The last live combat is frozen instead, carrying A's outcome.
 *  - The linger is DECOUPLED from the strike: a Feint that ends combat
 *    (`suppressStrike`) fires no strike, yet the panel still lingers so both cards +
 *    values are seen (issue #147) while the Snuff callout plays over the top.
 *  - Only a RESOLVED combat lingers: a combat that vanishes without ever resolving has
 *    nothing to hold on screen, so it unmounts as before.
 *  - A new live combat HOLDS the panel instead of cancelling the linger outright
 *    (#602): while the frozen combat's damage arc and token beat are still landing
 *    (`LINGER_HOLD_MS` from the freeze) the panel keeps rendering it, then the live
 *    combat takes over. The hold collapses early the moment the NEW combat itself
 *    reveals or resolves, so presentation never lags more than one combat behind.
 */
export function useCombatStrike(
  snapshot: { view: PlayerView; events: GameEvent[] } | null,
  /** Combat pace (lib/pro/pace.ts) as a plain multiplier — 1 = today's pace
   *  (the module-level LINGER_HOLD_MS/LINGER_TTL_MS/STRIKE_TTL_MS below).
   *  Stretches the strike's on-screen life and the panel's linger/hold
   *  proportionally with the arc and damage beat those numbers are derived
   *  from (see `scaledCombatTiming` in combatTiming.ts). */
  paceFactor = 1
): {
  strike: CombatStrike | null;
  lingeringCombat: ViewCombat | null;
  /** True while the frozen combat is holding the panel against a LIVE combat —
   *  feed it to `panelCombatFor`; nothing else in the page branches on it. */
  lingerHold: boolean;
} {
  const [strike, setStrike] = useState<CombatStrike | null>(null);
  const [lingeringCombat, setLingeringCombat] = useState<ViewCombat | null>(null);
  const [lingerHold, setLingerHold] = useState(false);
  const prevViewRef = useRef<PlayerView | null>(null);
  const lastKeyRef = useRef<string | null>(null);
  /** The most recent strike descriptor, kept so a combat whose END arrives in a LATER
   *  batch than its resolve can still stamp the frozen panel with that outcome/damage. */
  const lastStrikeRef = useRef<CombatStrike | null>(null);
  const strikeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lingerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Open while the frozen combat's arc + damage beat are still landing — the window
   *  during which a new live combat is made to wait its turn (#602). */
  const holdWindowRef = useRef(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Whether a LIVE combat is currently on the table — read when the hold window
   *  closes, so a combat that has been waiting behind the hold takes the panel on
   *  that timer rather than on the next server batch. */
  const liveCombatRef = useRef(false);
  // Latest pace, read without re-subscribing the diff effect — a pace change
  // mid-sequence applies to the NEXT combat's timers, not the ones in flight.
  const paceRef = useRef(paceFactor);
  paceRef.current = paceFactor;
  /** Follow-on combats queued behind their batch's first one (#1727), oldest first.
   *  Each plays on its own timer — or at once, when a newer combat arrives first
   *  (`flushPendingBeats`), so a queued beat never lands over a newer combat. */
  const pendingBeatsRef = useRef<{ play: () => void; timer: ReturnType<typeof setTimeout> }[]>([]);

  /** Drop the frozen panel and every timer attached to it — the live combat (or an
   *  empty panel) takes over on this render. */
  const dropLinger = () => {
    if (lingerTimerRef.current) clearTimeout(lingerTimerRef.current);
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    lingerTimerRef.current = null;
    holdTimerRef.current = null;
    holdWindowRef.current = false;
    setLingeringCombat(null);
    setLingerHold(false);
  };

  /** Play one strike beat now: emit the strike (unless suppressed) and remember it. */
  const playStrike = (s: CombatStrike, strikeTtlMs: number) => {
    lastKeyRef.current = s.key;
    lastStrikeRef.current = s;
    if (s.suppressStrike) return;
    setStrike(s);
    if (strikeTimerRef.current) clearTimeout(strikeTimerRef.current);
    strikeTimerRef.current = setTimeout(() => setStrike(null), strikeTtlMs);
  };

  /** Freeze `frozen` onto the panel and open its hold window (#602). `held` = a live
   *  combat is already on the table and must wait behind it. */
  const freeze = (frozen: ViewCombat, held: boolean, timing: ReturnType<typeof scaledCombatTiming>) => {
    setLingeringCombat(frozen);
    setLingerHold(held);
    if (lingerTimerRef.current) clearTimeout(lingerTimerRef.current);
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdWindowRef.current = true;
    holdTimerRef.current = setTimeout(() => {
      holdWindowRef.current = false;
      holdTimerRef.current = null;
      // The arc has landed. A combat that has been waiting behind the hold takes the
      // panel now — and the spent snapshot goes with it, so it can never resurface if
      // that combat later vanishes. On a quiet board the snapshot just finishes its
      // own linger.
      if (liveCombatRef.current) dropLinger();
      else setLingerHold(false);
    }, timing.lingerHoldMs);
    lingerTimerRef.current = setTimeout(() => {
      lingerTimerRef.current = null;
      setLingeringCombat(null);
      setLingerHold(false);
    }, timing.lingerTtlMs);
  };

  useEffect(
    () => () => {
      if (strikeTimerRef.current) clearTimeout(strikeTimerRef.current);
      if (lingerTimerRef.current) clearTimeout(lingerTimerRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      for (const b of pendingBeatsRef.current) clearTimeout(b.timer);
      pendingBeatsRef.current = [];
    },
    []
  );

  useEffect(() => {
    if (!snapshot) return;
    const prev = prevViewRef.current;
    const next = snapshot.view;
    prevViewRef.current = next;
    liveCombatRef.current = !!next.combat;
    // The clock this batch's timers are set against — factor 1 reproduces the
    // module-level LINGER_HOLD_MS/LINGER_TTL_MS/STRIKE_TTL_MS exactly.
    const timing = scaledCombatTiming(paceRef.current);

    // A newer combat arrived while an older batch's follow-on beats (#1727) are still
    // queued: play them NOW, in order, before this batch touches the panel — a queued
    // beat must never land over a newer combat, nor be lost when it takes over.
    if (
      pendingBeatsRef.current.length > 0 &&
      (next.combat || snapshot.events.some((e) => e.type === "COMBAT_ENDED" || OPENS_OR_RESOLVES_COMBAT.has(e.type)))
    ) {
      const queued = pendingBeatsRef.current;
      pendingBeatsRef.current = [];
      for (const b of queued) {
        clearTimeout(b.timer);
        b.play();
      }
    }

    // A live combat on screen used to cancel the frozen one on the spot — which is
    // exactly the chained-attack bug (#602): combat 2's COMMIT lands 1-2s after
    // combat 1 resolves, so combat 1's damage number arrived out of a face-down
    // "deciding…" panel. The takeover is HELD instead while the arc + token beat are
    // still landing, and released (or collapsed early) below.
    if (next.combat && lingerTimerRef.current) {
      if (holdWindowRef.current && !combatHasRevealed(next.combat, snapshot.events)) {
        setLingerHold(true);
      } else {
        // Outside the hold window, or the new combat is already showing faces /
        // resolving: the live combat outranks the old snapshot immediately.
        dropLinger();
      }
    }

    const s = diffCombatStrike(prev, next, snapshot.events);
    const fresh = !!s && s.key !== lastKeyRef.current;
    // The strike beat fires only when NOT suppressed. On a Feint that ends the combat
    // (`suppressStrike`), the Snuff callout owns the slam, so we skip the strike — but
    // the panel-linger below still runs so both committed cards + values stay on screen
    // (issue #147).
    if (fresh && s) playStrike(s, timing.strikeTtlMs);

    // Combats that ran AFTER the first one inside this same batch (#1727 — Leon's
    // undefendable UNLOAD!) each get their own beat, in order: the first waits out the
    // first combat's hold when that combat struck in this batch (its arc is still
    // landing), otherwise it plays now; each later one waits out the one before.
    // Queued AFTER the first combat's freeze below, so they always land on top of it.
    const followOns = followOnStrikes(prev, next, snapshot.events).filter(
      (f) => f.strike.key !== lastKeyRef.current
    );
    const queueFollowOns = () => {
      let delay = fresh && s && !s.suppressStrike ? timing.lingerHoldMs : 0;
      for (const f of followOns) {
        const play = () => {
          playStrike(f.strike, timing.strikeTtlMs);
          if (f.combat) freeze(f.combat, liveCombatRef.current, timing);
        };
        if (delay <= 0) play();
        else {
          const beat = {
            play,
            timer: setTimeout(() => {
              pendingBeatsRef.current = pendingBeatsRef.current.filter((b) => b !== beat);
              play();
            }, delay),
          };
          pendingBeatsRef.current.push(beat);
        }
        if (!f.strike.suppressStrike) delay += timing.lingerHoldMs;
      }
    };

    // The combat left the view THIS batch → freeze it so the panel keeps rendering
    // while the strike plays (or, on a suppressed Feint, while the Snuff callout
    // resolves over the top). This runs on the transition itself, not only inside the
    // resolving batch, so a resolve-now/end-later combat still lingers (#517).
    if (!prev?.combat || next.combat) {
      queueFollowOns();
      return;
    }

    // …but only for a combat that actually RESOLVED: either this batch's descriptor, the
    // one remembered from the resolving batch (same combat), or an outcome the surviving
    // combat was already carrying. A combat that vanishes unresolved has nothing to hold.
    const carried =
      lastStrikeRef.current &&
      lastStrikeRef.current.key ===
        combatKey(prev.combat.attackerCard?.instance ?? null, prev.combat.defenderCard?.instance ?? null)
        ? lastStrikeRef.current
        : null;
    // Any non-null outcome counts as resolved — `null` is the unresolved sentinel
    // (see diffCombatStrike). Excluding 'UNKNOWN' here denied the panel-linger to a
    // Doppelgänger stalemate whose end arrived in a later batch (engine #303).
    const resolved = !!s || !!carried || prev.combat.outcome !== null;
    // The first combat's freeze sees only its OWN events (#1727): a later combat's
    // CARDS_REVEALED must never be grafted onto it.
    const frozen = resolved
      ? captureLingeringCombat(prev, s ?? carried, combatSegments(snapshot.events)[0])
      : null;
    // A fresh freeze is never itself held over anything, and it opens a new hold
    // window: from HERE — the same batch useGameFx starts the damage arc's timers
    // from — the next combat has to wait LINGER_HOLD_MS for its panel (#602).
    if (frozen) freeze(frozen, false, timing);
    queueFollowOns();
    // Diffed once per server batch on purpose; the helpers only touch refs + setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot]);

  return { strike, lingeringCombat, lingerHold };
}
