/**
 * Feel-layer events for Pro games. Protocol v1 has no event stream, so — same
 * trick as gameLog.ts — semantic moments are derived by diffing consecutive
 * server views. Display-only: these events drive sounds and transient board
 * visuals and never feed anything back into play. Kept separate from the log
 * differ because the two care about different things (the log wants prose for
 * every change; this wants a handful of punchy beats with board coordinates).
 */
import { FighterId, GameEvent, PlayerId, PlayerView, SpaceId, ViewPlayer } from "./protocol";
import { isViewerOnWinningTeam } from "./teams";
import { sweptFighters } from "./sweep";
import { isHeroRevive } from "./heroRevive";
import { isNoWinner } from "./combatOutcome";
import { faceUpCommitter, isFaceUpPreRevealAttack, withFaceUpCommit } from "./faceUpCommit";
import { mustDefend } from "./defenseTurn";
import { trackCompletionOf } from "./pileTracks";
import { combatSegments } from "./combatStrike";

export type FxEvent =
  /** combat card(s) flipped face-up — count 2 means attack+defense revealed together */
  | { type: "reveal"; count: 1 | 2 }
  /** a face-down commit hit the table (own play confirmed, or opponent committed) */
  | { type: "commit" }
  | { type: "draw" }
  /** `combat` (#1729): the 1-based index, within its batch, of a LATER combat the hit
   *  belongs to (a same-batch bonus attack such as Leon's UNLOAD!). Absent for the
   *  batch's first combat and for every non-combat hit; the player plays a later
   *  combat's beat after the earlier ones, so its arc / float / sound are delayed to
   *  match (useGameFx). Same for `blocked` and `defeated`. */
  | { type: "damage"; fighter: FighterId; space: SpaceId | null; amount: number; mine: boolean; heroHit: boolean; combat?: number }
  | { type: "heal"; fighter: FighterId; space: SpaceId | null; amount: number; mine: boolean }
  /** combat resolved with zero damage dealt. `noWinner` splits the two very
   *  different reasons that happens: normally the DEFENSE HELD (a block), but a
   *  ternary `UNKNOWN` outcome (the Doppelgänger, engine #303) is nobody holding
   *  anything — the values simply matched. The board callout says which; the beat
   *  and its neutral steel colour are shared. */
  | { type: "blocked"; space: SpaceId | null; noWinner: boolean; combat?: number }
  | { type: "defeated"; fighter: FighterId; space: SpaceId | null; mine: boolean; combat?: number }
  /** a HERO's defeat was REPLACED by a revive (William Afton → Springtrap, engine
   *  #1018): the same fighter, renamed, on a new dial in the same space. Its own beat —
   *  never the K.O. for the first form. The batch's hp numbers would compare the old
   *  dial with the new one, so it is preceded by a `damage` for the hp the old dial
   *  lost (prev hp → 0) and followed by a `defeated` only if the new form also fell
   *  before the next view. */
  | { type: "revived"; fighter: FighterId; space: SpaceId | null; name: string; mine: boolean }
  /** a short WORD callout over a space, for a state change the board would otherwise
   *  show nothing for (#1623, POMNI): an Adventure completed, a fighter's reach
   *  changing, a boost card going back under the deck. No sound, no number. Several
   *  in one batch are shown one after another, in this order. */
  | { type: "callout"; space: SpaceId | null; text: string }
  /** it just became your turn */
  | { type: "turn" }
  /** the live combat just asked YOU to commit a defense. Its own beat, not a
   *  `turn`: a defense is demanded DURING the opponent's turn, so the turn cue
   *  never fires for it, and the two ask for very different things — one is
   *  "the board is yours", the other "answer this now". */
  | { type: "defend" }
  /** a cancel-effects card (Feint, …) snuffed an opponent's card text (#346) */
  | { type: "cancel" }
  | { type: "victory" }
  | { type: "loss" };

const playersById = (view: PlayerView): Map<PlayerId, ViewPlayer> => {
  const players = new Map(view.players.map((p) => [p.id, p]));
  players.set(view.self.id, {
    ...(players.get(view.self.id) ?? {}),
    id: view.self.id,
    heroId: view.self.heroId,
    you: true,
    hand: view.self.hand,
    handCount: view.self.hand.length,
    deckCount: view.self.deckCount,
    discard: view.self.discard,
    committedCard: view.self.committedCard,
    hasCommitted: !!view.self.committedCard,
    counters: view.self.counters,
    flags: view.self.flags,
    wonCombatThisTurn: view.self.wonCombatThisTurn,
    lostCombatThisTurn: view.self.lostCombatThisTurn,
    firstAttackThisTurn: view.self.firstAttackThisTurn,
    playedACardThisTurn: view.self.playedACardThisTurn,
    tookDamageThisTurn: view.self.tookDamageThisTurn,
  });
  if (view.opponent) {
    players.set(view.opponent.id, {
      ...(players.get(view.opponent.id) ?? {}),
      id: view.opponent.id,
      heroId: view.opponent.heroId,
      you: false,
      handCount: view.opponent.handCount,
      deckCount: view.opponent.deckCount,
      discard: view.opponent.discard,
      hasCommitted: view.opponent.hasCommitted,
      counters: view.opponent.counters,
      flags: view.opponent.flags,
      wonCombatThisTurn: view.opponent.wonCombatThisTurn,
      lostCombatThisTurn: view.opponent.lostCombatThisTurn,
      firstAttackThisTurn: view.opponent.firstAttackThisTurn,
      playedACardThisTurn: view.opponent.playedACardThisTurn,
      tookDamageThisTurn: view.opponent.tookDamageThisTurn,
    });
  }
  return withFaceUpCommit(players, view);
};

export function diffFxEvents(
  prev: PlayerView | null,
  next: PlayerView,
  gameEvents: GameEvent[] = []
): FxEvent[] {
  // First snapshot (join/reconnect) is a state dump, not a play — no fanfare.
  if (!prev) return [];

  const events: FxEvent[] = [];

  const prevPlayers = playersById(prev);
  const nextPlayers = playersById(next);

  // Combat commits/reveals first: the flip is the cause, damage the consequence,
  // so the sounds should layer in that order.
  const selfCommitted =
    (!!next.self.committedCard && !prev.self.committedCard) ||
    (faceUpCommitter(next) === next.you && faceUpCommitter(prev) !== next.you);
  const otherCommitted = [...nextPlayers].some(([player, nextPlayer]) => {
    if (player === next.you) return false;
    return nextPlayer.hasCommitted && !prevPlayers.get(player)?.hasCommitted;
  });
  if (selfCommitted || otherCommitted) events.push({ type: "commit" });

  // The flip sound belongs to the REVEAL. A face-up commit (#772) fills the attack
  // slot one decision earlier, at COMMIT_DEFENSE — that batch gets the commit beat
  // above instead — and the reveal beat then fires on the batch that leaves that
  // stage, even though the slot never changed from null. A sub-attack / linked-card
  // face is untouched: it was, and stays, a reveal the moment it appears.
  const nextFaceUp = isFaceUpPreRevealAttack(next.combat);
  const attackerFlipped =
    !!next.combat?.attackerCard &&
    !nextFaceUp &&
    (!prev.combat?.attackerCard || isFaceUpPreRevealAttack(prev.combat));
  const defenderFlipped = !!next.combat?.defenderCard && !prev.combat?.defenderCard;
  if (attackerFlipped || defenderFlipped) {
    events.push({ type: "reveal", count: attackerFlipped && defenderFlipped ? 2 : 1 });
  }

  // Fighters: damage / heal / defeat. A defeated fighter leaves the board
  // (space -> null), so fall back to where it stood for the visual.
  const prevFighters = new Map(prev.fighters.map((f) => [f.id, f]));
  // Fighters removed by the elimination sweep drop to hp:0 with no
  // DAMAGE_APPLIED — their hp drop is not combat damage, so skip the phantom
  // number and don't let it count as "damage this snapshot" (issue #212).
  const swept = sweptFighters(gameEvents);
  // A batch can hold more than one combat (#1729): the first ends and a bonus attack
  // opens and resolves behind it (Leon's undefendable UNLOAD!, COVER FIRE). The hp
  // diff is batch-wide, so a later combat's attack damage is split back out here by
  // the engine's per-combat DAMAGE_APPLIED / FIGHTER_DEFEATED events, using the same
  // segmentation the panel's beats use (combatSegments). One combat → `later` stays
  // empty and nothing below changes.
  const segments = combatSegments(gameEvents);
  const later = new Map<FighterId, { combat: number; amount: number }[]>();
  const defeatedIn = new Map<FighterId, number>();
  segments.forEach((seg, i) => {
    if (i === 0) return;
    for (const e of seg) {
      if (e.type === "DAMAGE_APPLIED" && e.source === "ATTACK" && e.amount > 0) {
        later.set(e.fighter, [...(later.get(e.fighter) ?? []), { combat: i, amount: e.amount }]);
      } else if (e.type === "FIGHTER_DEFEATED") {
        defeatedIn.set(e.fighter, i);
      }
    }
  });
  let anyHpDrop = false;
  // hp lost that belongs to NO later combat (the first combat's own hit, an effect, a
  // revive): it keeps vetoing the first combat's BLOCKED exactly as before (#1729).
  let ownHpDrop = false;
  for (const f of next.fighters) {
    const was = prevFighters.get(f.id);
    if (!was) continue;
    const space = f.space ?? was.space;
    const mine = f.owner === next.you;
    // A replaced defeat: keyed on a HERO alive in the previous view whose name AND
    // dial max both changed — whether or not the new form is still standing (enough
    // further damage in the same window defeats it before the next view). The hp
    // numbers would compare two different dials, so the batch narrates the blow that
    // emptied the OLD dial (prev hp → 0), the revive, then — if it fell again — the K.O.
    if (isHeroRevive(was, f)) {
      anyHpDrop = true; // the blow landed — never read this batch as a block
      ownHpDrop = true;
      if (was.hp > 0) {
        events.push({ type: "damage", fighter: f.id, space, amount: was.hp, mine, heroHit: true });
      }
      events.push({ type: "revived", fighter: f.id, space, name: f.name, mine });
      if (f.defeated) events.push({ type: "defeated", fighter: f.id, space, mine });
      continue;
    }
    if (f.hp < was.hp && !swept.has(f.id)) {
      anyHpDrop = true;
      // The part of the drop that belongs to a later combat is its own beat.
      const total = was.hp - f.hp;
      let rest = total;
      const laterHits: { combat: number; amount: number }[] = [];
      for (const hit of later.get(f.id) ?? []) {
        const amount = Math.min(hit.amount, rest);
        if (amount > 0) laterHits.push({ combat: hit.combat, amount });
        rest -= amount;
      }
      const base = { type: "damage" as const, fighter: f.id, space, mine, heroHit: f.kind === "HERO" };
      if (rest > 0) {
        ownHpDrop = true;
        events.push({ ...base, amount: rest });
      }
      for (const hit of laterHits) events.push({ ...base, ...hit });
    } else if (f.hp > was.hp) {
      events.push({ type: "heal", fighter: f.id, space, amount: f.hp - was.hp, mine });
    }
    if (f.defeated && !was.defeated) {
      const combat = defeatedIn.get(f.id);
      events.push({ type: "defeated", fighter: f.id, space, mine, ...(combat ? { combat } : {}) });
    }
  }

  // The defense held: the combat resolved this batch dealing zero damage. Keyed off
  // the SAME resolve signal the strike diff uses (COMBAT_RESOLVED / COMBAT_DAMAGE in
  // the batch, or an outcome transition off null), NOT `next.combat.outcome` —
  // which is already null when a combat resolves+ends in one STATE batch, so the old
  // gate silently dropped BLOCKED for every single-batch block/tie (#382 regression).
  // Absence of COMBAT_DAMAGE means 0 damage; the hp check guards the pre-v10 path so
  // effect-damage isn't misread as a block. Empty events + no transition → nothing
  // (join/reconnect stays silent).
  //
  // `null` — not 'UNKNOWN' — is the unresolved sentinel (engine/combat.ts writes
  // `outcome: null` on creation); the old exclusion made a Doppelgänger no-winner
  // resolve invisible on this fallback path (engine #303).
  const resolvedEvent = gameEvents.find((e) => e.type === "COMBAT_RESOLVED");
  const damageEvent = gameEvents.find((e) => e.type === "COMBAT_DAMAGE");
  const prevOutcome = prev.combat?.outcome ?? null;
  const nextOutcome = next.combat?.outcome ?? null;
  const resolvedByView = nextOutcome !== null && prevOutcome !== nextOutcome;
  const resolvedThisBatch = !!resolvedEvent || !!damageEvent || resolvedByView;
  const netDamage =
    damageEvent?.type === "COMBAT_DAMAGE" ? damageEvent.amount : next.combat?.attackDamageDealt ?? 0;
  if (segments.length > 1) {
    // One verdict per combat (#1729): a later combat's block is its own beat, and the
    // first combat's block is no longer hidden by the later combat's hp drop.
    segments.forEach((seg, i) => {
      if (!seg.some((e) => e.type === "COMBAT_RESOLVED" || e.type === "COMBAT_DAMAGE")) return;
      const dmg = seg.find((e) => e.type === "COMBAT_DAMAGE");
      const res = seg.find((e) => e.type === "COMBAT_RESOLVED");
      const dealt =
        (dmg?.type === "COMBAT_DAMAGE" ? dmg.amount : 0) > 0 ||
        seg.some((e) => e.type === "DAMAGE_APPLIED" && e.source === "ATTACK" && e.amount > 0);
      if (dealt) return;
      // The first combat keeps the old veto: an hp drop that is not a later combat's is
      // an effect or its own hit, never a block.
      if (i === 0 && ownHpDrop) return;
      const opener = seg.find(
        (e) =>
          e.type === "SUB_ATTACK_INITIATED" ||
          e.type === "BONUS_ATTACK_STARTED" ||
          e.type === "EFFECT_ATTACK_INITIATED" ||
          e.type === "ATTACK_DECLARED"
      );
      const targetId =
        opener && "target" in opener
          ? opener.target
          : i === 0
          ? prev.combat?.target ?? next.combat?.target ?? null
          : next.combat?.target ?? null;
      const target = targetId ? next.fighters.find((f) => f.id === targetId) : undefined;
      const outcome = (res?.type === "COMBAT_RESOLVED" ? res.outcome : null) ?? null;
      events.push({
        type: "blocked",
        space: target?.space ?? null,
        noWinner: isNoWinner(outcome),
        ...(i > 0 ? { combat: i } : {}),
      });
    });
  } else if (resolvedThisBatch && netDamage === 0 && !anyHpDrop) {
    const targetId = next.combat?.target ?? prev.combat?.target ?? null;
    const target = targetId ? next.fighters.find((f) => f.id === targetId) : undefined;
    // Prefer the event's outcome (authoritative, and the only source when the combat
    // resolved+ended in this batch); fall back to the surviving view's.
    const outcome =
      (resolvedEvent?.type === "COMBAT_RESOLVED" ? resolvedEvent.outcome : null) ?? nextOutcome;
    events.push({ type: "blocked", space: target?.space ?? null, noWinner: isNoWinner(outcome) });
  }

  // Cards drawn (either seat — the table should sound busy for both players).
  const drewSelf =
    next.self.deckCount < prev.self.deckCount &&
    next.self.hand.some((c) => !prev.self.hand.includes(c));
  const drewOther = [...nextPlayers].some(([player, nextPlayer]) => {
    if (player === next.you) return false;
    const prevPlayer = prevPlayers.get(player);
    return !!prevPlayer && nextPlayer.deckCount < prevPlayer.deckCount && nextPlayer.handCount > prevPlayer.handCount;
  });
  if (drewSelf || drewOther) events.push({ type: "draw" });

  // "The Snuff" (#346): a cancel-effects card foiled an opponent's card text.
  // EFFECT_CANCELED lives only on the v10 event stream (nothing in the snapshot
  // reflects it), so read it off `gameEvents`; one beat per batch however many
  // effects were cancelled. Absent on join/reconnect (empty events) — no ghost.
  if (gameEvents.some((e) => e.type === "EFFECT_CANCELED")) events.push({ type: "cancel" });

  // Word callouts for state changes nothing else on the board shows (#1623, POMNI).
  // Event-sourced, like the snuff: an Adventure completing is only pile moves, a
  // reach change only a field, and a boost card going under the deck only a count.
  // Each is anchored on the hero of the seat it happened to.
  const heroSpaceOf = (player: PlayerId): SpaceId | null => {
    const hero = next.fighters.find((f) => f.owner === player && f.kind === "HERO");
    return hero?.space ?? prevFighters.get(hero?.id ?? "")?.space ?? null;
  };
  for (const e of gameEvents) {
    const completed = trackCompletionOf(e);
    if (completed) {
      events.push({
        type: "callout",
        space: heroSpaceOf(completed.player),
        text: `${completed.goalWord.toUpperCase()} ${completed.n} COMPLETE`,
      });
    } else if (e.type === "REACH_CHANGED") {
      const f = next.fighters.find((x) => x.id === e.fighter);
      events.push({
        type: "callout",
        space: f?.space ?? prevFighters.get(e.fighter)?.space ?? null,
        text: `NOW ${e.reach}`,
      });
    } else if (e.type === "BOOST_RETRIEVED" && e.to === "DECK_BOTTOM") {
      events.push({ type: "callout", space: heroSpaceOf(e.player), text: "BOOST → BOTTOM OF DECK" });
    }
  }

  if (next.winner && !prev.winner) {
    events.push({ type: isViewerOnWinningTeam(next) ? "victory" : "loss" });
  } else if (prev.activePlayer !== next.activePlayer && next.activePlayer === next.you) {
    events.push({ type: "turn" });
  } else if (mustDefend(next) && !mustDefend(prev)) {
    // The edge only — a combat sits in COMMIT_DEFENSE across many batches while
    // the defender thinks, and every one of them would otherwise re-ring.
    events.push({ type: "defend" });
  }

  return events;
}
