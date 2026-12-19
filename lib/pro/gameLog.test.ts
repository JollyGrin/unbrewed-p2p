import {
  actionFallbackLine,
  diffViews,
  enrichLines,
  batchPhase,
  batchTurnTag,
  counterChangeLines,
  groupLog,
  logEntriesToCsv,
  EnrichContext,
  ProLogEntry,
  ProLogLine,
} from "./gameLog";
import { CardInstanceId, GameEvent, PlayerId, PlayerView, ValueBreakdown, ViewCombat, ViewFighter } from "./protocol";

// --- fixture builders (mirrors fxEvents.test.ts) ----------------------------

const fighter = (over: Partial<ViewFighter>): ViewFighter => ({
  id: "p1/hero",
  owner: "p1",
  kind: "HERO",
  name: "King Taranis",
  space: "s1",
  tailSpace: null,
  hp: 10,
  maxHp: 10,
  reach: "MELEE",
  size: "NORMAL",
  defeated: false,
  ...over,
});

const combat = (over: Partial<ViewCombat>): ViewCombat => ({
  attackerPlayer: "p1",
  defenderPlayer: "p2",
  attacker: "p1/hero",
  target: "p2/hero",
  stage: "COMMIT_ATTACK",
  attackerCard: null,
  defenderCard: null,
  additionalDefenseCard: null,
  outcome: null,
  attackDamageDealt: null,
  ...over,
});

const view = (over: Partial<PlayerView>): PlayerView => ({
  you: "p1",
  phase: "PLAY",
  turnNumber: 1,
  activePlayer: "p1",
  actionsRemaining: 2,
  turnPhase: "ACTION_SELECT",
  maneuver: null,
  map: { schemaVersion: "1", id: "m", meta: { title: "m", minPlayers: 2, maxPlayers: 2, specialRules: false }, zones: [], spaces: [] },
  catalog: {},
  fighters: [fighter({}), fighter({ id: "p2/hero", owner: "p2", name: "Thrall", space: "s2" })],
  tokens: [],
  self: { id: "p1", heroId: "king-taranis", hand: [], deckCount: 10, discard: [], committedCard: null, counters: {}, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false },
  opponent: { id: "p2", heroId: "thrall", handCount: 5, deckCount: 10, discard: [], hasCommitted: false, counters: {}, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false },
  players: [
    { id: "p1", heroId: "fixture-p1", you: true, hand: [], handCount: 0, deckCount: 10, discard: [], committedCard: null, hasCommitted: false, counters: {}, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false },
    { id: "p2", heroId: "fixture-p2", you: false, handCount: 5, deckCount: 10, discard: [], hasCommitted: false, counters: {}, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false },
  ],
  combat: null,
  prompt: null,
  winner: null,
  ...over,
});

// The label used by diffViews (printed card title). Kept trivial for tests.
const label = (c: CardInstanceId) => c.split("#")[0].split("/").pop() ?? c;

// Resolver enrichLines gets from the page: card title / hero name / hidden.
// `seat` mirrors gameLog's seatLabel for a duel; pass `seatFor` to model a >2p
// game where non-you seats are named by id.
const ctx = (you = "p1", seatFor?: (p: string) => string): EnrichContext => ({
  you,
  label: (source) => {
    if (source === "(hidden)") return "a hidden card";
    if (source.startsWith("hero:")) return `hero ${source.slice(5)}`;
    return label(source);
  },
  seat: seatFor ?? ((p) => (p === you ? "You" : "Opponent")),
  fighter: (id) => id.split("/").pop() ?? id,
});

// Every GameEvent variant, one representative each — used to assert the
// non-allowlisted majority never creates a line.
const ALL_EVENTS: GameEvent[] = [
  { type: "HERO_PLACED", fighter: "p1/hero", space: "s1" },
  { type: "SIDEKICK_PLACED", fighter: "p1/sidekick-1", space: "s1" },
  { type: "TURN_STARTED", player: "p1", turnNumber: 2 },
  { type: "ACTION_SPENT", player: "p1", action: "MANEUVER" },
  { type: "CARD_DRAWN", player: "p1", card: "a/x#1" },
  { type: "EXHAUSTION_DAMAGE", player: "p1" },
  { type: "DAMAGE_APPLIED", fighter: "p1/hero", amount: 2, source: "ATTACK" },
  { type: "FIGHTER_DEFEATED", fighter: "p2/hero" },
  { type: "MOVE_BOOSTED", player: "p1", card: "a/x#1", boost: 2 },
  { type: "FIGHTER_MOVED", fighter: "p1/hero", path: ["s1", "s2"] },
  { type: "SCHEME_PLAYED", player: "p1", card: "a/x#1" },
  { type: "ATTACK_DECLARED", attacker: "p1/hero", target: "p2/hero" },
  { type: "CARD_COMMITTED", player: "p1" },
  { type: "CARDS_REVEALED", attackerCard: "a/x#1", defenderCard: null },
  { type: "COMBAT_DAMAGE", amount: 3 },
  { type: "COMBAT_RESOLVED", outcome: "ATTACKER_WON" },
  { type: "COMBAT_ENDED" },
  { type: "TURN_ENDED", player: "p1" },
  { type: "GAME_ENDED", winner: "p1", reason: "HERO_DEFEATED" },
  { type: "PROMPT_OPENED", player: "p1", kind: "CHOOSE_TARGET", promptId: "p" },
  { type: "PROMPT_RESOLVED", player: "p1", promptId: "p", optionId: "o" },
  { type: "CARD_BOOSTED", role: "ATTACK", card: "a/x#1", blind: false },
  { type: "BOOST_RETRIEVED", player: "p1", card: "a/x#1" },
  { type: "EFFECT_CANCELED", role: "ATTACK", scope: "s", card: "a/x#1", voided: true, boostVoided: false },
  { type: "EFFECT_RESOLVING", source: "a/x#1", window: "AFTER", player: "p1" },
  {
    type: "COMBAT_VALUE_BREAKDOWN",
    attack: { role: "ATTACK", card: "a/x#1", printed: 3, override: null, delta: 0, boosts: 0, abilityBoosts: 0, locked: false, total: 3 },
    defense: [],
    effectiveAttack: 3,
    effectiveDefense: 0,
    ignoreDefense: false,
  },
  { type: "TURN_END_FORCED", player: "p1" },
  { type: "COUNTER_CHANGED", player: "p1", name: "rage", value: 2 },
  { type: "FLAG_SET", player: "p1", flag: "f" },
  { type: "FLAG_CLEARED", player: "p1", flag: "f" },
  { type: "CARD_KEPT", player: "p1", card: "a/x#1" },
  { type: "ABILITY_BOOST_COMMITTED", player: "p1" },
  { type: "DECK_TOP_REORDERED", player: "p1", count: 2 },
  { type: "STAT_SET", fighter: "p1/hero", stat: "MOVE", to: 3, expiresAtTurn: 3, expiresAt: "END" },
  { type: "HP_FLOOR_SET", fighter: "p1/hero", floor: 1, expiresAtTurn: 3, expiresAt: "END" },
  { type: "HP_SET", fighter: "p1/hero", to: 5 },
  { type: "CARD_FOUND", player: "p1", card: "a/x#1", from: "DECK" },
  { type: "CARD_SHUFFLED_INTO_DECK", player: "p1", card: "a/x#1", from: "HAND" },
  { type: "CARD_RETURNED_TO_HAND", player: "p1", card: "a/x#1" },
  // Set-aside piles (issue #539, protocol v25) — both allowlisted new-line events.
  { type: "CARD_TUCKED", player: "p1", card: "a/x#1", pile: "TRAINING" },
  { type: "CARD_RETURNED_FROM_PILE", player: "p1", card: "a/x#1", pile: "TRAINING" },
  { type: "CARD_PLAYED_FROM_HAND", player: "p1", card: "a/x#1" },
  { type: "CARD_REVEALED", player: "p1", card: "a/x#1" },
  { type: "DECK_SHUFFLED", player: "p1" },
  { type: "MULLIGAN_TAKEN", player: "p1" },
  { type: "HAND_KEPT", player: "p2" },
  { type: "TOKEN_PLACED", token: "t1", kind: "totem", owner: "p1", space: "s1" },
  { type: "TOKEN_DESTROYED", token: "t1", kind: "totem", owner: "p1", space: "s1", reason: "EFFECT" },
  { type: "FIGHTER_REVIVED", fighter: "p1/hero", space: "s1" },
  { type: "FIGHTER_PINNED", fighter: "p1/hero", expiresAtTurn: 3, expiresAt: "END" },
  { type: "FIGHTER_TAIL_PLACED", fighter: "p1/hero", space: "s1" },
  { type: "FIGHTER_EJECTED", fighter: "p1/hero", to: "s2" },
  { type: "REGION_CLOSED", region: "hut" },
  // General Grievous nested combat (issue #288) — all allowlisted new-line events.
  { type: "COMBAT_WON_MARKED", player: "p1" },
  { type: "PLAYED_CARD_RETURNED", player: "p1", card: "a/x#1" },
  { type: "SECOND_ATTACK_COMMITTED", player: "p1" },
  { type: "BONUS_ATTACK_STARTED", attacker: "p1/hero", target: "p2/hero" },
  { type: "BONUS_ATTACK_PASSED", player: "p1" },
  { type: "SUB_ATTACK_INITIATED", attacker: "p1/sidekick-1", target: "p2/hero", value: 4 },
  // v32 effect-initiated attack (issue #671 ↔ engine #463) — an allowlisted new-line event.
  { type: "EFFECT_ATTACK_INITIATED", attacker: "p1/hero", target: "p2/hero", card: "boba-fett/seismic-charge" },
  // v29 per-fighter markers (issue #596 ↔ engine #360).
  { type: "FIGHTER_MARKED", fighter: "p2/hero", name: "MERIDIAN", count: 1, total: 1, expiresAtTurn: null, expiresAt: null },
  { type: "FIGHTER_MARKS_CLEARED", fighter: "p2/hero", name: "MERIDIAN", removed: 1 },
  // v31 atomic position swap (protocol v31 ↔ engine #445) — an allowlisted new-line event.
  { type: "POSITIONS_SWAPPED", a: "p1/hero", b: "p2/hero", aTo: ["s2"], bTo: ["s1"] },
  // v34 defender substitution (protocol v34 ↔ engine #494) — an allowlisted new-line event.
  { type: "COMBAT_DEFENDER_CHANGED", from: "p1/hero", to: "p1/sidekick-1" },
  // v38 secret fighter marks (issue #1453 ↔ engine #918) — allowlisted new-line events.
  { type: "SECRET_MARK_ASSIGNED", player: "p1", name: "MARK" },
  { type: "SECRET_MARK_REVEALED", player: "p1", name: "MARK", fighter: "p1/sidekick-2" },
  // v40 (issue #1623 ↔ engine #1053) — an allowlisted new-line event.
  { type: "REACH_CHANGED", fighter: "p1/hero", reach: "RANGED" },
  // v42 setup-time sidekick choice (issue #1717 ↔ engine #1087) — an allowlisted new-line event.
  { type: "SIDEKICK_CHOSEN", player: "p1", option: "mouse", name: "Mouse" },
];

// The allowlist — event types enrichLines is permitted to turn into new lines.
const ALLOWLIST = new Set([
  "VALUE_MODIFIED",
  "VALUE_SET",
  "EFFECT_SCHEDULED",
  "EFFECT_FIRED",
  "EFFECT_CANCELED",
  "COMBAT_VALUE_BREAKDOWN",
  "DEFENSE_IGNORED",
  "DAMAGE_PREVENTED",
  "EXHAUSTION_DAMAGE",
  "ACTIONS_GAINED",
  "CARD_RETURNED_TO_HAND",
  "CARD_SHUFFLED_INTO_DECK",
  "CARD_REVEALED",
  "CARD_TUCKED",
  "CARD_RETURNED_FROM_PILE",
  "COMBAT_WON_MARKED",
  "PLAYED_CARD_RETURNED",
  "SECOND_ATTACK_COMMITTED",
  "BONUS_ATTACK_STARTED",
  "BONUS_ATTACK_PASSED",
  "SUB_ATTACK_INITIATED",
  "EFFECT_ATTACK_INITIATED",
  "MULLIGAN_TAKEN",
  "HAND_KEPT",
  "REACH_CHANGED",
  "BOOST_RETRIEVED",
  "ABILITY_USED",
  "FIGHTER_MARKED",
  "FIGHTER_MARKS_CLEARED",
  "POSITIONS_SWAPPED",
  "COMBAT_DEFENDER_CHANGED",
  "SECRET_MARK_ASSIGNED",
  "SECRET_MARK_REVEALED",
  "SIDEKICK_CHOSEN",
]);

describe("enrichLines", () => {
  it("returns the input lines unchanged when there are no events", () => {
    const lines: ProLogLine[] = [{ text: "You drew 1 card", who: "you" }];
    expect(enrichLines(lines, [], ctx())).toEqual(lines);
  });

  it("never mutates the input lines array or its members", () => {
    const lines: ProLogLine[] = [
      { text: "You → discard: fireball", who: "you", cards: ["a/fireball#1"] },
    ];
    const snapshot = JSON.parse(JSON.stringify(lines));
    enrichLines(lines, [{ type: "CARD_DISCARDED", player: "p1", card: "a/fireball#1", reason: "BOOST" }], ctx());
    expect(lines).toEqual(snapshot);
  });

  describe("annotations (mode 1) — never change line count or order", () => {
    const reasons: [string, string][] = [
      ["BOOST", "(spent to boost)"],
      ["COMBAT", "(used in combat)"],
      ["HAND_LIMIT", "(over hand limit)"],
      ["EFFECT", "(card effect)"],
      ["MILL", "(milled)"],
    ];
    it.each(reasons)("appends %s → %s to the matching discard line", (reason, suffix) => {
      const lines: ProLogLine[] = [
        { text: "You → discard: fireball", who: "you", cards: ["a/fireball#1"] },
      ];
      const out = enrichLines(
        lines,
        [{ type: "CARD_DISCARDED", player: "p1", card: "a/fireball#1", reason: reason as never }],
        ctx()
      );
      expect(out).toHaveLength(1);
      expect(out[0].text).toBe(`You → discard: fireball ${suffix}`);
      expect(out[0].who).toBe("you");
    });

    it("rewrites a played scheme's discard line to 'played', leaving other discards alone", () => {
      const lines: ProLogLine[] = [
        { text: `You → discard: ${label("a/hex#1")}`, who: "you", cards: ["a/hex#1"] },
        { text: `Opponent → discard: ${label("a/x#2")}`, who: "opp", cards: ["a/x#2"] },
      ];
      const out = enrichLines(lines, [{ type: "SCHEME_PLAYED", player: "p1", card: "a/hex#1" }], ctx());
      expect(out.map((l) => l.text)).toEqual([`You played ${label("a/hex#1")}`, `Opponent → discard: ${label("a/x#2")}`]);
      expect(out[0].cards).toEqual(["a/hex#1"]);
    });

    it("matches strictly by instance id — a different card's discard is untouched", () => {
      const lines: ProLogLine[] = [
        { text: "You → discard: fireball", who: "you", cards: ["a/fireball#1"] },
        { text: "You → discard: shield", who: "you", cards: ["a/shield#1"] },
      ];
      const out = enrichLines(
        lines,
        [{ type: "CARD_DISCARDED", player: "p1", card: "a/shield#1", reason: "COMBAT" }],
        ctx()
      );
      expect(out.map((l) => l.text)).toEqual([
        "You → discard: fireball",
        "You → discard: shield (used in combat)",
      ]);
    });

    it("maps N discards of the same card to N events one-to-one", () => {
      const lines: ProLogLine[] = [
        { text: "You → discard: fireball", who: "you", cards: ["a/fireball#1"] },
        { text: "You → discard: fireball", who: "you", cards: ["a/fireball#2"] },
      ];
      const out = enrichLines(
        lines,
        [
          { type: "CARD_DISCARDED", player: "p1", card: "a/fireball#1", reason: "BOOST" },
          { type: "CARD_DISCARDED", player: "p1", card: "a/fireball#2", reason: "COMBAT" },
        ],
        ctx()
      );
      expect(out.map((l) => l.text)).toEqual([
        "You → discard: fireball (spent to boost)",
        "You → discard: fireball (used in combat)",
      ]);
    });

    it("adds no line when the discard event has no matching diff line", () => {
      const lines: ProLogLine[] = [{ text: "You drew 1 card", who: "you" }];
      const out = enrichLines(
        lines,
        [{ type: "CARD_DISCARDED", player: "p1", card: "a/fireball#1", reason: "BOOST" }],
        ctx()
      );
      expect(out).toEqual(lines);
    });
  });

  describe("new lines (mode 2) — allowlist only", () => {
    it("VALUE_MODIFIED renders the before/after value and delta", () => {
      const out = enrichLines([], [{ type: "VALUE_MODIFIED", role: "ATTACK", delta: 2, newEffective: 5 }], ctx());
      expect(out).toEqual([{ text: "Attack value 3 → 5 (+2)", who: "game" }]);
    });

    it("VALUE_MODIFIED names the card behind the change: the latest EFFECT_RESOLVING marker (#1745)", () => {
      const out = enrichLines(
        [],
        [
          { type: "EFFECT_RESOLVING", source: "a/old#1", window: "DURING", player: "p1" },
          { type: "EFFECT_RESOLVING", source: "a/bobs-advice#1", window: "DURING", player: "p1" },
          { type: "VALUE_MODIFIED", role: "DEFENSE", delta: 2, newEffective: 4 },
        ],
        ctx()
      );
      expect(out).toEqual([
        { text: "Defense value 2 → 4 (+2, bobs-advice)", who: "game", cards: ["a/bobs-advice#1"] },
      ]);
    });

    it("VALUE_MODIFIED stays unattributed with no marker, or a hidden / earlier-batch source", () => {
      const out = enrichLines(
        [],
        [
          { type: "EFFECT_RESOLVING", source: "(hidden)", window: "DURING", player: "p2" },
          { type: "VALUE_MODIFIED", role: "ATTACK", delta: -1, newEffective: 2 },
        ],
        ctx()
      );
      expect(out).toEqual([{ text: "Attack value 3 → 2 (-1)", who: "game" }]);
    });

    it("VALUE_SET renders 'Defense value set to N' with a locked marker", () => {
      const out = enrichLines([], [{ type: "VALUE_SET", role: "DEFENSE", to: 4, locked: true }], ctx());
      expect(out).toEqual([{ text: "Defense value set to 4 (locked)", who: "game" }]);
    });

    it("EFFECT_SCHEDULED names the source card and renders it for hover", () => {
      const out = enrichLines(
        [],
        [{ type: "EFFECT_SCHEDULED", source: "a/lightning-bolt#1", fireAt: "COMBAT_END" }],
        ctx()
      );
      expect(out).toEqual([
        { text: "lightning-bolt: effect will trigger at end of combat", who: "game", cards: ["a/lightning-bolt#1"] },
      ]);
    });

    it("EFFECT_FIRED names the source card and renders it for hover (issue #151)", () => {
      const out = enrichLines(
        [],
        [{ type: "EFFECT_FIRED", source: "a/lightning-bolt#1", fireAt: "COMBAT_END" }],
        ctx()
      );
      expect(out).toEqual([
        { text: "lightning-bolt: delayed effect resolves", who: "game", cards: ["a/lightning-bolt#1"] },
      ]);
    });

    it("resolves a 'hero:<pid>' source without rendering a card for hover", () => {
      const out = enrichLines([], [{ type: "EFFECT_FIRED", source: "hero:p2", fireAt: "END" }], ctx());
      expect(out).toEqual([{ text: "hero p2: delayed effect resolves", who: "game", cards: undefined }]);
    });

    it("renders a '(hidden)' source as 'a hidden card' and never crashes", () => {
      const out = enrichLines([], [{ type: "EFFECT_FIRED", source: "(hidden)", fireAt: "END" }], ctx());
      expect(out).toEqual([{ text: "a hidden card: delayed effect resolves", who: "game", cards: undefined }]);
    });

    it("EFFECT_CANCELED renders a Feint line naming the cancelled side (issue #346)", () => {
      const canceled = (role: "ATTACK" | "DEFENSE"): GameEvent => ({
        type: "EFFECT_CANCELED", role, scope: "s", card: "a/snuff-target#1", voided: true, boostVoided: false,
      });
      const cards = ["a/snuff-target#1"];
      expect(enrichLines([], [canceled("ATTACK")], ctx())).toEqual([
        { text: "Feint! Attack card effects were cancelled (printed value still counts)", who: "game", cards },
      ]);
      expect(enrichLines([], [canceled("DEFENSE")], ctx())).toEqual([
        { text: "Feint! Defense card effects were cancelled (printed value still counts)", who: "game", cards },
      ]);
    });

    it("DEFENSE_IGNORED and DAMAGE_PREVENTED render fixed lines", () => {
      const out = enrichLines(
        [],
        [{ type: "DEFENSE_IGNORED" }, { type: "DAMAGE_PREVENTED", scope: "ALL" }],
        ctx()
      );
      expect(out).toEqual([
        { text: "Defense ignored", who: "game" },
        { text: "Damage prevented", who: "game" },
      ]);
    });

    // issue #509: a fatal empty-deck draw showed only "took 1 damage". The
    // exhaustion rule is invisible to the view diff (the draw changes no
    // counts), so the event has to name the cause itself.
    it("EXHAUSTION_DAMAGE names the empty deck as the cause, per seat", () => {
      const out = enrichLines(
        [],
        [
          { type: "EXHAUSTION_DAMAGE", player: "p1" },
          { type: "EXHAUSTION_DAMAGE", player: "p2" },
        ],
        ctx("p1")
      );
      expect(out).toEqual([
        {
          text: "Exhaustion! Your deck is empty — drawing deals 2 damage to each of your fighters",
          who: "you",
        },
        {
          text: "Exhaustion! Opponent's deck is empty — drawing deals 2 damage to each of their fighters",
          who: "opp",
        },
      ]);
    });

    it("EXHAUSTION_DAMAGE names the acting seat in a >2p game", () => {
      const seat3p = (p: string) => (p === "p1" ? "You" : p.toUpperCase());
      const out = enrichLines([], [{ type: "EXHAUSTION_DAMAGE", player: "p3" }], ctx("p1", seat3p));
      expect(out.map((l) => l.text)).toEqual([
        "Exhaustion! P3's deck is empty — drawing deals 2 damage to each of their fighters",
      ]);
    });

    it("EXHAUSTION_DAMAGE explains the hp loss without replacing it", () => {
      // The damage itself stays a diff line (the view shows the hp change);
      // enrichLines only adds the missing "why", so the fatal draw reads as a
      // cause + effect pair instead of a bare "took 1 damage".
      const lines: ProLogLine[] = [
        { text: "The Mandalorian took 1 damage (0/14)", who: "opp" },
      ];
      const out = enrichLines(
        lines,
        [{ type: "EXHAUSTION_DAMAGE", player: "p2" }, { type: "DAMAGE_APPLIED", fighter: "p2/hero", amount: 2, source: "EXHAUSTION" }],
        ctx("p1")
      );
      expect(out.map((l) => l.text)).toEqual([
        "The Mandalorian took 1 damage (0/14)",
        "Exhaustion! Opponent's deck is empty — drawing deals 2 damage to each of their fighters",
      ]);
    });

    it("ACTIONS_GAINED attributes to you/opp and pluralizes", () => {
      const out = enrichLines(
        [],
        [
          { type: "ACTIONS_GAINED", player: "p1", amount: 1 },
          { type: "ACTIONS_GAINED", player: "p2", amount: 2 },
        ],
        ctx("p1")
      );
      expect(out).toEqual([
        { text: "You gained 1 action", who: "you" },
        { text: "Opponent gained 2 actions", who: "opp" },
      ]);
    });

    it("CARD_RETURNED_TO_HAND and CARD_REVEALED render visible Buster moments", () => {
      const out = enrichLines(
        [],
        [
          { type: "CARD_RETURNED_TO_HAND", player: "p1", card: "buster-keaton/the-great-stone-face#1" },
          { type: "CARD_REVEALED", player: "p2", card: "buster-keaton/porkpie-hat#1" },
        ],
        ctx("p1")
      );
      expect(out).toEqual([
        { text: "You returned the-great-stone-face to hand", who: "you", cards: ["buster-keaton/the-great-stone-face#1"] },
        { text: "Opponent revealed porkpie-hat", who: "opp", cards: ["buster-keaton/porkpie-hat#1"] },
      ]);
    });

    // Set-aside piles (issue #539 ↔ engine #293, protocol v25). A tuck routes a
    // played card into a public pile INSTEAD of the discard, so diffViews sees it
    // leave hand and arrive in no zone it tracks — without these lines the card
    // silently vanishes from the log.
    it("CARD_TUCKED narrates Luke parking a Training card under his hero card", () => {
      const out = enrichLines(
        [],
        [
          { type: "CARD_TUCKED", player: "p1", card: "luke-skywalker/training-size-matters-not#1", pile: "TRAINING" },
          { type: "CARD_TUCKED", player: "p2", card: "luke-skywalker/training-that-is-why-you-fail#1", pile: "TRAINING" },
        ],
        ctx("p1")
      );
      expect(out).toEqual([
        {
          text: "You tucked training-size-matters-not under your hero card (TRAINING)",
          who: "you",
          cards: ["luke-skywalker/training-size-matters-not#1"],
        },
        {
          text: "Opponent tucked training-that-is-why-you-fail under their hero card (TRAINING)",
          who: "opp",
          cards: ["luke-skywalker/training-that-is-why-you-fail#1"],
        },
      ]);
    });

    // Harry Dresden's Kinetic Rings (#1718 ↔ engine #1092): a drawn card placed on the
    // ongoing scheme is tucked into the public KINETIC pile. It is under nobody's hero card.
    it("CARD_TUCKED onto the Kinetic Rings names the scheme, not a hero card", () => {
      const out = enrichLines(
        [],
        [
          { type: "CARD_TUCKED", player: "p1", card: "harry-dresden/temple-dog#2", pile: "KINETIC" },
          { type: "CARD_TUCKED", player: "p2", card: "harry-dresden/fuego#1", pile: "KINETIC" },
        ],
        ctx("p1")
      );
      expect(out).toEqual([
        { text: "You placed temple-dog on Kinetic Rings", who: "you", cards: ["harry-dresden/temple-dog#2"] },
        { text: "Opponent placed fuego on Kinetic Rings", who: "opp", cards: ["harry-dresden/fuego#1"] },
      ]);
    });

    // Cross-player tuck (v0.49.0, engine #459 — issue #671). Boba Fett's whole deck
    // is this: `player` is the pile's HOST, `controller` is whose card it is.
    it("CARD_TUCKED credits the CONTROLLER when the bounty lands on someone else", () => {
      const out = enrichLines(
        [],
        [
          {
            type: "CARD_TUCKED",
            player: "p2", // the victim hosts the pile
            controller: "p1", // Boba still owns the card
            card: "boba-fett/bounty-its-just-business#1",
            pile: "BOUNTY_PAYMENT",
          },
        ],
        ctx("p1") // read from Boba's seat
      );
      expect(out).toEqual([
        {
          text: "You tucked bounty-its-just-business under Opponent's hero card (BOUNTY_PAYMENT)",
          who: "you",
          cards: ["boba-fett/bounty-its-just-business#1"],
        },
      ]);
    });

    it("reads the same tuck correctly from the VICTIM's seat", () => {
      const out = enrichLines(
        [],
        [
          {
            type: "CARD_TUCKED",
            player: "p2",
            controller: "p1",
            card: "boba-fett/bounty-its-just-business#1",
            pile: "BOUNTY_PAYMENT",
          },
        ],
        ctx("p2") // you are the one being bountied
      );
      // The actor is the opponent and the hero card is YOURS — the line must not
      // say "Opponent tucked … under their hero card", which is where it lands.
      expect(out[0].text).toBe(
        "Opponent tucked bounty-its-just-business under your hero card (BOUNTY_PAYMENT)"
      );
      expect(out[0].who).toBe("opp");
    });

    it("CARD_RETURNED_FROM_PILE names the HOST when the pile was someone else's", () => {
      // v0.57.0 (engine #473): the exit routes to the CONTROLLER, so `player` is who
      // gets the card and `host` is where it came from.
      const out = enrichLines(
        [],
        [
          {
            type: "CARD_RETURNED_FROM_PILE",
            player: "p1",
            host: "p2",
            card: "boba-fett/bounty-its-just-business#1",
            pile: "BOUNTY_PAYMENT",
          },
        ],
        ctx("p1")
      );
      expect(out[0].text).toBe(
        "You took bounty-its-just-business back from Opponent's BOUNTY_PAYMENT to hand"
      );
    });

    it("CARD_RETURNED_FROM_PILE narrates the inverse move", () => {
      const out = enrichLines(
        [],
        [{ type: "CARD_RETURNED_FROM_PILE", player: "p2", card: "luke-skywalker/confronting-fear#1", pile: "TRAINING" }],
        ctx("p1")
      );
      expect(out).toEqual([
        {
          text: "Opponent took confronting-fear back from TRAINING to hand",
          who: "opp",
          cards: ["luke-skywalker/confronting-fear#1"],
        },
      ]);
    });

    it("names the acting seat (not a generic 'Opponent') for >2p games", () => {
      // In a 3-player game the page passes seatLabel, which names non-you seats
      // by id — so a p3 event reads "P3", never "Opponent".
      const seat3p = (p: string) => (p === "p1" ? "You" : p.toUpperCase());
      const out = enrichLines(
        [],
        [
          { type: "ACTIONS_GAINED", player: "p3", amount: 1 },
          { type: "CARD_REVEALED", player: "p3", card: "buster-keaton/porkpie-hat#1" },
          { type: "CARD_RETURNED_TO_HAND", player: "p2", card: "buster-keaton/the-great-stone-face#1" },
        ],
        ctx("p1", seat3p)
      );
      expect(out.map((l) => l.text)).toEqual([
        "P3 gained 1 action",
        "P3 revealed porkpie-hat",
        "P2 returned the-great-stone-face to hand",
      ]);
    });

    it("appends new lines AFTER the existing diff lines, preserving order", () => {
      const lines: ProLogLine[] = [{ text: "You drew 1 card", who: "you" }];
      const out = enrichLines(lines, [{ type: "DEFENSE_IGNORED" }], ctx());
      expect(out.map((l) => l.text)).toEqual(["You drew 1 card", "Defense ignored"]);
    });
  });

  // Issue #510 ↔ engine #281 (protocol v24). Game 9VQH turn 19: Gromnir (6) + a
  // +3 ability boost = 9 met a FEINT, and the log printed the fixed "attack card
  // effects were cancelled" even though Gromnir has NO effect text — nothing was
  // cancelled and the boost legitimately stood, so correct 6 damage read as a bug.
  describe("cancel outcome + value math (issue #510)", () => {
    const cancel = (over: Partial<Extract<GameEvent, { type: "EFFECT_CANCELED" }>> = {}): GameEvent => ({
      type: "EFFECT_CANCELED", role: "ATTACK", scope: "s", card: "a/gromnir#1", voided: true, boostVoided: false, ...over,
    });

    it("says nothing was cancelled when the cancel voided nothing", () => {
      expect(enrichLines([], [cancel({ voided: false })], ctx())).toEqual([
        {
          text: "Feint had no effect — gromnir has no card effects to cancel (value and boosts still count)",
          who: "game",
          cards: ["a/gromnir#1"],
        },
      ]);
    });

    it("falls back to the role when a voided-nothing cancel names no card", () => {
      const out = enrichLines([], [cancel({ voided: false, card: null, role: "DEFENSE" })], ctx());
      expect(out).toEqual([
        {
          text: "Feint had no effect — the defense card has no card effects to cancel (value and boosts still count)",
          who: "game",
          cards: undefined,
        },
      ]);
    });

    it("keeps the historical line when the cancel really did void effects", () => {
      expect(enrichLines([], [cancel()], ctx())).toEqual([
        {
          text: "Feint! Attack card effects were cancelled (printed value still counts)",
          who: "game",
          cards: ["a/gromnir#1"],
        },
      ]);
    });

    it("names the ability boost when the cancel stripped it too (discardIfCanceled)", () => {
      expect(enrichLines([], [cancel({ boostVoided: true })], ctx())).toEqual([
        {
          text: "Feint! Attack card effects were cancelled (printed value still counts) — its ability boost was cancelled too and no longer counts",
          who: "game",
          cards: ["a/gromnir#1"],
        },
      ]);
    });

    it("treats a pre-v24 event with no `voided` flag as a real cancel", () => {
      // A v23 server omits the flag entirely; the old line is the safe default.
      const legacy = { type: "EFFECT_CANCELED", role: "ATTACK", scope: "s" } as unknown as GameEvent;
      expect(enrichLines([], [legacy], ctx())).toEqual([
        { text: "Feint! Attack card effects were cancelled (printed value still counts)", who: "game" },
      ]);
    });

    const side = (over: Partial<ValueBreakdown> = {}): ValueBreakdown => ({
      role: "ATTACK", card: "a/gromnir#1", printed: 6, override: null, delta: 0,
      boosts: 0, abilityBoosts: 0, locked: false, total: 6, ...over,
    });
    const breakdown = (over: Partial<Extract<GameEvent, { type: "COMBAT_VALUE_BREAKDOWN" }>> = {}): GameEvent => ({
      type: "COMBAT_VALUE_BREAKDOWN",
      attack: side(),
      defense: [side({ role: "DEFENSE", card: "a/feint#1", printed: 2, total: 2 })],
      effectiveAttack: 6,
      effectiveDefense: 2,
      ignoreDefense: false,
      ...over,
    });

    it("renders the 9VQH math for both sides so the damage is auditable", () => {
      const out = enrichLines(
        [],
        [
          breakdown({
            attack: side({ abilityBoosts: 3, total: 9 }),
            defense: [side({ role: "DEFENSE", card: "a/feint#1", printed: 2, delta: 1, total: 3 })],
            effectiveAttack: 9,
            effectiveDefense: 3,
          }),
        ],
        ctx()
      );
      expect(out).toEqual([
        {
          text: "Attack: 6 (gromnir) + 3 (ability boost) = 9 · Defense: 2 (feint) + 1 = 3",
          who: "game",
          cards: ["a/gromnir#1", "a/feint#1"],
        },
      ]);
    });

    it("labels attached boost cards separately from ability boosts", () => {
      const out = enrichLines([], [breakdown({ attack: side({ boosts: 4, total: 10 }), effectiveAttack: 10 })], ctx());
      expect(out[0].text).toBe("Attack: 6 (gromnir) + 4 (boost) = 10 · Defense: 2 (feint) = 2");
    });

    it("renders a negative effect delta and marks the engine's floor at 0", () => {
      const out = enrichLines(
        [],
        [breakdown({ attack: side({ delta: -8, total: 0 }), effectiveAttack: 0 })],
        ctx()
      );
      expect(out[0].text).toBe("Attack: 6 (gromnir) - 8 (min 0) = 0 · Defense: 2 (feint) = 2");
    });

    it("marks an overridden / locked value instead of inventing arithmetic", () => {
      const out = enrichLines(
        [],
        [breakdown({ attack: side({ override: 4, locked: true, total: 4 }), effectiveAttack: 4 })],
        ctx()
      );
      expect(out[0].text).toBe("Attack: 4 (gromnir, set, locked) = 4 · Defense: 2 (feint) = 2");
    });

    // Issue #737. Appa stacks TWO independent modifiers on one card: *Air Nomads*
    // OVERRIDES its value to 5, and FIRST AIRBENDER adds +1 when he out-zones the
    // opposing fighter. `effectiveValue` adds the delta on top of the override, so
    // the card reads 6 — and a 6 with no visible explanation is a bug report. The
    // line must show both halves, not just the total.
    it("shows an override and a delta stacking, not just the total", () => {
      const out = enrichLines(
        [],
        [breakdown({ attack: side({ override: 5, delta: 1, total: 6 }), effectiveAttack: 6 })],
        ctx()
      );
      expect(out[0].text).toBe("Attack: 5 (gromnir, set) + 1 = 6 · Defense: 2 (feint) = 2");
    });

    it("reads out an undefended combat and an ignored defense differently", () => {
      const none = enrichLines([], [breakdown({ defense: [], effectiveDefense: 0 })], ctx());
      expect(none[0].text).toBe("Attack: 6 (gromnir) = 6 · Defense: none");
      const ignored = enrichLines([], [breakdown({ ignoreDefense: true })], ctx());
      expect(ignored[0].text).toBe("Attack: 6 (gromnir) = 6 · Defense: ignored");
    });

    it("sums both cards when an additional defense card is in play (v22)", () => {
      const out = enrichLines(
        [],
        [
          breakdown({
            defense: [
              side({ role: "DEFENSE", card: "a/feint#1", printed: 2, total: 2 }),
              side({ role: "DEFENSE", card: "a/parry#1", printed: 3, boosts: 1, total: 4 }),
            ],
            effectiveDefense: 6,
          }),
        ],
        ctx()
      );
      expect(out[0].text).toBe("Attack: 6 (gromnir) = 6 · Defense: 2 (feint) + 3 (parry) + 1 (boost) = 6");
      expect(out[0].cards).toEqual(["a/gromnir#1", "a/feint#1", "a/parry#1"]);
    });

    it("falls back to the role for a synthetic sub-attack card with no instance", () => {
      const out = enrichLines(
        [],
        [breakdown({ attack: side({ card: null, printed: 4, total: 4 }), effectiveAttack: 4, defense: [], effectiveDefense: 0 })],
        ctx()
      );
      expect(out).toEqual([
        { text: "Attack: 4 (attack) = 4 · Defense: none", who: "game", cards: undefined },
      ]);
    });
  });

  describe("regression guard — non-allowlisted events create zero lines", () => {
    it("feeds every non-allowlisted GameEvent type through and asserts no new lines", () => {
      const nonAllowlisted = ALL_EVENTS.filter((e) => !ALLOWLIST.has(e.type));
      const lines: ProLogLine[] = [{ text: "Turn 1 — your turn", who: "game" }];
      const out = enrichLines(lines, nonAllowlisted, ctx());
      expect(out).toEqual(lines);
    });

    it("covers the whole union except the allowlist (no variant silently skipped)", () => {
      const seen = new Set(ALL_EVENTS.map((e) => e.type));
      // A discard is an annotation-only type; add it so the roster is exhaustive.
      seen.add("CARD_DISCARDED");
      // Sanity: the allowlist is a subset of what the union offers.
      for (const t of ALLOWLIST) expect(["VALUE_MODIFIED", "VALUE_SET", "EFFECT_SCHEDULED", "EFFECT_FIRED", "EFFECT_CANCELED", "COMBAT_VALUE_BREAKDOWN", "DEFENSE_IGNORED", "DAMAGE_PREVENTED", "EXHAUSTION_DAMAGE", "ACTIONS_GAINED", "CARD_RETURNED_TO_HAND", "CARD_SHUFFLED_INTO_DECK", "CARD_REVEALED", "CARD_TUCKED", "CARD_RETURNED_FROM_PILE", "COMBAT_WON_MARKED", "PLAYED_CARD_RETURNED", "SECOND_ATTACK_COMMITTED", "BONUS_ATTACK_STARTED", "BONUS_ATTACK_PASSED", "SUB_ATTACK_INITIATED", "EFFECT_ATTACK_INITIATED", "FIGHTER_MARKED", "FIGHTER_MARKS_CLEARED", "MULLIGAN_TAKEN", "HAND_KEPT", "POSITIONS_SWAPPED", "COMBAT_DEFENDER_CHANGED", "SECRET_MARK_ASSIGNED", "SECRET_MARK_REVEALED", "REACH_CHANGED", "BOOST_RETRIEVED", "SIDEKICK_CHOSEN", "ABILITY_USED"]).toContain(t);
    });
  });

  // General Grievous nested-combat events (issue #288 ↔ engine #160): each fills a
  // gap the view-diff misses because up to three combats reuse the one state.combat
  // slot, so `!prev.combat` never fires for combats 2/3. ctx().fighter strips the
  // "<pid>/" prefix in these fixtures ("hero", "sidekick-1").
  // v31 atomic position swap (protocol v31 ↔ engine #445, DSL v0.46.0). Modelled
  // on the v27 FIGHTER_REMOVED case: the diff CANNOT narrate this correctly on
  // its own (it sees two space changes and calls them two walks), so the event
  // owns the line and the diff's move branch stands down for both fighters.
  describe("POSITIONS_SWAPPED (protocol v31)", () => {
    const swap: GameEvent = {
      type: "POSITIONS_SWAPPED",
      a: "p1/hero",
      b: "p2/hero",
      aTo: ["s2"],
      bTo: ["s1"],
    };

    it("names both fighters in one neutral line", () => {
      expect(enrichLines([], [swap], ctx())).toEqual([
        { text: "hero and hero swapped places", who: "game" },
      ]);
    });

    it("uses the view's fighter names, not raw ids", () => {
      const named: EnrichContext = {
        ...ctx(),
        fighter: (id) => (id === "p1/hero" ? "Skull Kid" : "Thrall"),
      };
      expect(enrichLines([], [swap], named)[0].text).toBe("Skull Kid and Thrall swapped places");
    });

    it("replaces the two 'moved' lines rather than adding a third", () => {
      // Both heroes exchange spaces in one batch. Without the suppression this
      // read as two unrelated walks ("King Taranis moved" / "Thrall moved").
      const before = view({});
      const after = view({
        fighters: [
          fighter({ space: "s2" }),
          fighter({ id: "p2/hero", owner: "p2", name: "Thrall", space: "s1" }),
        ],
      });
      const lines = enrichLines(diffViews(before, after, label, [swap]), [swap], ctx());
      expect(lines.some((l) => /moved$/.test(l.text))).toBe(false);
      expect(lines).toContainEqual({ text: "hero and hero swapped places", who: "game" });
    });

    it("still narrates an ORDINARY move in the same batch", () => {
      // A third fighter that walked is untouched by the swap suppression.
      const larry = fighter({ id: "p1/sidekick-1", kind: "SIDEKICK", name: "Larry", space: "s3" });
      const before = view({ fighters: [fighter({}), fighter({ id: "p2/hero", owner: "p2", name: "Thrall", space: "s2" }), larry] });
      const after = view({
        fighters: [
          fighter({ space: "s2" }),
          fighter({ id: "p2/hero", owner: "p2", name: "Thrall", space: "s1" }),
          { ...larry, space: "s4" },
        ],
      });
      const lines = diffViews(before, after, label, [swap]);
      expect(lines).toContainEqual({ text: "Larry moved", who: "you" });
      expect(lines.some((l) => /^(King Taranis|Thrall) moved$/.test(l.text))).toBe(false);
    });

    it("leaves the move lines alone on a pre-v31 (event-free) batch", () => {
      const before = view({});
      const after = view({
        fighters: [
          fighter({ space: "s2" }),
          fighter({ id: "p2/hero", owner: "p2", name: "Thrall", space: "s1" }),
        ],
      });
      const lines = diffViews(before, after, label, []);
      expect(lines).toContainEqual({ text: "King Taranis moved", who: "you" });
      expect(lines).toContainEqual({ text: "Thrall moved", who: "opp" });
    });
  });

  // Maneuver-ORIGIN relocation (engine #535 ↔ protocol 34): the once-per-maneuver
  // ledger rides the view's `maneuver`, so the diff can narrate the placement as
  // what it is — STARTING the maneuver somewhere else — instead of a bare walk.
  // The line names the space the fighter now occupies (the chosen origin — the
  // same space the dock row and the replay scrubber name), and the relocation
  // branch keys on the ledger DIFF, so a later walk in the same maneuver stays a
  // plain "moved".
  describe("RELOCATE_FIGHTER (maneuver-origin relocation)", () => {
    it("names the chosen origin when the ledger gains the fighter", () => {
      const before = view({ fighters: [fighter({ space: "s1" })] });
      const after = view({
        turnPhase: "MANEUVER_MOVE",
        maneuver: { boostApplied: 0, boosted: false, moved: [], relocated: ["p1/hero"] },
        fighters: [fighter({ space: "c3" })],
      });
      const lines = diffViews(before, after, label, [
        { type: "FIGHTER_MOVED", fighter: "p1/hero", path: ["c3"] },
      ]);
      // The ORIGIN the maneuver starts from — where the figure was placed, not
      // the space it left (the dock's "Start maneuver from C3" names the same).
      expect(lines).toContainEqual({
        text: "King Taranis started its maneuver from C3",
        who: "you",
      });
      expect(lines.some((l) => l.text === "King Taranis moved")).toBe(false);
    });

    it("logs a later walk in the same maneuver as a move, not a second relocation", () => {
      // The ledger key persists for the whole maneuver, so reading it without the
      // diff narrated every subsequent step as another "started its maneuver from"
      // and the walk itself never appeared. Only the batch that ADDS the id is a
      // relocation; the c3→d4 step that follows is a walk.
      const before = view({
        turnPhase: "MANEUVER_MOVE",
        maneuver: { boostApplied: 0, boosted: false, moved: [], relocated: ["p1/hero"] },
        fighters: [fighter({ space: "c3" })],
      });
      const after = view({
        turnPhase: "MANEUVER_MOVE",
        maneuver: { boostApplied: 0, boosted: false, moved: ["p1/hero"], relocated: ["p1/hero"] },
        fighters: [fighter({ space: "d4" })],
      });
      const lines = diffViews(before, after, label, [
        { type: "FIGHTER_MOVED", fighter: "p1/hero", path: ["c3", "d4"] },
      ]);
      expect(lines).toContainEqual({ text: "King Taranis moved", who: "you" });
      expect(lines.some((l) => l.text.includes("started its maneuver"))).toBe(false);
    });

    it("keeps the bare 'moved' line when the ledger is absent (older server, plain move)", () => {
      const before = view({ fighters: [fighter({ space: "s1" })] });
      const after = view({
        turnPhase: "MANEUVER_MOVE",
        fighters: [fighter({ space: "c3" })],
      });
      const lines = diffViews(before, after, label, []);
      expect(lines).toContainEqual({ text: "King Taranis moved", who: "you" });
    });
  });

  // v34 defender substitution (protocol v34 ↔ engine #494 — Ellen Ripley's *GET
  // BEHIND ME*). Nothing the diff reads changes: same combat, same defending
  // PLAYER, same two revealed cards, both cards still in their slots. The only
  // consequence is that the damage lands on a DIFFERENT FIGHTER — so the event
  // has to own a line, or the log shows a hit on somebody who was never attacked
  // with nothing in between to explain it. This line is also the replay's record.
  // v38 secret fighter marks (issue #1453 ↔ engine #918 — the Xenomorph's Marked
  // Blip). ASSIGNED carries no bearer, so its line never names a fighter on any
  // seat; the hidden pick itself (PROMPT_RESOLVED, optionId masked for every other
  // viewer) prints nothing at all.
  describe("SECRET_MARK_* (protocol v38)", () => {
    const named: EnrichContext = { ...ctx(), fighter: (id) => (id === "p1/sidekick-2" ? "Blip 2" : id) };
    const assigned: GameEvent = { type: "SECRET_MARK_ASSIGNED", player: "p1", name: "MARK" };
    const revealed: GameEvent = { type: "SECRET_MARK_REVEALED", player: "p1", name: "MARK", fighter: "p1/sidekick-2" };

    it("narrates a hidden pick without naming the bearer, for both seats", () => {
      expect(enrichLines([], [assigned], named)).toEqual([{ text: "You chose your Marked Blip", who: "you" }]);
      expect(enrichLines([], [assigned], { ...named, you: "p2", seat: (p) => (p === "p2" ? "You" : "Opponent") })).toEqual([
        { text: "Opponent chose their Marked Blip", who: "opp" },
      ]);
      expect(JSON.stringify(enrichLines([], [assigned], named))).not.toContain("Blip 2");
    });

    it("names the bearer on the reveal, and says the Xenomorph emerges", () => {
      expect(enrichLines([], [revealed], named)).toEqual([
        { text: "Blip 2 was the Marked Blip — the Xenomorph emerges", who: "you" },
      ]);
    });

    it("prints an open assignment (ESCAPE) as one line, not as an emergence", () => {
      expect(enrichLines([], [assigned, revealed], named)).toEqual([
        { text: "Blip 2 is the Marked Blip — revealed to every seat", who: "you" },
      ]);
    });

    it("reads the same for a lone Blip summoned face-up by AIR SHAFTS / SIGNAL LOST (engine E6)", () => {
      // Engine #971: a lone Blip summoned by IT'S USING THE AIR SHAFTS / SIGNAL LOST becomes
      // the Marked Blip face-up — `assignSecretMark … open:true`, the ESCAPE wire shape —
      // so the pair arrives beside the summon, and must still print as one open line.
      const summon: GameEvent[] = [
        { type: "EFFECT_RESOLVING", source: "SIGNAL LOST", window: "IMMEDIATELY", player: "p1" },
        { type: "FIGHTER_REMOVED", fighter: "p1/hero", space: "s16" },
        { type: "FIGHTER_REVIVED", fighter: "p1/sidekick-2", space: "s11" },
        assigned,
        revealed,
      ];
      const lines = enrichLines([], summon, named);
      expect(lines).toContainEqual({ text: "Blip 2 is the Marked Blip — revealed to every seat", who: "you" });
      expect(JSON.stringify(lines)).not.toContain("emerges");
      expect(JSON.stringify(lines)).not.toContain("chose your Marked Blip");
    });

    it("never prints the masked answer of the private pick", () => {
      const hidden: GameEvent = { type: "PROMPT_RESOLVED", player: "p2", promptId: "p9", optionId: "(hidden)" };
      expect(enrichLines([], [hidden], named)).toEqual([]);
      expect(enrichLines([], [{ type: "PROMPT_OPENED", player: "p2", kind: "CHOOSE_TARGET", promptId: "p9" }, hidden], named)).toEqual([]);
    });
  });

  describe("COMBAT_ATTACKER_CHANGED (protocol v36)", () => {
    const swap: GameEvent = { type: "COMBAT_ATTACKER_CHANGED", from: "p2/hero", to: "p2/sidekick-1" };

    it("names the new attacker and who it took over from, neutral to both seats", () => {
      const named: EnrichContext = {
        ...ctx(),
        fighter: (id) => (id === "p2/hero" ? "Xenomorph" : "Blip 2"),
      };
      expect(enrichLines([], [swap], named)).toEqual([
        { text: "Blip 2 takes over from Xenomorph as the attacker", who: "game" },
      ]);
    });
  });

  describe("COMBAT_DEFENDER_CHANGED after the damage step", () => {
    it("words a post-damage takeover neutrally, and a pre-damage one as before", () => {
      const swap: GameEvent = { type: "COMBAT_DEFENDER_CHANGED", from: "p1/hero", to: "p1/sidekick-1" };
      const damage: GameEvent = { type: "COMBAT_DAMAGE", amount: 1 };
      const texts = enrichLines([], [swap, damage, swap], ctx()).map((l) => l.text);
      expect(texts).toContain("sidekick-1 takes over from hero as the defender — the damage lands on sidekick-1");
      expect(texts).toContain("sidekick-1 takes over the defense from hero");
    });
  });

  describe("COMBAT_DEFENDER_CHANGED (protocol v34)", () => {
    const swap: GameEvent = { type: "COMBAT_DEFENDER_CHANGED", from: "p1/hero", to: "p1/sidekick-1" };

    it("names who stepped in, who stepped back, and where the damage lands", () => {
      const named: EnrichContext = {
        ...ctx(),
        fighter: (id) => (id === "p1/hero" ? "Ellen Ripley" : "Newt"),
      };
      expect(enrichLines([], [swap], named)).toEqual([
        {
          text: "Newt takes over from Ellen Ripley as the defender — the damage lands on Newt",
          who: "game",
        },
      ]);
    });

    it("is neutral, not credited to either seat", () => {
      // A defense card played by the OPPONENT can move THEIR defender; colouring
      // the line by the viewer would be wrong half the time.
      expect(enrichLines([], [swap], ctx())[0].who).toBe("game");
    });

    it("narrates a chain in order, so the last one named is the one defending", () => {
      const second: GameEvent = {
        type: "COMBAT_DEFENDER_CHANGED",
        from: "p1/sidekick-1",
        to: "p1/hero",
      };
      const texts = enrichLines([], [swap, second], ctx()).map((l) => l.text);
      expect(texts).toHaveLength(2);
      expect(texts[1]).toContain("the damage lands on hero");
    });

    it("adds nothing when the batch carries no substitution", () => {
      expect(enrichLines([], [{ type: "COMBAT_ENDED" }], ctx())).toEqual([]);
    });
  });

  // The transient `reveal` op (protocol v31 ↔ engine #445) emits the SAME
  // CARD_REVEALED as revealCompareBoost, but now possibly with no combat open
  // and from the deck top as well as from hand. The line is source-neutral by
  // necessity — {player, card} is all the wire carries — so it reads correctly
  // for both origins and claims neither.
  describe("CARD_REVEALED outside combat (protocol v31)", () => {
    it("narrates a reveal with no combat in the view", () => {
      const out = enrichLines(diffViews(view({}), view({}), label, []), [
        { type: "CARD_REVEALED", player: "p2", card: "skull-kid/the-clock-tower#1" },
      ], ctx());
      expect(out).toContainEqual({
        text: "Opponent revealed the-clock-tower",
        who: "opp",
        cards: ["skull-kid/the-clock-tower#1"],
      });
    });

    it("never claims an origin — a DECK_TOP reveal must not read 'from hand'", () => {
      const out = enrichLines([], [
        { type: "CARD_REVEALED", player: "p1", card: "skull-kid/the-clock-tower#1" },
      ], ctx());
      expect(out[0].text).toBe("You revealed the-clock-tower");
      expect(out[0].text).not.toMatch(/from hand|top of deck/);
    });
  });

  describe("General Grievous nested combat (issue #288)", () => {
    const line = (event: GameEvent) => enrichLines([], [event], ctx())[0];

    it("SECOND_ATTACK_COMMITTED — names the hero readying a face-down 2nd attack", () => {
      expect(line({ type: "SECOND_ATTACK_COMMITTED", player: "p1" }).text).toBe(
        "hero readies a second attack (face down)"
      );
    });

    it("BONUS_ATTACK_STARTED — labels Combat 2 with both fighters", () => {
      expect(line({ type: "BONUS_ATTACK_STARTED", attacker: "p1/hero", target: "p2/hero" }).text).toBe(
        "Multi-Arm Barrage — Combat 2: hero vs hero"
      );
    });

    it("BONUS_ATTACK_PASSED — a game line", () => {
      const l = line({ type: "BONUS_ATTACK_PASSED", player: "p1" });
      expect(l.text).toBe("Multi-Arm Barrage — 2nd attack passed");
      expect(l.who).toBe("game");
    });

    it("SUB_ATTACK_INITIATED — a B1 Battle Droid fires Blast 'em! with the printed value", () => {
      // Grievous's flavor is kept only when the attacker resolves to a B1
      // Battle Droid — the fighter that fires the printed sub-attack (#411).
      const grievousCtx: EnrichContext = {
        ...ctx(),
        fighter: (id) => (id.endsWith("/sidekick-1") ? "B1 Battle Droid" : (id.split("/").pop() ?? id)),
      };
      expect(
        enrichLines(
          [],
          [{ type: "SUB_ATTACK_INITIATED", attacker: "p1/sidekick-1", target: "p2/hero", value: 4 }],
          grievousCtx
        )[0].text
      ).toBe("B1 Battle Droid fires Blast 'em! (4) at hero");
    });

    it("SUB_ATTACK_INITIATED — any other attacker gets a neutral bonus-attack line, never 'Blast 'em!'", () => {
      // Batman's Dark Knight [3] CRITICAL STRIKE uses the same generic op but
      // must not borrow Grievous's flavor (#411).
      const text = line({
        type: "SUB_ATTACK_INITIATED",
        attacker: "p1/hero",
        target: "p2/sidekick-1",
        value: 3,
      }).text;
      expect(text).toBe("hero makes a bonus attack (3) against sidekick-1");
      expect(text).not.toContain("Blast 'em!");
    });

    // v32 (issue #671 ↔ engine #463). The view diff already says "hero attacks
    // hero" and prints the reveal; what only the event can say is that nobody
    // declared this and that the attack card is not in the deck.
    it("EFFECT_ATTACK_INITIATED — names the linked card and says no action was spent", () => {
      const l = line({
        type: "EFFECT_ATTACK_INITIATED",
        attacker: "p1/hero",
        target: "p2/hero",
        card: "boba-fett/seismic-charge",
      });
      expect(l.text).toBe("hero attacks hero with seismic-charge — no action spent");
      expect(l.who).toBe("game");
      // The def id rides along as a hoverable card, exactly as an instance would:
      // `label` and the art resolver both split on "#" before reading the catalog.
      expect(l.cards).toEqual(["boba-fett/seismic-charge"]);
    });

    it("SUB_ATTACK_INITIATED — a chain hit is prefixed with its progress (#596)", () => {
      // engine #359's followup QUEUE can open three of these back to back; without
      // the ordinal the three lines are indistinguishable in the feed.
      const chainCtx: EnrichContext = { ...ctx(), chain: () => "Hundred-Fist Rush — chain hit 2 of up to 3" };
      expect(
        enrichLines(
          [],
          [{ type: "SUB_ATTACK_INITIATED", attacker: "p1/hero", target: "p2/hero", value: 3 }],
          chainCtx
        )[0].text
      ).toBe("Hundred-Fist Rush — chain hit 2 of up to 3: hero makes a bonus attack (3) against hero");
    });

    it("SUB_ATTACK_INITIATED — each followup in one batch gets its own ordinal", () => {
      const chainCtx: EnrichContext = { ...ctx(), chain: (n) => `chain hit ${n + 1}` };
      const lines = enrichLines(
        [],
        [
          { type: "SUB_ATTACK_INITIATED", attacker: "p1/hero", target: "p2/hero", value: 3 },
          { type: "SUB_ATTACK_INITIATED", attacker: "p1/hero", target: "p2/hero", value: 3 },
        ],
        chainCtx
      );
      expect(lines[0].text.startsWith("chain hit 1:")).toBe(true);
      expect(lines[1].text.startsWith("chain hit 2:")).toBe(true);
    });

    it("SUB_ATTACK_INITIATED — a null chain leaves the line byte-identical (Grievous)", () => {
      const grievousCtx: EnrichContext = {
        ...ctx(),
        fighter: (id) => (id.endsWith("/sidekick-1") ? "B1 Battle Droid" : (id.split("/").pop() ?? id)),
        chain: () => null,
      };
      expect(
        enrichLines(
          [],
          [{ type: "SUB_ATTACK_INITIATED", attacker: "p1/sidekick-1", target: "p2/hero", value: 4 }],
          grievousCtx
        )[0].text
      ).toBe("B1 Battle Droid fires Blast 'em! (4) at hero");
    });

    it("FIGHTER_MARKED — names the fighter and the marker, durable by default", () => {
      expect(
        line({
          type: "FIGHTER_MARKED",
          fighter: "p2/hero",
          name: "MERIDIAN",
          count: 1,
          total: 1,
          expiresAtTurn: null,
          expiresAt: null,
        }).text
      ).toBe("hero is marked — Meridian");
    });

    it("FIGHTER_MARKED — UNCHAINED narrates under its printed-friendly label, not the raw key", () => {
      expect(
        line({
          type: "FIGHTER_MARKED",
          fighter: "p2/hero",
          name: "UNCHAINED",
          count: 1,
          total: 1,
          expiresAtTurn: 4,
          expiresAt: "END",
        }).text
      ).toBe("hero is marked — Unchained until end of turn");
    });

    it("FIGHTER_MARKED — shows the resulting stack count and a turn-scoped expiry", () => {
      expect(
        line({
          type: "FIGHTER_MARKED",
          fighter: "p2/hero",
          name: "MERIDIAN",
          count: 1,
          total: 2,
          expiresAtTurn: 4,
          expiresAt: "END",
        }).text
      ).toBe("hero is marked — Meridian (×2) until end of turn");
    });

    it("FIGHTER_MARKED — an unknown marker narrates under its raw engine name", () => {
      // Inigo's REVENGE tokens land before this client has a badge for them; the log
      // must not swallow public state (protocol v29's degrade-gracefully rule).
      expect(
        line({
          type: "FIGHTER_MARKED",
          fighter: "p1/hero",
          name: "REVENGE",
          count: 1,
          total: 3,
          expiresAtTurn: null,
          expiresAt: null,
        }).text
      ).toBe("hero is marked — REVENGE (×3)");
    });

    it("FIGHTER_MARKS_CLEARED — names the marker, or says 'marks' for the no-name form", () => {
      expect(
        line({ type: "FIGHTER_MARKS_CLEARED", fighter: "p2/hero", name: "MERIDIAN", removed: 2 }).text
      ).toBe("hero: Meridian cleared (×2)");
      expect(
        line({ type: "FIGHTER_MARKS_CLEARED", fighter: "p2/hero", name: null, removed: 1 }).text
      ).toBe("hero: marks cleared");
    });

    it("COMBAT_WON_MARKED — 'You are considered to have won' for the viewer", () => {
      expect(line({ type: "COMBAT_WON_MARKED", player: "p1" }).text).toBe(
        "You are considered to have won this combat"
      );
    });

    it("PLAYED_CARD_RETURNED — returns the named card to hand", () => {
      const l = line({ type: "PLAYED_CARD_RETURNED", player: "p1", card: "a/x#1" });
      expect(l.text).toBe("You returned x to hand");
      expect(l.cards).toEqual(["a/x#1"]);
    });
  });
});


describe("CARD_SHUFFLED_INTO_DECK (issue #741)", () => {
  const returned = (player: PlayerId, card: CardInstanceId, from: "HAND" | "DISCARD"): GameEvent => ({
    type: "CARD_SHUFFLED_INTO_DECK",
    player,
    card,
    from,
  });

  it("narrates a discard → deck return for the deck owner", () => {
    expect(enrichLines([], [returned("p1", "appa/momo#3", "DISCARD")], ctx())).toEqual([
      { text: "You → deck: momo (returned from discard)", who: "you", cards: ["appa/momo#3"] },
    ]);
  });

  it("names the card for the opponent too — a discard is public information", () => {
    expect(enrichLines([], [returned("p1", "appa/momo#3", "DISCARD")], ctx("p2"))).toEqual([
      { text: "Opponent → deck: momo (returned from discard)", who: "opp", cards: ["appa/momo#3"] },
    ]);
  });

  it("names the seat by id in a >2p game", () => {
    const seat3p = (p: string) => (p === "p1" ? "You" : p.toUpperCase());
    const out = enrichLines([], [returned("p3", "appa/momo#3", "DISCARD")], ctx("p1", seat3p));
    expect(out[0].text).toBe("P3 → deck: momo (returned from discard)");
  });

  it("stays silent on a return from hand — hand contents are private", () => {
    expect(enrichLines([], [returned("p1", "appa/momo#3", "HAND")], ctx())).toEqual([]);
    expect(enrichLines([], [returned("p1", "appa/momo#3", "HAND")], ctx("p2"))).toEqual([]);
  });

  it("balances Animal Antics: the mill discard and the returns both read", () => {
    // "Reveal 3 from the top of your opponent's deck, discard 1, put the rest
    // back": without the return lines this batch read as three discards.
    const base = view({});
    const before = view({ opponent: { ...base.opponent!, discard: [], deckCount: 12 } });
    const after = view({ opponent: { ...base.opponent!, discard: ["appa/aang#1"], deckCount: 11 } });
    const events: GameEvent[] = [
      { type: "CARD_DISCARDED", player: "p2", card: "appa/aang#1", reason: "MILL" },
      returned("p2", "appa/momo#2", "DISCARD"),
      returned("p2", "appa/katara#3", "DISCARD"),
    ];
    const out = enrichLines(diffViews(before, after, label, events), events, ctx());
    expect(out.map((l) => l.text)).toEqual([
      "Opponent → discard: aang (milled)",
      "Opponent → deck: momo (returned from discard)",
      "Opponent → deck: katara (returned from discard)",
    ]);
  });

  it("stays quiet inside a mulligan batch, whatever the origin", () => {
    const events: GameEvent[] = [
      { type: "MULLIGAN_TAKEN", player: "p1" },
      returned("p1", "appa/momo#3", "DISCARD"),
    ];
    expect(enrichLines([], events, ctx())).toEqual([
      { text: "You mulliganed your opening hand", who: "you" },
    ]);
  });
});

describe("opening-hand mulligan (issue #622 ↔ protocol v30)", () => {
  const mulliganed = (player: PlayerId): GameEvent => ({ type: "MULLIGAN_TAKEN", player });
  const kept = (player: PlayerId): GameEvent => ({ type: "HAND_KEPT", player });

  it("narrates both seats' choices when the window closes", () => {
    const out = enrichLines([], [mulliganed("p1"), kept("p2")], ctx());
    expect(out).toEqual([
      { text: "You mulliganed your opening hand", who: "you" },
      { text: "Opponent kept their opening hand", who: "opp" },
    ]);
  });

  it("keeps the redraw itself out of the feed — five in, five out, deck unchanged", () => {
    // A mulligan swaps the hand without changing the deck count, so the draw
    // heuristic must not narrate it; the explicit events are the only lines.
    const before = view({ phase: "SETUP", self: { ...view({}).self, hand: ["a/x#1", "a/y#2"], deckCount: 10 } });
    const after = view({ phase: "SETUP", self: { ...view({}).self, hand: ["a/z#3", "a/w#4"], deckCount: 10 } });
    const diff = diffViews(before, after, label, []);
    expect(diff.filter((l) => /drew/.test(l.text))).toEqual([]);
    expect(enrichLines(diff, [mulliganed("p1"), kept("p2")], ctx()).filter((l) => /drew/.test(l.text))).toEqual([]);
  });

  it("stays two lines through the whole close batch the engine actually sends", () => {
    // Protocol v30 note: a MULLIGAN_TAKEN is followed by that seat's
    // CARD_SHUFFLED_INTO_DECK batch, DECK_SHUFFLED and CARD_DRAWN batch. Those
    // returns are from HAND (and inside a mulligan batch, which is suppressed
    // outright — issue #741), and the hand swap leaves the deck count where it
    // was, so the feed must read as the two decisions and nothing else.
    const hand = ["a/x#1", "a/y#2", "a/z#3", "a/w#4", "a/v#5"];
    const fresh = ["a/k#6", "a/l#7", "a/m#8", "a/n#9", "a/o#10"];
    const before = view({ phase: "SETUP", self: { ...view({}).self, hand, deckCount: 30 } });
    const after = view({ phase: "SETUP", self: { ...view({}).self, hand: fresh, deckCount: 30 } });
    const events: GameEvent[] = [
      mulliganed("p1"),
      ...hand.map((card): GameEvent => ({ type: "CARD_SHUFFLED_INTO_DECK", player: "p1", card, from: "HAND" })),
      { type: "DECK_SHUFFLED", player: "p1" },
      ...fresh.map((card): GameEvent => ({ type: "CARD_DRAWN", player: "p1", card })),
      kept("p2"),
    ];
    expect(enrichLines(diffViews(before, after, label, events), events, ctx())).toEqual([
      { text: "You mulliganed your opening hand", who: "you" },
      { text: "Opponent kept their opening hand", who: "opp" },
    ]);
  });

  it("reads the same window from the other seat", () => {
    const out = enrichLines([], [mulliganed("p1"), kept("p2")], ctx("p2"));
    expect(out).toEqual([
      { text: "Opponent mulliganed their opening hand", who: "opp" },
      { text: "You kept your opening hand", who: "you" },
    ]);
  });

  it("adds nothing on a server that never opens the window", () => {
    const lines: ProLogLine[] = [{ text: "Turn 1 — your turn", who: "game" }];
    expect(enrichLines(lines, [{ type: "TURN_STARTED", player: "p1", turnNumber: 1 }], ctx())).toEqual(lines);
  });
});

describe("setup-time sidekick choice (issue #1717 ↔ protocol v42)", () => {
  const chose = (player: PlayerId, option: string, name: string): GameEvent => ({
    type: "SIDEKICK_CHOSEN",
    player,
    option,
    name,
  });
  const murphy = fighter({ id: "p2/sidekick-1", owner: "p2", kind: "SIDEKICK", name: "Karrin Murphy", space: null, hp: 5, maxHp: 5, reach: "RANGED" });

  it("names the pick for the seat that made it", () => {
    expect(enrichLines([], [chose("p1", "mouse", "Mouse")], ctx())).toEqual([
      { text: "You chose Mouse as your sidekick", who: "you" },
    ]);
  });

  it("names the pick for every other seat too — the event is the only place it shows", () => {
    expect(enrichLines([], [chose("p2", "murphy", "Karrin Murphy")], ctx())).toEqual([
      { text: "Opponent chose Karrin Murphy as their sidekick", who: "opp" },
    ]);
    expect(enrichLines([], [chose("p2", "murphy", "Karrin Murphy")], ctx("p3", (p) => (p === "p3" ? "You" : p.toUpperCase())))).toEqual([
      { text: "P2 chose Karrin Murphy as their sidekick", who: "opp" },
    ]);
  });

  it("is the only line of the close batch the engine sends — the new figure and the dealt hand stay quiet", () => {
    // Engine #1087: the pick creates the (unplaced) sidekick, shuffles the option's
    // cards into the deck and deals the opening hand with NO CARD_DRAWN events, then
    // emits SIDEKICK_CHOSEN and DECK_SHUFFLED. The deck count does not drop (shared
    // cards in, five out), so neither draw heuristic narrates the deal.
    const before = view({ phase: "SETUP", opponent: { ...view({}).opponent!, handCount: 0, deckCount: 25 } });
    const after = view({
      phase: "SETUP",
      fighters: [...view({}).fighters, murphy],
      opponent: { ...view({}).opponent!, handCount: 5, deckCount: 25 },
    });
    const events: GameEvent[] = [
      { type: "PROMPT_RESOLVED", player: "p2", promptId: "p0", optionId: "(hidden)" },
      chose("p2", "murphy", "Karrin Murphy"),
      { type: "DECK_SHUFFLED", player: "p2" },
    ];
    expect(enrichLines(diffViews(before, after, label, events), events, ctx())).toEqual([
      { text: "Opponent chose Karrin Murphy as their sidekick", who: "opp" },
    ]);
  });

  it("stays one line when the option adds fewer cards than the opening hand (deck count drops)", () => {
    // Shared 25 + an option of 2 = 27 in the deck, five dealt → 25 left (-2), and the
    // hand grows by five: without the pick gate the self-draw diff said "You drew 5 cards".
    const hand = ["a/x#1", "a/y#2", "a/z#3", "a/w#4", "a/v#5"];
    const mouse = fighter({ id: "p1/sidekick-1", owner: "p1", kind: "SIDEKICK", name: "Mouse", space: null, hp: 7, maxHp: 7 });
    const before = view({ phase: "SETUP", self: { ...view({}).self, hand: [], deckCount: 25 } });
    const after = view({ phase: "SETUP", fighters: [...view({}).fighters, mouse], self: { ...view({}).self, hand, deckCount: 22 } });
    const events: GameEvent[] = [chose("p1", "mouse", "Mouse"), { type: "DECK_SHUFFLED", player: "p1" }];
    expect(enrichLines(diffViews(before, after, label, events), events, ctx()).map((l) => l.text)).toEqual([
      "You chose Mouse as your sidekick",
    ]);
  });

  it("still narrates your own draw when the pick in the batch is somebody else's", () => {
    const before = view({ self: { ...view({}).self, hand: [], deckCount: 10 } });
    const after = view({ self: { ...view({}).self, hand: ["a/x#1"], deckCount: 9 } });
    const events: GameEvent[] = [chose("p2", "murphy", "Karrin Murphy")];
    expect(diffViews(before, after, label, events).map((l) => l.text)).toContain("You drew 1 card");
  });

  it("reads the chooser's own close batch as one line too", () => {
    const hand = ["a/x#1", "a/y#2", "a/z#3", "a/w#4", "a/v#5"];
    const mouse = fighter({ id: "p1/sidekick-1", owner: "p1", kind: "SIDEKICK", name: "Mouse", space: null, hp: 7, maxHp: 7 });
    const before = view({ phase: "SETUP", self: { ...view({}).self, hand: [], deckCount: 25 } });
    const after = view({ phase: "SETUP", fighters: [...view({}).fighters, mouse], self: { ...view({}).self, hand, deckCount: 25 } });
    const events: GameEvent[] = [chose("p1", "mouse", "Mouse"), { type: "DECK_SHUFFLED", player: "p1" }];
    expect(enrichLines(diffViews(before, after, label, events), events, ctx()).map((l) => l.text)).toEqual([
      "You chose Mouse as your sidekick",
    ]);
  });
});

describe("draw counting (issue #743)", () => {
  const opp = (over: Partial<NonNullable<PlayerView["opponent"]>>) => ({
    ...view({}).opponent!,
    ...over,
  });

  it("counts another seat's draws off CARD_DRAWN, not the deck-count delta", () => {
    // Live on prod 2026-09-03 (room 2X5B): Appa's Animal Antics discarded the
    // top card of King Kong's deck, then Kong's Regroup drew one after combat.
    // One batch, deck 16 → 14, hand +1 — the delta heuristic read that as two
    // draws and the feed claimed three cards left a two-card-lighter deck.
    const prev = view({ opponent: opp({ handCount: 5, deckCount: 16 }) });
    const next = view({
      opponent: opp({ handCount: 6, deckCount: 14, discard: ["kong/eighth-wonder#8"] }),
    });
    const events: GameEvent[] = [
      { type: "CARD_DISCARDED", player: "p2", card: "kong/eighth-wonder#8", reason: "EFFECT" },
      { type: "CARD_DRAWN", player: "p2", card: "(hidden)" },
    ];

    const out = enrichLines(diffViews(prev, next, label, events), events, ctx());
    expect(out.map((l) => l.text)).toEqual([
      "Opponent drew 1 card",
      "Opponent → discard: eighth-wonder (card effect)",
    ]);
  });

  it("counts a multi-card draw exactly, mill or not", () => {
    const prev = view({ opponent: opp({ handCount: 2, deckCount: 10 }) });
    const next = view({ opponent: opp({ handCount: 4, deckCount: 8 }) });
    const events: GameEvent[] = [
      { type: "CARD_DRAWN", player: "p2", card: "(hidden)" },
      { type: "CARD_DRAWN", player: "p2", card: "(hidden)" },
    ];
    expect(diffViews(prev, next, label, events).map((l) => l.text)).toEqual([
      "Opponent drew 2 cards",
    ]);
  });

  it("says nothing when the deck shrank with no draw at all (a bare mill)", () => {
    // Deck -1 and hand +1 in one batch, but the card that left the deck went to
    // the discard and the extra hand card came from somewhere else entirely.
    const prev = view({ opponent: opp({ handCount: 3, deckCount: 10 }) });
    const next = view({
      opponent: opp({ handCount: 4, deckCount: 9, discard: ["kong/eighth-wonder#8"] }),
    });
    const events: GameEvent[] = [
      { type: "CARD_DISCARDED", player: "p2", card: "kong/eighth-wonder#8", reason: "MILL" },
    ];
    expect(diffViews(prev, next, label, events).map((l) => l.text)).toEqual([
      "Opponent → discard: eighth-wonder",
    ]);
  });

  it("still falls back to the deck delta on an eventless snapshot", () => {
    // Join / reconnect / resume broadcasts carry no events — the heuristic is
    // all there is, and its output there is unchanged.
    const prev = view({ opponent: opp({ handCount: 5, deckCount: 10 }) });
    const next = view({ opponent: opp({ handCount: 6, deckCount: 9 }) });
    expect(diffViews(prev, next, label, []).map((l) => l.text)).toEqual([
      "Opponent drew 1 card",
    ]);
  });

  it("leaves the viewer's own draw line on hand identity", () => {
    // "You drew N" counts cards that appeared in the viewer's own hand, which is
    // already exact — a mill off the top of YOUR deck never enters the hand.
    const base = view({});
    const prev = view({ self: { ...base.self, hand: ["a/x#1"], deckCount: 16 } });
    const next = view({
      self: { ...base.self, hand: ["a/x#1", "a/y#2"], deckCount: 14, discard: ["a/z#3"] },
    });
    const events: GameEvent[] = [
      { type: "CARD_DISCARDED", player: "p1", card: "a/z#3", reason: "MILL" },
      { type: "CARD_DRAWN", player: "p1", card: "a/y#2" },
    ];
    expect(diffViews(prev, next, label, events).map((l) => l.text)).toEqual([
      "You drew 1 card",
      "You → discard: z",
    ]);
  });
});

describe("multiplayer diffViews", () => {
  const players3 = (p3: Partial<PlayerView["players"][number]> = {}) => [
    { id: "p1" as const, heroId: "fixture-p1", you: true, hand: [], handCount: 0, deckCount: 10, discard: [], committedCard: null, hasCommitted: false, counters: {}, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false },
    { id: "p2" as const, heroId: "fixture-p2", you: false, handCount: 5, deckCount: 10, discard: [], hasCommitted: false, counters: {}, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false },
    { id: "p3" as const, heroId: "fixture-p3", you: false, handCount: 5, deckCount: 10, discard: [], hasCommitted: false, counters: {}, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false, ...p3 },
  ];

  it("labels third-player turn, draw, discard, and win lines without a duel opponent", () => {
    const prev = view({ opponent: null, players: players3() });
    const next = view({
      opponent: null,
      turnNumber: 2,
      activePlayer: "p3",
      winner: "p3",
      players: players3({ handCount: 6, deckCount: 9, discard: ["a/fireball#1"] }),
    });

    expect(diffViews(prev, next, label).map((l) => l.text)).toEqual(expect.arrayContaining([
      "Turn 2 — P3's turn",
      "P3 drew 1 card",
      "P3 → discard: fireball",
      "Defeat — P3 wins",
    ]));
  });

  // Elimination sweep (engine #102): when a seat's hero dies its survivors are
  // cleared to hp:0 with a FIGHTER_DEFEATED but NO DAMAGE_APPLIED. The differ
  // must not spam "took N damage" for those swept fighters (issue #212).
  describe("elimination sweep", () => {
    const prev = view({
      opponent: null,
      players: players3(),
      fighters: [
        fighter({}),
        fighter({ id: "p2/hero", owner: "p2", name: "Thrall", space: "s2", hp: 3 }),
        fighter({ id: "p2/sidekick", owner: "p2", kind: "SIDEKICK", name: "Grunt", space: "s3", hp: 2 }),
      ],
    });
    const next = view({
      opponent: null,
      players: players3(),
      fighters: [
        fighter({}),
        fighter({ id: "p2/hero", owner: "p2", name: "Thrall", space: null, hp: 0, defeated: true }),
        fighter({ id: "p2/sidekick", owner: "p2", kind: "SIDEKICK", name: "Grunt", space: null, hp: 0, defeated: true }),
      ],
    });

    it("logs a removal (not damage) for a swept sidekick, keeps the kill-shot for the hero", () => {
      const texts = diffViews(prev, next, label, [
        { type: "DAMAGE_APPLIED", fighter: "p2/hero", amount: 3, source: "ATTACK" },
        { type: "FIGHTER_DEFEATED", fighter: "p2/hero" },
        { type: "FIGHTER_DEFEATED", fighter: "p2/sidekick" },
      ]).map((l) => l.text);
      // Hero was genuinely killed — damage + defeat both survive.
      expect(texts).toContain("Thrall took 3 damage (0/10)");
      expect(texts).toContain("Thrall was defeated!");
      // Swept sidekick — no damage line, a removal line instead of a defeat.
      expect(texts).not.toContain("Grunt took 2 damage (0/10)");
      expect(texts).toContain("Grunt was removed (hero defeated)");
      expect(texts).not.toContain("Grunt was defeated!");
    });

    it("keeps the damage + defeat line for a genuine kill (DAMAGE_APPLIED present)", () => {
      const texts = diffViews(prev, next, label, [
        { type: "DAMAGE_APPLIED", fighter: "p2/sidekick", amount: 2, source: "ATTACK" },
        { type: "FIGHTER_DEFEATED", fighter: "p2/sidekick" },
      ]).map((l) => l.text);
      expect(texts).toContain("Grunt took 2 damage (0/10)");
      expect(texts).toContain("Grunt was defeated!");
    });

    it("falls back to pre-fix behaviour with no events (older server)", () => {
      const texts = diffViews(prev, next, label).map((l) => l.text);
      expect(texts).toContain("Grunt took 2 damage (0/10)");
      expect(texts).toContain("Grunt was defeated!");
    });
  });

  it("names the acting seat (not 'Opponent') for a p3 maneuver boost in >2p", () => {
    // A boosted move by p3 surfaces as its discard line + the enrich '(spent to
    // boost)' suffix (MOVE_BOOSTED itself is diff-covered, not a standalone line). Post
    // engine-#119 the boosting seat can be p3; the seat label must read "P3".
    const prev = view({ opponent: null, players: players3() });
    const next = view({
      opponent: null,
      activePlayer: "p3",
      players: players3({ discard: ["a/fireball#1"] }),
    });
    const diff = diffViews(prev, next, label);
    const seat3p = (p: string) => (p === "p1" ? "You" : p.toUpperCase());
    const enriched = enrichLines(
      diff,
      [{ type: "CARD_DISCARDED", player: "p3", card: "a/fireball#1", reason: "BOOST" }],
      ctx("p1", seat3p)
    );
    expect(enriched.map((l) => l.text)).toContain("P3 → discard: fireball (spent to boost)");
    expect(enriched.every((l) => !l.text.includes("Opponent"))).toBe(true);
  });
});

// --- Parity: flag OFF path (and flag ON with empty events) must equal diffViews.
// enrichLines with an empty events array returns the diff lines unchanged; this
// is the byte-identical guarantee the page relies on for the flag-off / pre-v10
// server code path.
describe("parity with diffViews", () => {
  const scenarios: { name: string; prev: PlayerView | null; next: PlayerView }[] = [
    { name: "first snapshot (game on)", prev: null, next: view({}) },
    {
      name: "turn change",
      prev: view({ turnNumber: 1, activePlayer: "p1" }),
      next: view({ turnNumber: 2, activePlayer: "p2" }),
    },
    {
      name: "damage + move",
      prev: view({}),
      next: view({
        fighters: [fighter({ hp: 6, space: "s3" }), fighter({ id: "p2/hero", owner: "p2", name: "Thrall", space: "s2" })],
      }),
    },
    {
      name: "self discard (unattributed by diff)",
      prev: view({ self: { id: "p1", heroId: "king-taranis", hand: [], deckCount: 10, discard: [], committedCard: null, counters: {}, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false } }),
      next: view({ self: { id: "p1", heroId: "king-taranis", hand: [], deckCount: 10, discard: ["a/fireball#1"], committedCard: null, counters: {}, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false } }),
    },
    {
      name: "combat reveal",
      prev: view({ combat: combat({ attackerCard: null }) }),
      next: view({ combat: combat({ attackerCard: { instance: "a/fireball#1" } as never }) }),
    },
  ];

  it.each(scenarios)("flag-off path == diffViews for: %s", ({ name, prev, next }) => {
    void name;
    const diff = diffViews(prev, next, label);
    // Flag ON but events empty (older server / no action events) — same result.
    expect(enrichLines(diff, [], ctx(next.you))).toEqual(diff);
  });
});

// --- Grouping metadata (issue #298) -----------------------------------------
// The page stamps every appended STATE batch with a batchId, the batch's action
// (from ACTION_SPENT) and the turn's actor, so the log panel can section lines
// by turn and group one player action's lines into a single block.
describe("batchPhase — the action label a STATE batch carried", () => {
  it.each([
    ["MANEUVER", "Maneuver"],
    ["SCHEME", "Scheme"],
    ["ATTACK", "Attack"],
    ["SCHEME_ITEM", "Scheme Item"],
  ] as const)("maps ACTION_SPENT %s → %s", (action, label) => {
    expect(batchPhase([{ type: "ACTION_SPENT", player: "p1", action }])).toBe(label);
  });

  it("is undefined for a batch with no ACTION_SPENT (setup, forced end-of-turn)", () => {
    expect(batchPhase([{ type: "TURN_STARTED", player: "p1", turnNumber: 2 }])).toBeUndefined();
    expect(batchPhase([])).toBeUndefined();
  });

  it("finds the ACTION_SPENT among other events", () => {
    expect(
      batchPhase([
        { type: "FIGHTER_MOVED", fighter: "p1/hero", path: ["s1", "s2"] },
        { type: "ACTION_SPENT", player: "p1", action: "ATTACK" },
        { type: "COMBAT_DAMAGE", amount: 3 },
      ])
    ).toBe("Attack");
  });
});

// issue #509: an empty-deck, no-move maneuver produces no diff lines at all —
// no deck-count change (nothing to draw), no space change. Without a fallback
// the whole action vanishes and the player sees an action spent with no trace.
describe("actionFallbackLine — a spent action never renders as nothing", () => {
  const seat = (p: PlayerId) => (p === "p1" ? "You" : "Opponent");

  it.each([
    ["MANEUVER", "Opponent maneuvered"],
    ["SCHEME", "Opponent schemed"],
    ["ATTACK", "Opponent attacked"],
    ["SCHEME_ITEM", "Opponent used a scheme item"],
  ] as const)("renders %s as a minimal line", (action, text) => {
    expect(
      actionFallbackLine([{ type: "ACTION_SPENT", player: "p2", action }], "p1", seat)
    ).toEqual({ text, who: "opp" });
  });

  it("attributes the viewer's own action to 'you'", () => {
    expect(
      actionFallbackLine([{ type: "ACTION_SPENT", player: "p1", action: "MANEUVER" }], "p1", seat)
    ).toEqual({ text: "You maneuvered", who: "you" });
  });

  it("names the acting seat in a >2p game", () => {
    const seat3p = (p: PlayerId) => (p === "p1" ? "You" : p.toUpperCase());
    expect(
      actionFallbackLine([{ type: "ACTION_SPENT", player: "p3", action: "SCHEME" }], "p1", seat3p)
    ).toEqual({ text: "P3 schemed", who: "opp" });
  });

  it("is undefined for a batch that spent no action (setup, forced end-of-turn)", () => {
    expect(actionFallbackLine([], "p1", seat)).toBeUndefined();
    expect(
      actionFallbackLine([{ type: "TURN_STARTED", player: "p1", turnNumber: 2 }], "p1", seat)
    ).toBeUndefined();
  });

  it("finds the ACTION_SPENT among the batch's other events", () => {
    // The motivating batch: a maneuver whose draw hit an empty deck. CARD_DRAWN
    // never fires, nothing moves — only the action itself is left to report.
    expect(
      actionFallbackLine(
        [
          { type: "ACTION_SPENT", player: "p2", action: "MANEUVER" },
          { type: "DECK_SHUFFLED", player: "p2" },
        ],
        "p1",
        seat
      )
    ).toEqual({ text: "Opponent maneuvered", who: "opp" });
  });

  it("pairs with batchPhase so the group renders under its action label", () => {
    // The page uses both: batchPhase for the group heading, this for the body.
    // An empty-deck maneuver must read as *Maneuver* → "Opponent maneuvered".
    const events: GameEvent[] = [{ type: "ACTION_SPENT", player: "p2", action: "MANEUVER" }];
    expect(batchPhase(events)).toBe("Maneuver");
    expect(actionFallbackLine(events, "p1", seat)?.text).toBe("Opponent maneuvered");
  });
});

describe("groupLog — section newest-first entries by turn and batch", () => {
  const entry = (over: Partial<ProLogEntry> & { text: string }): ProLogEntry => ({
    key: over.text,
    who: "game",
    ...over,
  });

  it("splits a turn into one group per batchId, preserving order", () => {
    // Newest-first: turn 2 attack batch (batch 3), then turn 2 maneuver (batch 2).
    const entries: ProLogEntry[] = [
      entry({ text: "3 damage", turn: 2, turnActor: "Opponent", batchId: 3, phase: "Attack" }),
      entry({ text: "Reveal", turn: 2, turnActor: "Opponent", batchId: 3, phase: "Attack" }),
      entry({ text: "moved", turn: 2, turnActor: "Opponent", batchId: 2, phase: "Maneuver" }),
    ];
    const sections = groupLog(entries);
    expect(sections).toHaveLength(1);
    expect(sections[0].turn).toBe(2);
    expect(sections[0].actor).toBe("Opponent");
    expect(sections[0].groups.map((g) => g.phase)).toEqual(["Attack", "Maneuver"]);
    expect(sections[0].groups[0].entries.map((e) => e.text)).toEqual(["3 damage", "Reveal"]);
  });

  it("opens a new section at each turn boundary", () => {
    const entries: ProLogEntry[] = [
      entry({ text: "b", turn: 3, turnActor: "You", batchId: 5, phase: "Scheme" }),
      entry({ text: "a", turn: 2, turnActor: "Opponent", batchId: 4, phase: "Maneuver" }),
    ];
    const sections = groupLog(entries);
    expect(sections.map((s) => s.turn)).toEqual([3, 2]);
    expect(sections.map((s) => s.actor)).toEqual(["You", "Opponent"]);
  });

  it("keeps no-action batches as a neutral group (undefined phase)", () => {
    const entries: ProLogEntry[] = [
      entry({ text: "Game on", turn: 1, turnActor: "You", batchId: 0 }),
    ];
    const sections = groupLog(entries);
    expect(sections[0].groups[0].phase).toBeUndefined();
    expect(sections[0].groups[0].entries[0].text).toBe("Game on");
  });

  it("returns no sections for an empty feed", () => {
    expect(groupLog([])).toEqual([]);
  });

  // --- issue #522: a turn that appears twice must stay two distinct sections --
  it("gives a repeated turn two sections with distinct ids", () => {
    // A rewind broadcast tagged turn 10 landed between turn-21 batches, so the
    // feed carries turn 21 / turn 10 / turn 21 top-down.
    const entries: ProLogEntry[] = [
      entry({ text: "newest 21", turn: 21, turnActor: "Opponent", batchId: 9 }),
      entry({ text: "ghost 10", turn: 10, turnActor: "You", batchId: 8 }),
      entry({ text: "older 21", turn: 21, turnActor: "Opponent", batchId: 7 }),
    ];
    const sections = groupLog(entries);
    expect(sections.map((s) => s.turn)).toEqual([21, 10, 21]);
    expect(new Set(sections.map((s) => s.id)).size).toBe(3);
  });

  it("anchors a section's id on its OLDEST entry, so prepending a batch keeps it", () => {
    const older = entry({ text: "older", turn: 4, turnActor: "You", batchId: 1 });
    const before = groupLog([older]);
    const after = groupLog([entry({ text: "newer", turn: 4, turnActor: "You", batchId: 2 }), older]);
    expect(after[0].id).toBe(before[0].id);
    expect(after[0].groups).toHaveLength(2);
  });
});

describe("batchTurnTag — turn tag for one STATE batch (issue #522)", () => {
  it("uses the post-batch view's turn and active seat while turns advance", () => {
    const prev = view({ turnNumber: 3, activePlayer: "p1" });
    const next = view({ turnNumber: 4, activePlayer: "p2" });
    expect(batchTurnTag(prev, next)).toEqual({ turn: 4, turnActor: "Opponent" });
  });

  it("files a REGRESSED broadcast under the turn it interrupted", () => {
    const prev = view({ turnNumber: 21, activePlayer: "p2" });
    const next = view({ turnNumber: 10, activePlayer: "p1" });
    expect(batchTurnTag(prev, next)).toEqual({ turn: 21, turnActor: "Opponent" });
  });

  it("keeps the same turn (and its seat) for mid-turn batches", () => {
    const prev = view({ turnNumber: 7, activePlayer: "p1" });
    const next = view({ turnNumber: 7, activePlayer: "p1" });
    expect(batchTurnTag(prev, next)).toEqual({ turn: 7, turnActor: "You" });
  });

  it("falls back to the incoming view on the very first batch", () => {
    const next = view({ turnNumber: 1, activePlayer: "p1" });
    expect(batchTurnTag(null, next)).toEqual({ turn: 1, turnActor: "You" });
  });
});

describe("diffViews — v26 board objects and v27 benign removal (Gerry the Isopod)", () => {
  const larry = fighter({ id: "p1/sidekick-1", kind: "SIDEKICK", name: "Larry", space: "s3", hp: 3, maxHp: 3 });
  const withFighters = (fighters: ViewFighter[], tokens: PlayerView["tokens"] = []) =>
    view({ fighters, tokens });

  it("narrates a corpse as what the body left, NOT as a placed totem", () => {
    const dead = { ...larry, space: null, defeated: true };
    const lines = diffViews(
      withFighters([larry]),
      withFighters([dead], [
        { id: "corpse-0", kind: "corpse", owner: "p1", space: "s3", ownerTurnsRemaining: 3, origin: "corpse-of:p1/sidekick-1" },
      ]),
      label
    );
    expect(lines).toContainEqual({ text: "Larry's corpse remains on the battlefield", who: "you" });
    expect(lines.some((l) => l.text.includes("totem"))).toBe(false);
  });

  it("still calls a totem a totem", () => {
    const lines = diffViews(
      withFighters([larry]),
      withFighters([larry], [{ id: "t1", kind: "totem", owner: "p1", space: "s1" }]),
      label
    );
    expect(lines).toContainEqual({ text: "You placed a totem", who: "you" });
  });

  it("distinguishes a corpse that ROTTED OUT from one that was eaten", () => {
    const corpse = { id: "corpse-0", kind: "corpse" as const, owner: "p1" as PlayerId, space: "s3" };
    const expired = diffViews(
      withFighters([larry], [corpse]),
      withFighters([larry]),
      label,
      [{ type: "TOKEN_DESTROYED", token: "corpse-0", kind: "corpse", owner: "p1", space: "s3", reason: "EXPIRED" }]
    );
    expect(expired).toContainEqual({ text: "Your corpse rotted away", who: "you" });

    const eaten = diffViews(
      withFighters([larry], [corpse]),
      withFighters([larry]),
      label,
      [{ type: "TOKEN_DESTROYED", token: "corpse-0", kind: "corpse", owner: "p1", space: "s3", reason: "EFFECT" }]
    );
    expect(eaten).toContainEqual({ text: "Your corpse was destroyed", who: "you" });
  });

  it("narrates a LIVING fighter eaten off the board (removeFromBoard) instead of letting it vanish", () => {
    // Cannibalize's living-Larry branch: off the board, still alive — neither a move
    // (no destination) nor a defeat, so before v27 this produced no line at all.
    const lines = diffViews(
      withFighters([larry]),
      withFighters([{ ...larry, space: null }]),
      label
    );
    expect(lines).toContainEqual({ text: "Larry was removed from the battlefield", who: "you" });
    // …and it must NOT read as a death.
    expect(lines.some((l) => l.text.includes("defeated"))).toBe(false);
  });

  it("narrates a living fighter ARRIVING on the board (Jason's return)", () => {
    const jason = fighter({ id: "p1/hero", name: "Jason Voorhees", space: null });
    const lines = diffViews(withFighters([jason]), withFighters([{ ...jason, space: "s3" }]), label);
    expect(lines).toContainEqual({ text: "Jason Voorhees appears at S3", who: "you" });
  });

  it("badges a summoned squad member via the fighterName hook (Clone Trooper)", () => {
    const trooper = fighter({ id: "p1/sidekick-3", kind: "SIDEKICK", name: "Clone Trooper", space: null });
    const lines = diffViews(
      withFighters([trooper]),
      withFighters([{ ...trooper, space: "s2" }]),
      label,
      [],
      (f) => `${f.name} 3`
    );
    expect(lines).toContainEqual({ text: "Clone Trooper 3 appears at S2", who: "you" });
  });

  it("an arrival is not a move, a removal or a defeat — and a defeated fighter never 'appears'", () => {
    const lines = diffViews(
      withFighters([larry]),
      withFighters([{ ...larry, space: "s4" }]),
      label
    );
    expect(lines.some((l) => l.text.includes("appears"))).toBe(false);
    const dead = diffViews(
      withFighters([{ ...larry, space: null, defeated: true }]),
      withFighters([{ ...larry, space: "s4", defeated: true }]),
      label
    );
    expect(dead.some((l) => l.text.includes("appears"))).toBe(false);
  });

  it("does not double-report a DEFEAT as a benign removal", () => {
    const lines = diffViews(
      withFighters([larry]),
      withFighters([{ ...larry, space: null, defeated: true }]),
      label
    );
    expect(lines).toContainEqual({ text: "Larry was defeated!", who: "game" });
    expect(lines.some((l) => l.text.includes("removed from the battlefield"))).toBe(false);
  });
});

describe("diffViews — v17 battlefield item lines (always-on, off the event stream)", () => {
  // Item labels live on the static map.items, not the card catalog, so these
  // lines read off the event stream (the always-passed channel), with the label
  // resolved from view.map — part of the pure diff, not the event enrichment.
  const withItems = (over: Partial<PlayerView> = {}) =>
    view({
      map: {
        schemaVersion: "1",
        id: "m",
        meta: { title: "m", minPlayers: 2, maxPlayers: 2, specialRules: false },
        zones: [],
        items: [
          { id: "sword", kind: "combat", label: "Sword", value: 2 },
          { id: "bomb", kind: "scheme", label: "Bomb", ops: [] as never },
        ],
        spaces: [],
      },
      ...over,
    });

  it("logs a scheme-item use with the item label", () => {
    const prev = withItems();
    const next = withItems();
    const events: GameEvent[] = [{ type: "ITEM_USED", player: "p1", space: "s1", item: "bomb" }];
    const lines = diffViews(prev, next, label, events);
    expect(lines).toContainEqual({ text: "You used Bomb", who: "you" });
  });

  it("logs a combat-item attach with label, value, and role", () => {
    const prev = withItems();
    const next = withItems();
    const events: GameEvent[] = [
      { type: "COMBAT_ITEM_ATTACHED", player: "p2", role: "ATTACK", space: "s2", item: "sword", value: 2 },
    ];
    const lines = diffViews(prev, next, label, events);
    expect(lines).toContainEqual({ text: "Opponent attached Sword (+2 attack)", who: "opp" });
  });

  it("emits no item line when the batch carries no item events (resume/join)", () => {
    const lines = diffViews(withItems(), withItems(), label, []);
    expect(lines.some((l) => /used|attached/.test(l.text))).toBe(false);
  });
});

// --- Line order within a batch (issue #402) ---------------------------------
// One reading direction per level: turns/groups are newest-first (the page
// prepends whole batches), but lines WITHIN a batch must read chronologically
// top-down — the combat lifecycle (attack → reveal → outcome) precedes the
// fighter damage/defeat it caused, and enrich additions trail the batch.
describe("diffViews — chronological line order within a batch (issue #402)", () => {
  it("emits attack → reveal → outcome → damage → defeat in story order", () => {
    const prev = view({ combat: null });
    const next = view({
      combat: combat({
        attackerCard: { instance: "a/fireball#1" } as never,
        outcome: "ATTACKER_WON",
        attackDamageDealt: 10,
      }),
      fighters: [
        fighter({}),
        fighter({ id: "p2/hero", owner: "p2", name: "Thrall", space: "s2", hp: 0, defeated: true }),
      ],
    });
    const texts = diffViews(prev, next, label).map((l) => l.text);
    expect(texts).toEqual([
      "King Taranis attacks Thrall",
      "Reveal: fireball vs no defense",
      "attacker won — 10 damage",
      "Thrall took 10 damage (0/10)",
      "Thrall was defeated!",
    ]);
  });

  // The ternary third outcome (issue #545 ↔ engine #303 "The Doppelgänger"). This
  // line used to print the raw enum lowercased — "unknown — 0 damage" — because no
  // shipped deck could emit COMBAT_RESOLVED {outcome:'UNKNOWN'} until the tie deck.
  it("logs an UNKNOWN outcome as a no-winner stalemate, not the raw enum", () => {
    const prev = view({ combat: combat({ outcome: null }) });
    const next = view({ combat: combat({ outcome: "UNKNOWN", attackDamageDealt: 0 }) });
    const lines = diffViews(prev, next, label, [
      { type: "COMBAT_RESOLVED", outcome: "UNKNOWN" },
      { type: "COMBAT_ENDED" },
    ]);
    expect(lines.map((l) => l.text)).toEqual(["no winner — the values matched"]);
    // Neither a leaked enum nor a defender-win reading (the #545 audit's worry).
    expect(lines[0].text).not.toContain("unknown");
    expect(lines[0].text).not.toMatch(/defender|attacker/);
    expect(lines[0].who).toBe("game");
  });

  it("keeps enrichLines' new lines after the diff lines (damage before discard reason)", () => {
    // prev already has a combat (no outcome yet) so the attack-start line does
    // not fire — this batch is just the outcome resolving.
    const prev = view({ combat: combat({ outcome: null }) });
    const next = view({
      combat: combat({ outcome: "ATTACKER_WON", attackDamageDealt: 3 }),
      fighters: [fighter({}), fighter({ id: "p2/hero", owner: "p2", name: "Thrall", space: "s2", hp: 7 })],
    });
    const diff = diffViews(prev, next, label);
    const out = enrichLines(diff, [{ type: "DEFENSE_IGNORED" }], ctx());
    expect(out.map((l) => l.text)).toEqual([
      "attacker won — 3 damage",
      "Thrall took 3 damage (7/10)",
      "Defense ignored",
    ]);
  });
});

// --- CSV export is strictly oldest-first, line-by-line (issue #402) ----------
// Entries are stored newest-batch-first but oldest-first within a batch, so the
// export reverses the BATCH order only — never the lines inside a batch — to get
// a monotonically non-decreasing time column.
describe("logEntriesToCsv — strictly oldest-first export", () => {
  const entry = (over: Partial<ProLogEntry> & { text: string }): ProLogEntry => ({
    key: over.text,
    who: "game",
    ...over,
  });

  it("reverses batch order but preserves line order within a batch", () => {
    // Stored newest-first: batch 1 (turn 2) on top, batch 0 (turn 1) below; each
    // batch's lines stored oldest-first.
    const entries: ProLogEntry[] = [
      entry({ text: "attack", turn: 2, batchId: 1, ts: 300 }),
      entry({ text: "damage", turn: 2, batchId: 1, ts: 300 }),
      entry({ text: "game on", turn: 1, batchId: 0, ts: 100 }),
      entry({ text: "you drew 1", turn: 1, batchId: 0, ts: 100 }),
    ];
    const rows = logEntriesToCsv(entries).split("\n").slice(1); // drop header
    expect(rows.map((r) => r.split(",")[4])).toEqual([
      '"game on"',
      '"you drew 1"',
      '"attack"',
      '"damage"',
    ]);
  });

  it("keeps the time column monotonically non-decreasing", () => {
    const entries: ProLogEntry[] = [
      entry({ text: "b0", batchId: 2, ts: 300 }),
      entry({ text: "b1", batchId: 2, ts: 300 }),
      entry({ text: "a0", batchId: 1, ts: 200 }),
      entry({ text: "c0", batchId: 0, ts: 100 }),
    ];
    const times = logEntriesToCsv(entries)
      .split("\n")
      .slice(1)
      .map((r) => r.split(",")[0]);
    const sorted = [...times].sort();
    expect(times).toEqual(sorted);
  });
});

// --- Counter changes: spent/gained/lost RAGE etc. (issue #485) ---------------
// The engine emits COUNTER_CHANGED { player, name, value } with only the NEW
// value, so the formatter derives the delta against a per-(player, counter)
// running value seeded from the pre-batch snapshot. Generic for every counter
// hero (RAGE, CLUE, OMEN …) — no per-hero switch.
describe("counterChangeLines — the COUNTER_CHANGED formatter", () => {
  const cc = (player: PlayerId, name: string, value: number): GameEvent => ({
    type: "COUNTER_CHANGED",
    player,
    name,
    value,
  });
  const whoOf = (p: PlayerId): "you" | "opp" => (p === "p1" ? "you" : "opp");
  // No prior value tracked for any counter: every first-seen delta is vs 0.
  const noPrior = () => 0;

  it("logs a gain as `gained N NAME (total)`", () => {
    const lines = counterChangeLines([cc("p1", "RAGE", 2)], () => 1, whoOf);
    expect(lines).toEqual([{ text: "gained 1 RAGE (2 total)", who: "you" }]);
  });

  it("logs a spend (decrease to a positive value) as `spent N NAME (remaining)`", () => {
    const lines = counterChangeLines([cc("p1", "RAGE", 1)], () => 3, whoOf);
    expect(lines).toEqual([{ text: "spent 2 RAGE (1 remaining)", who: "you" }]);
  });

  it("logs a removeAll (decrease to zero) as `lost all NAME (was N)`", () => {
    const lines = counterChangeLines([cc("p1", "RAGE", 0)], () => 2, whoOf);
    expect(lines).toEqual([{ text: "lost all RAGE (was 2)", who: "you" }]);
  });

  it("treats a first-seen counter with no prior value as 0 (increase from 0)", () => {
    const lines = counterChangeLines([cc("p1", "OMEN", 3)], noPrior, whoOf);
    expect(lines).toEqual([{ text: "gained 3 OMEN (3 total)", who: "you" }]);
  });

  it("emits nothing for a no-op change (value unchanged)", () => {
    expect(counterChangeLines([cc("p1", "RAGE", 2)], () => 2, whoOf)).toEqual([]);
  });

  it("chains multiple mutations of one counter within a single batch", () => {
    // spend 2 (3→1) then gain 1 (1→2) in the same action: each reads out, the
    // second delta measured against the value the first event set, not the
    // pre-batch snapshot.
    const lines = counterChangeLines([cc("p1", "RAGE", 1), cc("p1", "RAGE", 2)], () => 3, whoOf);
    expect(lines).toEqual([
      { text: "spent 2 RAGE (1 remaining)", who: "you" },
      { text: "gained 1 RAGE (2 total)", who: "you" },
    ]);
  });

  it("keeps interleaved two-player sequences on independent running values", () => {
    // p1 RAGE 3→1, p2 CLUE 0→1, p1 RAGE 1→0, p2 CLUE 1→2 — each (player,name)
    // tracks its own baseline, so the deltas never cross-contaminate.
    const prior = (player: string, name: string) =>
      player === "p1" && name === "RAGE" ? 3 : 0;
    const lines = counterChangeLines(
      [cc("p1", "RAGE", 1), cc("p2", "CLUE", 1), cc("p1", "RAGE", 0), cc("p2", "CLUE", 2)],
      prior,
      whoOf
    );
    expect(lines).toEqual([
      { text: "spent 2 RAGE (1 remaining)", who: "you" },
      { text: "gained 1 CLUE (1 total)", who: "opp" },
      { text: "lost all RAGE (was 1)", who: "you" },
      { text: "gained 1 CLUE (2 total)", who: "opp" },
    ]);
  });

  it("ignores non-counter events in the batch", () => {
    expect(counterChangeLines([{ type: "DEFENSE_IGNORED" }], () => 0, whoOf)).toEqual([]);
  });
});

// diffViews seeds the pre-batch baseline from the previous snapshot's public
// counters, so the delta is correct end-to-end (issue #485).
describe("diffViews — counter change lines seeded from the snapshot baseline", () => {
  const withCounter = (self: number, opp: number, over: Partial<PlayerView> = {}) =>
    view({
      self: { id: "p1", heroId: "cairne-bloodhoof", hand: [], deckCount: 10, discard: [], committedCard: null, counters: { RAGE: self }, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false },
      opponent: { id: "p2", heroId: "thrall", handCount: 5, deckCount: 10, discard: [], hasCommitted: false, counters: { RAGE: opp }, flags: {}, wonCombatThisTurn: false, lostCombatThisTurn: false, firstAttackThisTurn: false, playedACardThisTurn: false, tookDamageThisTurn: false },
      ...over,
    });

  it("derives a spend delta from the previous snapshot's counter value", () => {
    const prev = withCounter(3, 0);
    const next = withCounter(1, 0);
    const lines = diffViews(prev, next, label, [
      { type: "COUNTER_CHANGED", player: "p1", name: "RAGE", value: 1 },
    ]);
    expect(lines).toContainEqual({ text: "spent 2 RAGE (1 remaining)", who: "you" });
  });

  it("attributes the opponent's gain to [opp] (public counters, both seats)", () => {
    const prev = withCounter(0, 1);
    const next = withCounter(0, 2);
    const lines = diffViews(prev, next, label, [
      { type: "COUNTER_CHANGED", player: "p2", name: "RAGE", value: 2 },
    ]);
    expect(lines).toContainEqual({ text: "gained 1 RAGE (2 total)", who: "opp" });
  });

  it("emits no counter line on a broadcast with no events (resume/join)", () => {
    const lines = diffViews(withCounter(3, 0), withCounter(1, 0), label, []);
    expect(lines.some((l) => /RAGE/.test(l.text))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Engine bookkeeping counters (issue #663). Skull Kid's MITIGATION is transient
// within ONE Clock Tower resolution — the log must not narrate it.
// ---------------------------------------------------------------------------

describe("counterChangeLines suppresses engine bookkeeping counters", () => {
  const whoOf = (p: PlayerId) => (p === "p1" ? ("you" as const) : ("opp" as const));

  it("says nothing about MITIGATION, however it moves", () => {
    const lines = counterChangeLines(
      [
        { type: "COUNTER_CHANGED", player: "p2", name: "MITIGATION", value: 2 },
        { type: "COUNTER_CHANGED", player: "p2", name: "MITIGATION", value: 4 },
        { type: "COUNTER_CHANGED", player: "p2", name: "MITIGATION", value: 0 },
      ] as GameEvent[],
      () => 0,
      whoOf
    );
    expect(lines).toEqual([]);
  });

  it("says nothing about Frankestein's MAD / COS / ITS_ALIVE bookkeeping (#1332)", () => {
    const lines = counterChangeLines(
      [
        { type: "COUNTER_CHANGED", player: "p1", name: "ITS_ALIVE", value: 1 },
        { type: "COUNTER_CHANGED", player: "p1", name: "MAD", value: 5 },
        { type: "COUNTER_CHANGED", player: "p1", name: "MAD", value: 0 },
        { type: "COUNTER_CHANGED", player: "p1", name: "COS", value: 1 },
        { type: "COUNTER_CHANGED", player: "p1", name: "COS", value: 0 },
        { type: "COUNTER_CHANGED", player: "p1", name: "ITS_ALIVE", value: 0 },
      ] as GameEvent[],
      () => 0,
      whoOf
    );
    expect(lines).toEqual([]);
  });

  it("says nothing about the Xenomorph's XENO_REVEALS reveal tally (#1492)", () => {
    // Live order (client c8c74fd × engine 0915bf7d): the reveal, then the counter gain,
    // then the placement prompt. The reveal line already tells the story.
    const lines = counterChangeLines(
      [
        { type: "SECRET_MARK_REVEALED", player: "p2", name: "MARK", fighter: "p2/sidekick-1" },
        { type: "COUNTER_CHANGED", player: "p2", name: "XENO_REVEALS", value: 1 },
        { type: "PROMPT_OPENED", player: "p2", kind: "CHOOSE_SPACE", promptId: "p14" },
        { type: "COUNTER_CHANGED", player: "p2", name: "XENO_REVEALS", value: 2 },
      ] as GameEvent[],
      () => 0,
      whoOf
    );
    expect(lines).toEqual([]);
    expect(JSON.stringify(lines)).not.toContain("XENO_REVEALS");
  });

  it("says nothing about Harry Dresden's VENTRIS_DAMAGE tally (#1718)", () => {
    // Engine #1092: a hero DAMAGE_DEALT trigger feeds it during a Ventris Cyclis combat,
    // and COMBAT_END removes it (0 deletes the key).
    const lines = counterChangeLines(
      [
        { type: "COUNTER_CHANGED", player: "p1", name: "VENTRIS_DAMAGE", value: 2 },
        { type: "COUNTER_CHANGED", player: "p1", name: "VENTRIS_DAMAGE", value: 0 },
      ] as GameEvent[],
      () => 0,
      whoOf
    );
    expect(lines).toEqual([]);
  });

  it("still narrates the clock itself, and every other counter", () => {
    const lines = counterChangeLines(
      [
        { type: "COUNTER_CHANGED", player: "p2", name: "TIME", value: 0 },
        { type: "COUNTER_CHANGED", player: "p2", name: "MITIGATION", value: 3 },
        { type: "COUNTER_CHANGED", player: "p2", name: "TIME", value: 5 },
      ] as GameEvent[],
      (_p, name) => (name === "TIME" ? 1 : 0),
      whoOf
    );
    expect(lines.map((l) => l.text)).toEqual([
      "lost all TIME (was 1)",
      "gained 5 TIME (5 total)",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Cecil Palmer's bought attack range (issue #668 ↔ engine #456). The purchase has
// no event of its own by design — it IS a COUNTER_CHANGED that happens to arrive
// beside an ATTACK_DECLARED — so the log is the only place a player learns why
// their dial dropped. The pairing logic lives in lib/pro/rangePurchase.ts; what is
// pinned here is that diffViews actually routes through it, and that the generic
// wording still governs everything else.
// ---------------------------------------------------------------------------

describe("range purchases in the activity feed", () => {
  const CECIL = "cecil-palmer";
  // `playersById` re-derives the viewer's row from `view.self`, so a fixture has to
  // set BOTH or the counters it reads back are the empty defaults.
  const base = view({});
  const seats = (counters: Record<string, number>, heroId = CECIL): Partial<PlayerView> => ({
    self: { ...base.self, heroId, counters },
    opponent: { ...base.opponent!, heroId: "mandalorian" },
    players: [
      { ...base.players[0], heroId, counters },
      { ...base.players[1], heroId: "mandalorian" },
    ],
  });
  const fighters = [
    fighter({ id: "p1/hero", owner: "p1", name: "Cecil Palmer" }),
    fighter({ id: "p2/hero", owner: "p2", name: "Mandalorian", space: "s4" }),
  ];
  const attackBatch: GameEvent[] = [
    { type: "ATTACK_DECLARED", attacker: "p1/hero", target: "p2/hero" },
    { type: "COUNTER_CHANGED", player: "p1", name: "BROADCAST", value: 2 },
  ];
  const before = view({ ...seats({ BROADCAST: 4 }), fighters });
  const after = view({
    ...seats({ BROADCAST: 2 }),
    fighters,
    combat: combat({ attacker: "p1/hero", target: "p2/hero" }),
  });

  it("names the spend, the target and the reason — on BOTH seats", () => {
    for (const you of ["p1", "p2"] as PlayerId[]) {
      const lines = diffViews({ ...before, you }, { ...after, you }, label, attackBatch);
      expect(lines.map((l) => l.text)).toContain(
        "Cecil Palmer spent 2 Broadcast tokens to reach Mandalorian"
      );
      // and never the generic wording alongside it — one line, not two
      expect(lines.map((l) => l.text)).not.toContain("spent 2 BROADCAST (2 remaining)");
    }
  });

  it("leaves the GAIN generic — earning tokens is not a purchase", () => {
    const gained = view({ ...seats({ BROADCAST: 5 }), fighters });
    const lines = diffViews(before, gained, label, [
      { type: "COUNTER_CHANGED", player: "p1", name: "BROADCAST", value: 5 },
    ]);
    expect(lines.map((l) => l.text)).toContain("gained 1 BROADCAST (5 total)");
  });

  it("leaves a BROADCAST drop with no attack in the batch generic", () => {
    const lines = diffViews(before, view({ ...seats({ BROADCAST: 2 }), fighters }), label, [
      { type: "COUNTER_CHANGED", player: "p1", name: "BROADCAST", value: 2 },
    ]);
    expect(lines.map((l) => l.text)).toContain("spent 2 BROADCAST (2 remaining)");
  });

  it("does not reword another deck's counter that happens to move during an attack", () => {
    const rageBefore = view({ ...seats({ RAGE: 3 }, "cairne-bloodhoof"), fighters });
    const rageAfter = view({
      ...seats({ RAGE: 1 }, "cairne-bloodhoof"),
      fighters,
      combat: combat({ attacker: "p1/hero", target: "p2/hero" }),
    });
    const lines = diffViews(rageBefore, rageAfter, label, [
      { type: "ATTACK_DECLARED", attacker: "p1/hero", target: "p2/hero" },
      { type: "COUNTER_CHANGED", player: "p1", name: "RAGE", value: 1 },
    ]);
    expect(lines.map((l) => l.text)).toContain("spent 2 RAGE (1 remaining)");
  });
});

describe("diffViews — a HERO revive (William Afton → Springtrap, issue #1530)", () => {
  const william = fighter({ id: "p1/hero", kind: "HERO", name: "William Afton", space: "s3", hp: 2, maxHp: 7 });
  const springtrap = { ...william, name: "Springtrap", hp: 12, maxHp: 12 };

  it("prints the revive line on the owner and no heal, damage or defeat line", () => {
    const lines = diffViews(view({ fighters: [william] }), view({ fighters: [springtrap] }), label);
    expect(lines).toContainEqual({ text: "William Afton is revived as Springtrap — 12/12", who: "you" });
    expect(lines.some((l) => /healed|took|defeated|appears/.test(l.text))).toBe(false);
  });

  it("a revive and a same-window defeat: the revive line, then the defeat — no cross-dial damage line", () => {
    const lines = diffViews(
      view({ fighters: [william] }),
      view({ fighters: [{ ...springtrap, hp: 0, space: null, defeated: true }] }),
      label
    );
    expect(lines.map((l) => l.text)).toEqual(["William Afton is revived as Springtrap", "Springtrap was defeated!"]);
  });

  it("a revive and same-update damage on the new form: the fresh dial, then the damage line (issue #1535)", () => {
    // An end-of-turn 1-damage tick landing in the same update as the revive.
    const lines = diffViews(view({ fighters: [william] }), view({ fighters: [{ ...springtrap, hp: 11 }] }), label);
    expect(lines.map((l) => l.text)).toEqual([
      "William Afton is revived as Springtrap — 12/12",
      "Springtrap took 1 damage (11/12)",
    ]);
    expect(lines.every((l) => l.who === "you")).toBe(true);
  });

  it("later damage reads against the new dial", () => {
    const lines = diffViews(view({ fighters: [springtrap] }), view({ fighters: [{ ...springtrap, hp: 10 }] }), label);
    expect(lines).toContainEqual({ text: "Springtrap took 2 damage (10/12)", who: "you" });
  });

  it("a second death is an ordinary defeat", () => {
    const lines = diffViews(
      view({ fighters: [springtrap] }),
      view({ fighters: [{ ...springtrap, hp: 0, space: null, defeated: true }] }),
      label
    );
    expect(lines.map((l) => l.text)).toContain("Springtrap was defeated!");
  });

  it("a SIDEKICK revive still prints only 'appears at'", () => {
    const merry = fighter({ id: "p1/sidekick-1", kind: "SIDEKICK", name: "Merry Man", space: null, hp: 0, defeated: true });
    const lines = diffViews(
      view({ fighters: [merry] }),
      view({ fighters: [{ ...merry, space: "s2", hp: 1, defeated: false }] }),
      label
    );
    expect(lines.some((l) => l.text.includes("revived"))).toBe(false);
  });
});

// POMNI (issue #1623 ↔ engine #1053 / #1057 / #1056, PROTOCOL 40).
describe("enrichLines — POMNI's Adventure track, reach change and deck-bottom boost return", () => {
  // p1 Darth Vader, p2 POMNI unless a case seats someone else.
  const seated = (you = "p1", table: Record<string, string> = { p1: "darth-vader", p2: "pomni" }): EnrichContext => ({
    ...ctx(you),
    heroOf: (p) => table[p],
  });
  const text = (events: GameEvent[], you = "p1") => enrichLines([], events, seated(you)).map((l) => l.text);

  it("REACH_CHANGED says what the fighter is now, coloured as its owner's line", () => {
    expect(enrichLines([], [{ type: "REACH_CHANGED", fighter: "p2/hero", reach: "RANGED" }], ctx())).toEqual([
      { text: "hero is now a ranged fighter", who: "opp" },
    ]);
    expect(text([{ type: "REACH_CHANGED", fighter: "p1/hero", reach: "MELEE" }])).toEqual(["hero is now a melee fighter"]);
    expect(text([{ type: "REACH_CHANGED", fighter: "p1/hero", reach: "LUNGE" }])).toEqual(["hero is now a lunge fighter"]);
  });

  it("BOOST_RETRIEVED to the deck bottom gets a line; the hand-bound form stays silent", () => {
    expect(
      enrichLines([], [{ type: "BOOST_RETRIEVED", player: "p1", card: "a/feint#1", to: "DECK_BOTTOM" }], ctx())
    ).toEqual([{ text: "You returned feint to the bottom of your deck", who: "you", cards: ["a/feint#1"] }]);
    expect(text([{ type: "BOOST_RETRIEVED", player: "p2", card: "a/feint#1", to: "DECK_BOTTOM" }])).toEqual([
      "Opponent returned feint to the bottom of their deck",
    ]);
    // King Kong / Buster Keaton: no `to`, the card goes to hand, nothing new is said
    expect(text([{ type: "BOOST_RETRIEVED", player: "p1", card: "a/feint#1" }])).toEqual([]);
  });

  it("narrates the track instead of 'tucked under their hero card (ADV_…)'", () => {
    const lines = text([
      { type: "CARD_TUCKED", player: "p2", card: "pomni/adventure-1#1", pile: "ADV_FLIPPED" },
      { type: "CARD_TUCKED", player: "p2", card: "pomni/reward-1#1", pile: "ADV_DONE" },
      { type: "REACH_CHANGED", fighter: "p2/hero", reach: "RANGED" },
    ]);
    expect(lines).toEqual(["Opponent completed Adventure 1 — Reward 1 earned", "hero is now a ranged fighter"]);
    expect(lines.join(" ")).not.toMatch(/tucked|ADV_/);
  });

  it("credits a Reward 2 removal to Pomni's player, on the victim's seat and on hers", () => {
    const batch: GameEvent[] = [
      { type: "PROMPT_RESOLVED", player: "p2", promptId: "p50", optionId: "a/feint#1" },
      { type: "EFFECT_RESOLVING", source: "hero:p2", window: "TRIGGER", player: "p2" },
      { type: "CARD_TUCKED", player: "p1", card: "a/feint#1", pile: "EXILE" },
      { type: "CARD_TUCKED", player: "p2", card: "pomni/reward-2#1", pile: "ADV_REWARDS" },
      { type: "CARD_TUCKED", player: "p2", card: "pomni/adventure-2#1", pile: "ADV_PENDING" },
    ];
    expect(enrichLines([], batch, seated("p1"))).toEqual([
      { text: "Opponent removed your feint from the game (Reward 2)", who: "opp", cards: ["a/feint#1"] },
      {
        text: "Opponent used Reward 2 — Adventure 2 goes back to the bottom of the Adventure deck",
        who: "opp",
        cards: ["pomni/reward-2#1"],
      },
    ]);
    expect(text(batch, "p2")[0]).toBe("You removed Opponent's feint from the game (Reward 2)");
  });

  it("Kenshiro's EXILE tucks keep the wording they had before POMNI (no Pomni seated)", () => {
    // Vacuum Finger Strike: Kenshiro (p2) exiles a card from Darth Vader's (p1) discard pile
    const batch: GameEvent[] = [
      { type: "EFFECT_RESOLVING", source: "kenshiro/hokuto-vacuum-finger-strike#1", window: "AFTER", player: "p2" },
      { type: "CARD_TUCKED", player: "p1", card: "a/feint#1", pile: "EXILE" },
    ];
    const kenshiroGame = seated("p1", { p1: "darth-vader", p2: "kenshiro" });
    expect(enrichLines([], batch, kenshiroGame).map((l) => l.text)).toEqual([
      "You tucked feint under your hero card (EXILE)",
    ]);
    // and the same when the page supplies no hero lookup at all
    expect(enrichLines([], batch, ctx("p1")).map((l) => l.text)).toEqual([
      "You tucked feint under your hero card (EXILE)",
    ]);
  });

  it("Pomni vs Kenshiro: his removal from her pile is not called a Reward 2", () => {
    const batch: GameEvent[] = [
      { type: "EFFECT_RESOLVING", source: "kenshiro/hokuto-vacuum-finger-strike#1", window: "AFTER", player: "p1" },
      { type: "CARD_TUCKED", player: "p2", card: "a/feint#1", pile: "EXILE" },
    ];
    const lines = enrichLines([], batch, seated("p2", { p1: "kenshiro", p2: "pomni" })).map((l) => l.text);
    expect(lines).toEqual(["You tucked feint under your hero card (EXILE)"]);
    expect(lines.join(" ")).not.toMatch(/Reward 2/);
  });

  it("a removal nobody can be credited with reads as the game's, not the Pomni seat's (#1645)", () => {
    const batch: GameEvent[] = [{ type: "CARD_TUCKED", player: "p2", card: "a/feint#1", pile: "EXILE" }];
    expect(enrichLines([], batch, seated("p1", { p1: "kenshiro", p2: "pomni" }))).toEqual([
      { text: "Opponent's feint is removed from the game", who: "game", cards: ["a/feint#1"] },
    ]);
  });

  it("passes combatCards through: Kenshiro's own Death Omen Star at cleanup is not a Reward 2 (#1645)", () => {
    const batch: GameEvent[] = [
      { type: "EFFECT_RESOLVING", source: "pomni/ricochet-super-move#1", window: "AFTER", player: "p2" },
      { type: "CARD_TUCKED", player: "p1", card: "kenshiro/death-omen-star#1", pile: "EXILE" },
      { type: "COMBAT_ENDED" },
    ];
    const base = seated("p1", { p1: "kenshiro", p2: "pomni" });
    const withCombat = { ...base, combatCards: ["pomni/ricochet-super-move#1", "kenshiro/death-omen-star#1"] };
    expect(enrichLines([], batch, withCombat).map((l) => l.text).join(" ")).not.toMatch(/Reward 2/);
  });

  it("leaves Luke's TRAINING tuck wording exactly as it was", () => {
    expect(text([{ type: "CARD_TUCKED", player: "p1", card: "a/feint#1", pile: "TRAINING" }])).toEqual([
      "You tucked feint under your hero card (TRAINING)",
    ]);
  });
});

// Protocol v41 (engine #1080, p2p #1693): a free activated hero ability.
describe("ABILITY_USED (issue #1693 ↔ protocol v41)", () => {
  const used = (player: PlayerId, n: 2 | 3): GameEvent => ({
    type: "ABILITY_USED",
    player,
    ability: `reward-${n}`,
    label: `Reward ${n}`,
    card: `pomni/reward-${n}`,
  });

  it("says who used what, with the card for the hover preview", () => {
    expect(enrichLines([], [used("p1", 2)], ctx())).toEqual([
      { text: "You used Reward 2", who: "you", cards: ["pomni/reward-2"] },
    ]);
    expect(enrichLines([], [used("p2", 3)], ctx())).toEqual([
      { text: "Opponent used Reward 3", who: "opp", cards: ["pomni/reward-3"] },
    ]);
  });

  it("an ability with no card gets a plain line", () => {
    const e: GameEvent = { type: "ABILITY_USED", player: "p2", ability: "howl", label: "Howl" };
    expect(enrichLines([], [e], ctx())).toEqual([{ text: "Opponent used Howl", who: "opp" }]);
  });

  // The server emits ABILITY_USED only once the ability has resolved; a press the
  // player cancelled out of (or that could do nothing) carries no such event.
  it("a cancelled press says nothing: no event, no 'used' line", () => {
    const cancelled: GameEvent[] = [{ type: "PROMPT_RESOLVED", player: "p1", promptId: "pr1", optionId: "cancel" } as GameEvent];
    expect(enrichLines([], cancelled, ctx()).filter((l) => /used/.test(l.text))).toEqual([]);
  });

  // Issue #1703: the reward card leaving play already says "used Reward n — …" in
  // the same batch (trackTuckLine), so the generic line would say it twice.
  describe("one line per use (issue #1703)", () => {
    const pomni = (): EnrichContext => ({ ...ctx(), heroOf: (p) => (p === "p1" ? "pomni" : "darth-vader") });
    const usedLines = (events: GameEvent[], c = pomni()) =>
      enrichLines([], events, c)
        .map((l) => l.text)
        .filter((t) => / used /.test(t));

    it("Reward 2: only the line that says where the card went", () => {
      const batch: GameEvent[] = [
        { type: "EFFECT_RESOLVING", source: "hero:p1", window: "IMMEDIATELY", player: "p1" } as GameEvent,
        { type: "CARD_TUCKED", player: "p2", card: "darth-vader/dash#1", pile: "EXILE" },
        { type: "CARD_TUCKED", player: "p1", card: "pomni/reward-2#1", pile: "ADV_REWARDS" },
        { type: "CARD_TUCKED", player: "p1", card: "pomni/adventure-2#1", pile: "ADV_PENDING" },
        used("p1", 2),
      ];
      expect(usedLines(batch)).toEqual([
        "You used Reward 2 — Adventure 2 goes back to the bottom of the Adventure deck",
      ]);
    });

    it("Reward 3: only the line that says it is removed from the game", () => {
      const batch: GameEvent[] = [
        { type: "CARD_TUCKED", player: "p1", card: "pomni/reward-3#1", pile: "EXILE" },
        used("p1", 3),
      ];
      expect(usedLines(batch)).toEqual(["You used Reward 3 — it is removed from the game"]);
    });

    it("reads the same from the other seat", () => {
      const c: EnrichContext = { ...ctx(), heroOf: (p) => (p === "p2" ? "pomni" : "darth-vader") };
      const batch: GameEvent[] = [
        { type: "CARD_TUCKED", player: "p2", card: "pomni/reward-3#1", pile: "EXILE" },
        used("p2", 3),
      ];
      expect(usedLines(batch, c)).toEqual(["Opponent used Reward 3 — it is removed from the game"]);
    });

    it("keeps the generic line when the batch's other lines do not announce the use", () => {
      // Reward 2 used, but the batch only shows another reward's card moving
      const other: GameEvent[] = [
        { type: "CARD_TUCKED", player: "p1", card: "pomni/reward-3#1", pile: "EXILE" },
        used("p1", 2),
      ];
      expect(usedLines(other)).toEqual(["You used Reward 3 — it is removed from the game", "You used Reward 2"]);
      // …or a line by the OTHER seat that happens to read alike
      const theirs: GameEvent[] = [
        { type: "CARD_TUCKED", player: "p1", card: "pomni/reward-3#1", pile: "EXILE" },
        used("p2", 3),
      ];
      expect(usedLines(theirs)).toEqual([
        "You used Reward 3 — it is removed from the game",
        "Opponent used Reward 3",
      ]);
    });

    it("a label that merely starts the same is a different ability", () => {
      const batch: GameEvent[] = [
        { type: "CARD_TUCKED", player: "p1", card: "pomni/reward-2#1", pile: "ADV_REWARDS" },
        { type: "ABILITY_USED", player: "p1", ability: "reward", label: "Reward" },
      ];
      expect(usedLines(batch)).toEqual([
        "You used Reward 2 — Adventure 2 goes back to the bottom of the Adventure deck",
        "You used Reward",
      ]);
    });
  });

  it("is not an action: the batch gets no action label and no fallback line", () => {
    expect(batchPhase([used("p1", 2)])).toBeUndefined();
    expect(actionFallbackLine([used("p1", 2)], "p1", (p) => p)).toBeUndefined();
  });
});
