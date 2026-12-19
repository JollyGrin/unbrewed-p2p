/**
 * The "juice" hook for Pro matches: diffs each server snapshot into FxEvents
 * (fxEvents.ts), plays the matching sounds (sfx.ts) and manages the transient
 * board visuals (floating damage numbers, block/K.O. bursts) plus the
 * hurt-vignette trigger. Both channels have persistent toggles (localStorage)
 * surfaced as chips in the HUD.
 */
import { MutableRefObject, RefObject, useCallback, useEffect, useRef, useState } from "react";
import { FighterId, GameEvent, PlayerView, SpaceId } from "./protocol";
import { diffFxEvents } from "./fxEvents";
import { diffCombatStrike } from "./combatStrike";
import { scaledCombatTiming } from "./combatTiming";
import { sfx } from "./sfx";
import { defendCueBeats } from "./defendCue";
import { combatZeroDamageCallout } from "./combatOutcome";

/** one transient overlay on the board, anchored to a space */
export interface BoardFxItem {
  key: string;
  space: SpaceId;
  /** `revive` is a heal-coloured TEXT callout ("REVIVED: SPRINGTRAP"), drawn at the
   *  word size of BLOCKED / K.O. rather than the big-number size of `heal`. */
  kind: "damage" | "heal" | "blocked" | "defeat" | "revive";
  label: string;
}

/** A viewport point (px). Both endpoints of an arc are captured at LAUNCH. */
export interface ViewportPoint {
  x: number;
  y: number;
}

/** One in-flight damage projectile (issue #382 — the #379 battle-sequence epic).
 *  Arcs from the panel clash point to the defender's token, both as viewport rects
 *  captured at launch, so it lands correctly regardless of the board's zoom/pan
 *  transform. Rendered by the page as a fixed-position overlay; the board `−N` /
 *  ring / hit sound are delayed to its landing so cause and effect read together. */
export interface DamageArc {
  key: string;
  from: ViewportPoint;
  to: ViewportPoint;
  amount: number;
  /** amount ≥ 3 — matches the `hit-heavy` sound and sizes the projectile up. */
  heavy: boolean;
  /** flight duration (ms); the page tweens the projectile over this, then it's removed. */
  flightMs: number;
}

/** How long a board overlay (−N / +N / BLOCKED / K.O.) stays legible before it's
 *  removed. Scaled by pace exactly like the arc and the panel-linger below — a
 *  slower pace that stretched the arc's flight but left this fixed would have the
 *  "−N" vanish before the (now slower) arc even finished landing it. */
const BOARD_FX_TTL_MS = 1600;

/** A revive batch is a sequence — the hit that emptied the old dial, the revive, then
 *  (if the new form fell in the same window) the K.O. Each step trails the one before
 *  by this much (pace-scaled) so the three read in order instead of on top of each other. */
const REVIVE_STEP_MS = 400;

/* The arc's clock lives in combatTiming.ts alongside the panel-linger TTL that must
 * outlast it — see the note there (issue #517). The board damage beat is delayed by
 * ARC_LAUNCH_MS + ARC_FLIGHT_MS so it fires exactly as the projectile arrives. */

/** Optional refs the page threads in so the arc can measure its endpoints at launch:
 *  a registry of fighter-token elements (defender lookup) and the panel clash point. */
export interface GameFxRefs {
  fighterEls?: MutableRefObject<Map<FighterId, HTMLElement>>;
  clashRef?: RefObject<HTMLElement | null>;
}

const prefersReducedMotion = (): boolean => {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

const centerOf = (r: DOMRect): ViewportPoint => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
/** On-screen and measurable — a zero-size / detached rect means skip the arc. */
const usableRect = (r: DOMRect | undefined | null): r is DOMRect =>
  !!r && r.width > 0 && r.height > 0;

/** boolean persisted per-browser; defaults ON; hydration-safe (reads after mount) */
const useStoredToggle = (storageKey: string): [boolean, () => void] => {
  const [on, setOn] = useState(true);
  useEffect(() => {
    try {
      setOn(window.localStorage.getItem(storageKey) !== "off");
    } catch {
      /* storage blocked — stay on */
    }
  }, [storageKey]);
  const toggle = useCallback(() => {
    setOn((cur) => {
      const next = !cur;
      try {
        window.localStorage.setItem(storageKey, next ? "on" : "off");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, [storageKey]);
  return [on, toggle];
};

export function useGameFx(
  snapshot: { view: PlayerView; events?: GameEvent[] } | null,
  refs?: GameFxRefs,
  /** Combat pace (see lib/pro/pace.ts) as a plain multiplier — 1 = today's
   *  pace. Stretches the arc's launch/flight and how long a board overlay
   *  stays legible, proportionally with the rest of the sequence. */
  paceFactor = 1
) {
  const [soundOn, toggleSoundStored] = useStoredToggle("pro-sound-fx");
  const [visualOn, toggleVisual] = useStoredToggle("pro-visual-fx");
  const [boardFx, setBoardFx] = useState<BoardFxItem[]>([]);
  // in-flight damage projectiles (issue #382) — panel clash point → defender token
  const [arcs, setArcs] = useState<DamageArc[]>([]);
  // increments when YOUR hero takes damage — keys the red vignette flash
  const [hurtKey, setHurtKey] = useState(0);

  const prevViewRef = useRef<PlayerView | null>(null);
  const seqRef = useRef(0);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Latest refs read without re-subscribing the diff effect.
  const refsRef = useRef<GameFxRefs | undefined>(refs);
  refsRef.current = refs;
  // effects read the live toggle values without re-running on toggle
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;
  const visualRef = useRef(visualOn);
  visualRef.current = visualOn;
  // ditto for pace — a mid-sequence pace change never has to re-diff the batch
  const paceRef = useRef(paceFactor);
  paceRef.current = paceFactor;

  useEffect(() => {
    sfx.init();
    const timers = timersRef.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  // toggling sound back on gives instant feedback (and the click unlocks audio)
  const toggleSound = useCallback(() => {
    if (!soundRef.current) sfx.play("turn", { volume: 0.7 });
    toggleSoundStored();
  }, [toggleSoundStored]);

  useEffect(() => {
    if (!snapshot) return;
    const prevView = prevViewRef.current;
    const events = diffFxEvents(prevView, snapshot.view, snapshot.events);
    prevViewRef.current = snapshot.view;
    if (events.length === 0) return;

    const sound = soundRef.current;
    const visual = visualRef.current;
    // The whole sequence's clock at the player's chosen pace (lib/pro/pace.ts).
    // Recomputed per batch rather than memoized — cheap, and it means a pace
    // change mid-game applies to the NEXT combat rather than needing a remount.
    const timing = scaledCombatTiming(paceRef.current);
    const boardFxTtlMs = Math.round(BOARD_FX_TTL_MS * paceRef.current);

    // Add one board overlay + schedule its expiry (batched-friendly: each add is
    // its own state update, but they coalesce within a render tick).
    const emitBoardFx = (space: SpaceId | null, kind: BoardFxItem["kind"], label: string) => {
      if (!visual || !space) return;
      const item: BoardFxItem = { key: `fx-${seqRef.current++}`, space, kind, label };
      setBoardFx((cur) => [...cur, item]);
      timersRef.current.push(
        setTimeout(() => setBoardFx((cur) => cur.filter((i) => i.key !== item.key)), boardFxTtlMs)
      );
    };
    // The full "a hit landed" beat: floating number + ring + hit sound + (own hero)
    // vignette. Called immediately for ordinary damage, or at the arc's LANDING for
    // combat damage the projectile is carrying.
    const emitDamageBeat = (e: Extract<(typeof events)[number], { type: "damage" }>) => {
      if (sound) sfx.play(e.amount >= 3 ? "hit-heavy" : "hit");
      emitBoardFx(e.space, "damage", `−${e.amount}`);
      if (visual && e.mine && e.heroHit) setHurtKey((k) => k + 1);
    };

    // The combat's defender token — the arc's destination. combat.target is the
    // attacked fighter; captured from the resolving batch (prev, or the surviving
    // live view). A resolve this batch (COMBAT_DAMAGE/RESOLVED) is what lets a
    // damage beat arc; a plain effect/exhaustion hit never does.
    const defenderId =
      prevView?.combat?.target ?? snapshot.view.combat?.target ?? null;
    const combatResolved = (snapshot.events ?? []).some(
      (e) => e.type === "COMBAT_DAMAGE" || e.type === "COMBAT_RESOLVED"
    );
    const refsNow = refsRef.current;
    const reduced = prefersReducedMotion();
    let arcConsumed = false;
    // A later combat of the batch (#1729) plays its beat after the earlier ones, on the
    // same clock the panel uses for them (combatStrike's queueFollowOns: one
    // lingerHoldMs per combat before it) — its arc, float, sound and K.O. wait with it.
    // `arcedCombats` is `arcConsumed` per later combat.
    // The panel holds a later combat behind the first only when the first STRUCK in this
    // batch (queueFollowOns): a first combat that resolved in an earlier batch leaves
    // nothing to wait for.
    const firstStruck = (() => {
      const s = prevView ? diffCombatStrike(prevView, snapshot.view, snapshot.events ?? []) : null;
      return !!s && !s.suppressStrike;
    })();
    const combatDelayMs = (combat: number | undefined) =>
      combat ? (combat - (firstStruck ? 0 : 1)) * timing.lingerHoldMs : 0;
    const arcedCombats = new Set<number>();
    // Revive sequencing (see REVIVE_STEP_MS): when a fighter's damage beat is carried
    // by the arc, the revive waits for the landing; a K.O. after a revive waits for it;
    // and a game-ending fanfare waits for the whole sequence (`reviveEndMs`, 0 = no
    // revive this batch, so every other batch keeps its timing).
    const arcedFighter = new Set<FighterId>();
    const reviveAtMs = new Map<FighterId, number>();
    let reviveEndMs = 0;
    const reviveStepMs = Math.round(REVIVE_STEP_MS * paceRef.current);
    let calloutCount = 0;
    const later = (delayMs: number, run: () => void) => {
      if (delayMs <= 0) run();
      else timersRef.current.push(setTimeout(run, delayMs));
    };

    for (const e of events) {
      switch (e.type) {
        case "commit":
          if (sound) sfx.play("commit");
          break;
        case "reveal":
          if (sound) {
            sfx.play("flip");
            // defender's card flips 0.18s after the attacker's (CombatSlot revealDelay)
            if (e.count === 2) sfx.play("flip", { delayMs: 180 });
          }
          break;
        case "draw":
          if (sound) sfx.play("draw");
          break;
        case "damage": {
          // Is THIS the combat's landed hit on the defender? If so, and an arc is
          // viable, defer the whole beat to the projectile's landing; otherwise the
          // beat fires now, exactly as before (the arc owns nothing it can't carry).
          // A later combat's hit carries its own defender (the fighter it hit).
          const hitDefenderId = e.combat ? e.fighter : defenderId;
          const isDefenderHit =
            (e.combat ? !arcedCombats.has(e.combat) : !arcConsumed) &&
            combatResolved &&
            e.amount > 0 &&
            !!hitDefenderId &&
            e.fighter === hitDefenderId;
          const defEl = hitDefenderId ? refsNow?.fighterEls?.current.get(hitDefenderId) : undefined;
          // A K.O. removes the defender token before this effect runs (fightersOnBoard
          // filters defeated), so `defEl` is absent → no arc → the beat + topple fire
          // undelayed. Same for visual-off / reduced-motion / no refs wired.
          const willArc = isDefenderHit && visual && !reduced && !!defEl && !!refsNow?.clashRef;
          const delayMs = combatDelayMs(e.combat);
          if (e.combat) {
            reviveEndMs = Math.max(
              reviveEndMs,
              delayMs + (willArc ? timing.arcLaunchMs + timing.arcFlightMs : 0)
            );
          }
          if (willArc) {
            if (e.combat) arcedCombats.add(e.combat);
            else {
              arcConsumed = true;
              arcedFighter.add(e.fighter);
            }
            launchArc(e, hitDefenderId!, delayMs);
          } else {
            later(delayMs, () => emitDamageBeat(e));
          }
          break;
        }
        case "heal":
          if (sound) sfx.play("heal");
          emitBoardFx(e.space, "heal", `+${e.amount}`);
          break;
        case "blocked":
          // Shared beat, two words: "BLOCKED" when the defense held, "NO WINNER"
          // for a ternary UNKNOWN resolve (engine #303) — borrowing the defender's
          // word there would credit a block that never happened.
          reviveEndMs = Math.max(reviveEndMs, combatDelayMs(e.combat));
          later(combatDelayMs(e.combat), () => {
            if (sound) sfx.play("blocked");
            emitBoardFx(e.space, "blocked", combatZeroDamageCallout(e.noWinner));
          });
          break;
        case "revived": {
          // A replaced defeat (William Afton → Springtrap, engine #1018): never the K.O.
          // beat for the first form. diffFxEvents put the lethal hit's `damage` ahead of
          // this, so the revive follows it — after the arc lands when the hit is arced.
          // Reuses the heal clip; the callout is its own text-sized `revive` kind.
          const atMs =
            (arcedFighter.has(e.fighter) ? timing.arcLaunchMs + timing.arcFlightMs : 0) + reviveStepMs;
          reviveAtMs.set(e.fighter, atMs);
          reviveEndMs = Math.max(reviveEndMs, atMs);
          later(atMs, () => {
            if (sound) sfx.play("heal");
            emitBoardFx(e.space, "revive", `REVIVED: ${e.name.toUpperCase()}`);
          });
          break;
        }
        case "defeated": {
          // A K.O. after a same-window revive comes after the revive callout.
          const revivedAt = reviveAtMs.get(e.fighter);
          const koAtMs =
            (revivedAt === undefined ? 0 : revivedAt + reviveStepMs) + combatDelayMs(e.combat);
          reviveEndMs = Math.max(reviveEndMs, koAtMs);
          later(koAtMs, () => {
            // your own fighter falling tolls lower
            if (sound) sfx.play("defeat", e.mine ? { rate: 0.8 } : undefined);
            emitBoardFx(e.space, "defeat", "K.O.");
          });
          break;
        }
        case "callout": {
          // Word callouts (#1623): shown one after another so two in one batch — an
          // Adventure completing AND the reach it grants — never stack on one space.
          // After the combat arc when one is in flight, like the revive. The `revive`
          // board kind is the existing word-sized positive callout; no sound.
          const atMs =
            (arcConsumed ? timing.arcLaunchMs + timing.arcFlightMs : 0) + calloutCount * reviveStepMs * 2;
          calloutCount += 1;
          later(atMs, () => emitBoardFx(e.space, "revive", e.text));
          break;
        }
        case "turn":
          if (sound) sfx.play("turn");
          break;
        case "defend":
          // Its own cue, not the turn ding: see defendCue.ts for why it is the
          // turn clip struck twice and pitched down.
          if (sound) for (const beat of defendCueBeats()) sfx.play(beat.name, beat.opts);
          break;
        case "cancel":
          // "The Snuff" (#346) — the fuse-fizzle punctuating a cancelled card.
          if (sound) sfx.play("snuff");
          break;
        // diffFxEvents emits these last, so a revive sequence in the same batch (a
        // revive + same-window K.O. that ends the game) is fully scheduled by now:
        // the fanfare trails it — hit → revive → K.O. → fanfare.
        case "victory":
          later(reviveEndMs > 0 ? reviveEndMs + reviveStepMs : 0, () => {
            if (sound) sfx.play("victory");
          });
          break;
        case "loss":
          later(reviveEndMs > 0 ? reviveEndMs + reviveStepMs : 0, () => {
            if (sound) sfx.play("loss");
          });
          break;
      }
    }

    // Schedule the projectile: at timing.arcLaunchMs measure both endpoints (do NOT
    // track a moving/zooming target — snapshot the rects here), spawn the fixed-
    // position arc, and land the board damage beat + sound at timing.arcFlightMs
    // later. Both legs are the pace-scaled clock (1× = ARC_LAUNCH_MS/ARC_FLIGHT_MS,
    // unchanged). If either rect is gone by launch (panel unmounted / token
    // off-screen), the beat fires then, undelayed relative to launch — no dropped
    // damage indicator, no duplicate.
    function launchArc(
      e: Extract<(typeof events)[number], { type: "damage" }>,
      defId: FighterId,
      extraDelayMs = 0
    ) {
      timersRef.current.push(
        setTimeout(() => {
          const clash = refsRef.current?.clashRef?.current?.getBoundingClientRect();
          const defRect = refsRef.current?.fighterEls?.current.get(defId)?.getBoundingClientRect();
          if (!usableRect(clash) || !usableRect(defRect)) {
            emitDamageBeat(e);
            return;
          }
          const arc: DamageArc = {
            key: `arc-${seqRef.current++}`,
            from: centerOf(clash),
            to: centerOf(defRect),
            amount: e.amount,
            heavy: e.amount >= 3,
            flightMs: timing.arcFlightMs,
          };
          setArcs((cur) => [...cur, arc]);
          timersRef.current.push(
            setTimeout(() => setArcs((cur) => cur.filter((a) => a.key !== arc.key)), timing.arcFlightMs)
          );
          timersRef.current.push(setTimeout(() => emitDamageBeat(e), timing.arcFlightMs));
        }, timing.arcLaunchMs + extraDelayMs)
      );
    }
  }, [snapshot]);

  return { boardFx, arcs, hurtKey, soundOn, visualOn, toggleSound, toggleVisual };
}
