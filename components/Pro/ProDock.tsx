/**
 * The floating decision dock on /pro/game — turn chips, board hints, the
 * combat/prompt panels, the legal-action list, and the Undo/Forfeit buttons.
 *
 * Extracted from pages/pro/game.tsx (issue #451). It borrows the HUD plate's
 * interaction DNA (components/Pro/ProHud.tsx `SeatPlate`): a framer-motion
 * wrapper dragged from a slim title bar, collapse toggle, and a layout
 * persisted to localStorage via `useDockLayout`.
 *
 * The one rule this component owns beyond layout: a collapsed dock must never
 * hide a decision the engine is waiting on. See `needsInput` below.
 */
import { Fragment, ReactNode, Ref, RefObject, useEffect, useRef, useState } from "react";
import { Box, Button, Flex, Kbd, Tag, Text, Tooltip } from "@chakra-ui/react";
import { animate, motion, useDragControls, useMotionValue, useReducedMotion } from "framer-motion";
import {
  TbArrowNarrowRight,
  TbCards,
  TbChevronDown,
  TbChevronLeft,
  TbChevronUp,
  TbGripHorizontal,
  TbSwords,
  TbWalk,
} from "react-icons/tb";
import { ActionTile, TileKind, abilityActionsOf, actionTilesFor, tileKindOf } from "@/lib/pro/actionTiles";
import { cardChoiceGroups, isCardChoice } from "@/lib/pro/cardChoices";
import { touchCopy } from "@/lib/pro/touchCopy";
import { Action, CardDefId, CardInstanceId, FighterId, GameEvent, PlayerView } from "@/lib/pro/protocol";
import type { DeckImportCardType } from "@/components/DeckPool/deck-import.type";
import { AbilityButton } from "@/components/Pro/AbilityButton";
import { seatOwesDecision, showLiveTurnChrome } from "@/lib/pro/turnChrome";
import { isGameOver } from "@/lib/pro/postGame";
import { LARGE_FIGHTER_BLURB, LARGE_REACH_CHIP } from "@/lib/pro/largeReach";
import { ItemGlyph } from "@/components/Pro/ItemBadge";
import { tokenInitials } from "./FighterTokenPortrait";
import { DockRow } from "@/lib/pro/actionDock";
import { TAP_TARGET } from "@/lib/pro/mobileLayout";
import { HexId, tableHudBanner, tableHudControls } from "@/lib/pro/tableHud";
import { TableHudDock } from "@/components/Pro/Table/Hud/TableHudDock";
import { useDockLayout } from "@/lib/pro/useDockLayout";
import { isNewCombat } from "@/lib/pro/combatInstance";
import { promptKeyOf } from "@/lib/pro/promptKey";
import { useUndoTapGuard } from "@/lib/pro/useUndoTapGuard";
import { usePromptOptionsInView } from "@/lib/pro/promptOptionsInView";
import type { RematchNegotiation } from "@/components/Pro/RematchOfferPanel";
import { ProPostGame, ProPostGameContext, PANEL_SURFACE } from "@/components/Pro/ProPostGame";

/** Width of the dock's default right-edge slot. */
const DOCK_WIDTH = "18.5rem";
/**
 * How long a one-tap target ignores a repeat tap with no new view in between
 * (p2p #840). Longer than any thumb-bounce double-tap, shorter than a player's
 * deliberate retry after the server rejected the first send.
 */
export const TAP_LATCH_MS = 700;

/** The post-game panel with nothing but the view to go on. */
const NO_POST_GAME_CONTEXT: ProPostGameContext = {
  endReason: null,
  bots: null,
  accountStatus: "loading",
  username: null,
};

const BTN = {
  size: "sm" as const,
  bg: "whiteAlpha.200",
  color: "brand.parchment",
  _hover: { bg: "whiteAlpha.400" },
  _active: { bg: "whiteAlpha.500" },
};

/**
 * Chip-scale circular token face for an attack row (issue #514).
 *
 * Mirrors the board token's art-clip + initials treatment — same `tokenInitials`
 * ProBoard and the hero-preview portrait share, same center-top cover crop — at
 * a size that sits inline in a dock button. The board's own token stays bespoke
 * (HP/reach badges, move tweens); the one badge that DOES ride here is the #161
 * disambiguator, because it is exactly what ties this row to a board token.
 *
 * `face` may be null (a fighter the view no longer carries) — render nothing
 * rather than an empty disc.
 */
const DockTokenFace = ({
  face,
  badge,
}: {
  face: { name: string; artUrl: string | null } | null;
  badge?: number;
}) => {
  if (!face) return null;
  return (
    <Box as="span" position="relative" display="inline-flex" flexShrink={0} title={face.name}>
      <Box
        as="span"
        display="inline-flex"
        alignItems="center"
        justifyContent="center"
        boxSize="1.5rem"
        borderRadius="50%"
        overflow="hidden"
        bg="radial-gradient(circle at 50% 30%, #3d2249 0%, var(--chakra-colors-brand-surfaceDim) 80%)"
        border="1px solid"
        borderColor="rgba(224,168,46,0.7)"
      >
        {face.artUrl ? (
          <Box
            as="img"
            src={face.artUrl}
            alt=""
            draggable={false}
            w="100%"
            h="100%"
            sx={{
              objectFit: "cover",
              objectPosition: "center top",
              transform: "scale(1.2)",
              transformOrigin: "center top",
            }}
          />
        ) : (
          <Text as="span" fontFamily="BebasNeueRegular" fontSize="0.62rem" lineHeight={1}>
            {tokenInitials(face.name)}
          </Text>
        )}
      </Box>
      {badge != null && (
        <Flex
          as="span"
          position="absolute"
          top="-0.28rem"
          left="-0.28rem"
          minWidth="1.15em"
          bg="brand.surfaceDim"
          color="#fff"
          border="1px solid #fff"
          borderRadius="999px"
          px="0.15em"
          fontSize="0.58rem"
          fontWeight="bold"
          lineHeight="1.4"
          alignItems="center"
          justifyContent="center"
          title={`#${badge}`}
        >
          {badge}
        </Flex>
      )}
    </Box>
  );
};

/** Incremental stepping state, when a local hop-by-hop preview runs — a maneuver
 *  (#285) or a card/scheme move prompt (#654); both walk the same way. */
export interface DockStepping {
  fighterName: string;
  movesLeft: number;
  canEnd: boolean;
  /** Commit-button copy. A maneuver ENDS with the walk ("End move here"); an
   *  effect move ANSWERS a prompt with it ("Commit here"). Defaults to the
   *  maneuver wording so the #285 call site is untouched. */
  commitLabel?: string;
  /** Which walk this is (fighter + start space), so minimising one walk's
   *  sheet never carries into the next (#874). */
  instanceKey?: string;
  onEnd: () => void;
  onCancel: () => void;
}

export interface ProDockProps {
  view: PlayerView;
  /** The events of the batch that produced `view` — lets `isNewCombat` tell a
   *  `COMBAT_ATTACKER_CHANGED` takeover from a new combat. Optional: absent = none. */
  batchEvents?: GameEvent[];
  /** ----- turn chrome ----- */
  myTurn: boolean;
  activeTurnLabel: string;
  /** red "…disconnected" chip copy, or null when everyone is present */
  disconnectedLabel: string | null;
  /** ----- board hints ----- */
  stepping: DockStepping | null;
  /** fighter names that could both move to the clicked space, when ambiguous */
  moveChoiceNames: string[] | null;
  /** LARGE movers (issue #658): copy for the one genuinely ambiguous click in a
   *  snake-step walk — a space both ends of the body could lead into, or a far
   *  destination offered under several final poses. Null the rest of the time. */
  poseChoiceHint?: string | null;
  selectedFighterName: string | null;
  /** true when the selected fighter moves hop-by-hop rather than straight there */
  stepwiseMoves: boolean;
  highlightedCount: number;
  attackTargetCount: number;
  boostHint: string | null;
  /** Maneuver-ORIGIN relocation (engine #535): one-liner for the dashed board
   *  picks while the selected fighter may still start its maneuver elsewhere.
   *  Null/omitted the rest of the time. */
  relocateHint?: string | null;
  /** The SYNTHETIC relocate-arm rows (engine #535; review of #748, #764). Not
   *  server actions — RELOCATE_FIGHTER offers stay out of `rows`
   *  (NON_DOCK_ACTION_TYPES) — so the page hands the affordance over directly:
   *  one row per fighter the server is offering a relocation origin for, each
   *  toggling that fighter's armed origin-pick mode. Present the moment the
   *  maneuver starts, with no token click first (#764). Banded with the maneuver
   *  rows, unnumbered (the server rows keep their digits). Empty/omitted =
   *  unavailable; no row renders and the dock DOM is unchanged. */
  relocateArmRows?: { label: string; armed: boolean; onToggle: () => void }[];
  /** ----- panel slots (the big inline panels still live in game.tsx) ----- */
  combatPanel: ReactNode;
  promptPanel: ReactNode;
  /** true while the engine is waiting on a prompt response from this seat */
  hasPrompt: boolean;
  /** ----- action list ----- */
  /** grouped + numbered dock rows (lib/pro/actionDock `dockRows`, issue #514) —
   *  already in rendered order, so the chip on a row IS the digit that fires it */
  rows: DockRow[];
  /** the lone eligible action, which the spacebar shortcut fires (issue #353) */
  soleAction: Action | null;
  describe: (action: Action) => string;
  isExtendedReach: (action: Action) => boolean;
  /** Price + tooltip for a DECLARE_ATTACK row the server offered only because
   *  tokens will be spent to reach it (issue #668). Null for a free attack and
   *  for every deck that buys no range; omit the prop entirely (tests, replays)
   *  and attack rows are exactly what they were. */
  rangePurchaseChip?: (action: Action) => { chip: string; blurb: string } | null;
  /** Board-token face for a fighter, so an attack row can show attacker → target
   *  in the same art the board draws (issue #514). Returns null when the fighter
   *  is unknown; a null `artUrl` falls back to the board's initials. Omit the
   *  prop entirely (tests, replays) and attack rows stay text-only. */
  fighterFace?: (id: FighterId) => { name: string; artUrl: string | null } | null;
  /** the #161 disambiguation number per attacker, badged onto its face here and
   *  onto the matching board token */
  attackerBadge?: Partial<Record<FighterId, number>>;
  onAction: (action: Action) => void;
  legalActionCount: number;
  iAmSpectating: boolean;
  iForfeited: boolean;
  multiplayerView: boolean;
  /** ----- endgame / controls ----- */
  /**
   * One-tap rematch (issue #TBD): a `/pro/game?rematch=1&...` link carrying the
   * SAME heroes/map/format/timer/mulligan this game was played with (a fresh
   * seed — it's a new game, not a replay). Null until the room/replay data the
   * link is built from has landed, so the button simply doesn't render yet
   * rather than firing a broken CREATE_ROOM. See lib/pro/rematch.ts for what
   * does and doesn't carry over (battlefield items can't — see that file).
   */
  rematchHref?: string | null;
  /**
   * Rematch offer/confirm (p2p #880): set for a PvP room on a v35 engine, and
   * then it REPLACES the one-tap link — pressing Rematch asks the other player
   * instead of creating a room of our own. Null/absent: the link as before.
   */
  rematchNegotiation?: RematchNegotiation | null;
  /** Local deep-link into this browser's saved replay — labelled as such (#698). */
  replayHref: string | null;
  /**
   * The primary endgame action in Rematch's place, when the game's own context
   * has a better next step (a tournament game goes back to its match page).
   */
  endAction?: ReactNode;
  /** A line under VICTORY / DEFEAT saying why the game ended; null = say nothing. */
  endNote?: string | null;
  /** Upload this match and copy its public share link. Omitted when there is
   *  nothing to upload or nobody to upload as (signed out, bundle not held). */
  onCopyShareLink?: () => void;
  shareLinkBusy?: boolean;
  /**
   * What the post-game panel (p2p #1397) knows beyond the view: the captured
   * end reason, the room's bot seats, the account state and a hero-name
   * lookup. Omitted = a panel that shows the result and matchup from the view
   * alone (a reload into a finished room).
   */
  postGame?: ProPostGameContext;
  undoPending: boolean;
  onUndo: () => void;
  canForfeit: boolean;
  onForfeit: () => void;
  /**
   * Render one of the mobile shells instead of the floating desktop dock
   * (issue #708, direction B). Same rows, same panels, same rule that a
   * decision the engine is waiting on can never be tucked out of sight — what
   * changes is the shell around them:
   *
   *  - "portrait": nothing permanent stands on the board, so at rest this is a
   *    floating pill row (the primary action + "N more…"), and the full sheet
   *    slides up over a scrim when the player asks for it or when the decision
   *    is one the pill row cannot carry (a prompt, a combat, a walk in
   *    progress, the endgame).
   *  - "rail": the landscape decision rail — always open, inline, positioned by
   *    the caller.
   *
   *  - "hud": the tabletop HUD on a landscape phone (lib/pro/tableHud) — a
   *    banner between the player plates and hexagons in the bottom-right
   *    corner at rest, and the full body as a sheet along the right edge only
   *    while a decision needs it. It follows the portrait sheet's rules for
   *    WHEN the sheet shows, except that a walk in progress is finished from
   *    the hexagons rather than forcing the sheet over the board it walks on.
   *
   * Either way the drag handle, the fixed right-edge slot and the localStorage
   * offset drop away, and the action rows grow to a 44px tap target.
   */
  mobile?: false | "portrait" | "rail" | "hud";
  /**
   * Portrait only: the hand drawer is open, so the sheet stands ON TOP of it
   * rather than behind it. This is the "a prompt is asking about a card in your
   * hand" case — the question belongs above the cards it is about.
   */
  mobileHandOpen?: boolean;
  /** portrait only: attached to the sheet element so the page can measure it */
  mobileSheetRef?: Ref<HTMLDivElement>;
  /** portrait only: told whenever the sheet appears/disappears, so the page can
   *  re-fit the board into the space that is left */
  onMobileSheetShown?: (shown: boolean) => void;
  /** portrait only: the open prompt's own board instruction ("click a gold space
   *  on the board (3 options)"), shown in the slim board-pick bar. Falls back to
   *  the dock's generic board hint. */
  boardPickHint?: string | null;
  /** mobile only: draws a card face, so card choices (boost, commit, discard)
   *  render as cards to pick instead of text rows. Omit to keep the rows. */
  renderCard?: (card: CardInstanceId) => ReactNode;
  /** The face of the card a free ability is printed on (`USE_ABILITY.card`, a
   *  key of `view.catalog`), so its button can show it. Null when the art is
   *  not known; omit the prop (tests, replays) and the button shows a glyph. */
  abilityCard?: (card: CardDefId) => DeckImportCardType | null;
  /** portrait only: the page hid the hand fan peek (a combat holds the sheet),
   *  so the sheet needs less reserved room at the bottom and may grow taller. */
  mobileHandPeekHidden?: boolean;
  /** phones: the decided combat's one-line result ("Attacker wins · 1 dmg"),
   *  or null while it is still undecided. A decided combat stops holding the
   *  sheet open, so the board is visible for the after-combat moves. */
  combatSummary?: string | null;
}

export const ProDock = ({
  view,
  batchEvents,
  myTurn,
  activeTurnLabel,
  disconnectedLabel,
  stepping,
  poseChoiceHint = null,
  moveChoiceNames,
  selectedFighterName,
  stepwiseMoves,
  highlightedCount,
  attackTargetCount,
  boostHint,
  relocateHint = null,
  relocateArmRows = [],
  combatPanel,
  promptPanel,
  hasPrompt,
  rows,
  soleAction,
  describe,
  isExtendedReach,
  rangePurchaseChip,
  fighterFace,
  attackerBadge = {},
  onAction,
  legalActionCount,
  iAmSpectating,
  iForfeited,
  multiplayerView,
  rematchHref = null,
  rematchNegotiation = null,
  replayHref,
  endAction = null,
  endNote = null,
  onCopyShareLink,
  shareLinkBusy = false,
  postGame = NO_POST_GAME_CONTEXT,
  undoPending,
  onUndo,
  canForfeit,
  onForfeit,
  mobile = false,
  mobileHandOpen = false,
  mobileSheetRef,
  onMobileSheetShown,
  boardPickHint = null,
  renderCard,
  abilityCard,
  mobileHandPeekHidden = false,
  combatSummary = null,
}: ProDockProps) => {
  const { layout, hydrated, update } = useDockLayout();
  const [dragging, setDragging] = useState(false);
  // Portrait's sheet is CLOSED at rest, which is the opposite of the desktop
  // dock's stored preference — so it gets its own local state rather than
  // writing a mobile default into the layout every player shares.
  const [sheetOpen, setSheetOpen] = useState(false);

  // Drag transform lives on the motion wrapper, mirroring SeatPlate.
  const dragControls = useDragControls();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const initRef = useRef(false);
  useEffect(() => {
    // apply the stored offset exactly once, after localStorage hydrates
    if (hydrated && !initRef.current) {
      initRef.current = true;
      x.set(layout.x);
      y.set(layout.y);
    }
  }, [hydrated, layout.x, layout.y, x, y]);

  const persistPos = () => update({ x: x.get(), y: y.get() });
  const resetPos = () => {
    const spring = { type: "spring" as const, stiffness: 500, damping: 40 };
    animate(x, 0, spring);
    animate(y, 0, spring);
    update({ x: 0, y: 0 });
  };

  // The auto-expand guard (issue #451). Whenever the engine is waiting on this
  // seat — a prompt, a combat to resolve, the game's outcome, or any legal
  // action on offer — the dock renders expanded no matter what the stored
  // preference says, and the collapse toggle is locked out so a player can't
  // tuck a required decision out of sight. The preference itself is left
  // untouched, so the dock folds itself back up once the moment passes.
  //
  // Gate on `legalActionCount`, not `myTurn && rows.length`: the engine
  // offers a seat actions outside its own clock (sidekick placement on turn 0
  // is the live case), and board-rendered actions like MOVE_FIGHTER never reach
  // `rows` — both would slip through a turn-scoped check.
  // The endgame counts whether or not anybody won: a no-winner GAME_OVER is a
  // result too (p2p #1397), and the post-game panel is what shows it.
  const gameOver = isGameOver(view);
  // Undo sits where the prompt panel was a moment ago: a double tap on an option must
  // not land on it (#1745).
  const undoShown = view.phase === "PLAY" && !view.winner && !!view.canUndo;
  const guardedUndo = useUndoTapGuard(hasPrompt, undoShown, onUndo);
  const needsInput = hasPrompt || !!combatPanel || gameOver || legalActionCount > 0;
  const collapsed = layout.collapsed && !needsInput;

  // The synthetic relocate-arm rows (see prop doc). They close the FIRST band —
  // the maneuver band, per GROUP_ORDER — rendered after that band's last row,
  // right before the first group divider. -1 means `rows` is empty and they
  // stand alone. Unnumbered by design: the server rows keep their hotkey
  // digits and the keyboard dispatch untouched, and the spacebar (soleAction)
  // can never fire one — they are not server actions.
  const firstDivider = rows.findIndex((r) => r.dividerBefore);
  const firstManeuverBandEnd = firstDivider === -1 ? rows.length - 1 : firstDivider - 1;
  const relocateArmBand = relocateArmRows.length ? (
    <>
      {relocateArmRows.map((r) => (
        <Button
          key={r.label}
          {...BTN}
          bg={r.armed ? "rgba(62, 207, 224, 0.22)" : "rgba(20, 8, 24, 0.65)"}
          border={r.armed ? "1px solid rgba(62, 207, 224, 0.8)" : undefined}
          justifyContent="flex-start"
          whiteSpace="normal"
          height="auto"
          minH={mobile ? TAP_TARGET : "2rem"}
          py="0.4rem"
          textAlign="left"
          onClick={r.onToggle}
        >
          {r.label}
        </Button>
      ))}
    </>
  ) : null;

  const liveChrome = showLiveTurnChrome(view);

  // Key-info band — the one thing a collapsed dock still shows.
  const turnChips = liveChrome && (
    <Flex gap="0.4rem" alignItems="center" flexWrap="wrap">
      {view.phase === "SETUP" ? (
        // Placement is not anyone's turn yet: "OPPONENT'S TURN · turn 0 · 0
        // actions left" read as if the game had skipped the player (mobile step 2).
        <Tag size="sm" bg="whiteAlpha.300" color="brand.parchment">
          SETUP
        </Tag>
      ) : (
        <>
          <Tag
            size="sm"
            bg={myTurn ? "brand.accent" : "whiteAlpha.300"}
            color={myTurn ? "brand.surfaceDim" : "brand.parchment"}
          >
            {activeTurnLabel}
          </Tag>
          <Tag size="sm" bg="whiteAlpha.300" color="brand.parchment">
            turn {view.turnNumber}
          </Tag>
          <Tag size="sm" bg="whiteAlpha.300" color="brand.parchment">
            {/* One string, one text node (#1608): browser translation swaps bare
                text nodes for <font>, so React must never remove or insert one
                beside another (the old "s" node did both, every turn). */}
            {`${view.actionsRemaining} action${view.actionsRemaining === 1 ? "" : "s"} left`}
          </Tag>
        </>
      )}
      {/* The per-seat presence badge + countdown live in ProHud — this chip is
          just the at-a-glance banner (issue #222). */}
      {disconnectedLabel && (
        <Tag size="sm" colorScheme="red">
          {disconnectedLabel}
        </Tag>
      )}
    </Flex>
  );

  const collapseTitle = needsInput
    ? "A decision is waiting — dock stays open"
    : collapsed
    ? "Expand dock"
    : "Collapse dock";

  const titleBar = (
    <Flex
      alignItems="center"
      justifyContent="space-between"
      gap="0.5rem"
      px="0.6rem"
      py="0.35rem"
      borderBottom={collapsed ? "none" : "1px solid rgba(231, 204, 152, 0.14)"}
      onPointerDown={(e) => dragControls.start(e)}
      onDoubleClick={resetPos}
      sx={{ cursor: "grab", touchAction: "none", userSelect: "none" }}
    >
      <Flex alignItems="center" gap="0.35rem" color="rgba(231, 204, 152, 0.6)" minW={0}>
        <TbGripHorizontal size="0.9rem" />
        <Text
          fontSize="0.68rem"
          letterSpacing="0.08em"
          textTransform="uppercase"
          fontWeight={700}
          noOfLines={1}
        >
          Actions
        </Text>
      </Flex>
      <Flex
        as="button"
        type="button"
        aria-label={collapseTitle}
        title={collapseTitle}
        disabled={needsInput}
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onClick={() => update({ collapsed: !layout.collapsed })}
        alignItems="center"
        justifyContent="center"
        w="1.15rem"
        h="1.15rem"
        flexShrink={0}
        borderRadius="0.35rem"
        color="rgba(231, 204, 152, 0.72)"
        opacity={needsInput ? 0.35 : 1}
        cursor={needsInput ? "not-allowed" : "pointer"}
        _hover={needsInput ? undefined : { bg: "rgba(231, 204, 152, 0.16)", color: "brand.primary" }}
        transition="background 0.15s ease, color 0.15s ease"
      >
        {collapsed ? <TbChevronDown size="0.8rem" /> : <TbChevronUp size="0.8rem" />}
      </Flex>
    </Flex>
  );

  // Board hints as STRINGS, so the mobile pill row can carry the same sentence
  // the sheet does without a second wording of it (issue #708). The desktop
  // copy is untouched — these are the exact texts the body already rendered.
  const moveChoiceLine = moveChoiceNames
    ? // "both" was hardcoded when two candidates was the only case. Protocol
      // v28 (SMALL fighters) makes four same-named Larrys reaching one space
      // ordinary, so the count drives the wording. Names arrive pre-badged
      // ("Larry 2") and the matching number is on the board token.
      `${moveChoiceNames.join(" or ")} can ${
        moveChoiceNames.length > 2 ? "all" : "both"
      } move here — click which fighter should move (or tap the space again to cancel)`
    : null;
  const highlightHint =
    !moveChoiceNames && !poseChoiceHint && !stepping && (highlightedCount > 0 || attackTargetCount > 0)
      ? selectedFighterName
        ? stepwiseMoves
          ? `stepping ${selectedFighterName} — click a near gold space to step one at a time, or a far one to move straight there`
          : `showing moves for ${selectedFighterName} — click a gold space (click the fighter again to unselect)`
        : [
            highlightedCount > 0 &&
              `click a gold space to move there (${highlightedCount} option${
                highlightedCount === 1 ? "" : "s"
              })`,
            attackTargetCount > 0 && "click a pulsing enemy to attack",
          ]
            .filter(Boolean)
            .join(" · ")
      : null;
  const boardHintRaw = moveChoiceLine ?? poseChoiceHint ?? highlightHint;
  // Phones say "tap" (mobile step 3); desktop copy is untouched.
  const boardHint = boardHintRaw && mobile ? touchCopy(boardHintRaw) : boardHintRaw;

  // ----- direction B mobile shells (issue #708) ------------------------------
  //
  // The sheet is FORCED open — and cannot be dismissed — for any decision the
  // pill row below cannot itself carry: a prompt, a combat, a walk in progress,
  // the endgame. That is the desktop `needsInput` guard reshaped for a layout
  // where the dock is not permanently on screen; an ordinary "which of these
  // three actions" turn is not forced, because the pill row is showing it.
  // A decided combat no longer holds the phone sheet (mobile polish): its result
  // rides on the pill row while the after-combat effects play out on the board.
  const combatOpen = !!combatPanel && !(mobile && combatSummary);
  const sheetForced = hasPrompt || combatOpen || gameOver || (!!stepping && mobile !== "hud");
  const sheetShown = sheetForced || sheetOpen;

  // Mobile step 1: a forced prompt whose answer is a tap ON the board gets a slim
  // bar instead of the tall sheet — the sheet would cover the very spaces it asks
  // for. "Options" expands the full sheet (skip/decline buttons live there).
  const boardPicks = highlightedCount > 0 || attackTargetCount > 0;
  const boardPickPrompt = hasPrompt && boardPicks && !combatOpen && !gameOver && !stepping && !mobileHandOpen;
  // Expansion belongs to ONE prompt: the next board-pick prompt starts slim again,
  // even when the server replaces prompt A with prompt B in a single update.
  // Keyed on promptKeyOf, not the bare id: the sidekick choice and the mulligan that
  // follows it are both `p0` (issue #1717).
  const promptKey = view.prompt ? promptKeyOf(view.prompt) : "prompt";
  const [expandedPrompt, setExpandedPrompt] = useState<string | null>(null);
  // Issue #1744: the body scrolls a new prompt's options into view once, a strip
  // under it says when options are below its fold, and a click that our own scroll
  // put on an option within the tap latch is swallowed.
  const promptOptions = usePromptOptionsInView(view.prompt ? promptKey : null, {
    latchMs: TAP_LATCH_MS,
    reducedMotion: !!useReducedMotion(),
  });
  // The two shells whose sheet comes and goes (the rail and the desktop dock
  // are always open) share its rules for when it shows.
  const sheetShell = mobile === "portrait" || mobile === "hud";
  // The narrow shells — the rail and the HUD's side sheet — size cards and
  // tiles for a 230px column.
  const narrow = mobile === "rail" || mobile === "hud";
  const boardPickCompact = sheetShell && boardPickPrompt && expandedPrompt !== promptKey;
  // A forced sheet can be put out of the way (player feedback: an after-combat
  // question left the board unreachable with no way to close the sheet). It
  // minimises to the same slim bar a board pick uses, and the bar opens it
  // again — the decision is never lost, it just stops owning the screen.
  //
  // The key names ONE decision, so a minimise never outlives it (#874). A prompt
  // has its own id; a prompt-less combat or walk gets a per-instance identity —
  // the wire has no combat id, and a chained attack follows the first with no
  // un-forced frame between them, so the combat's key counts combats as they
  // start (`isNewCombat`). Idempotent across a double render: the second pass
  // sees the combat it already counted.
  const combatSerial = useRef({ prev: null as PlayerView["combat"], n: 0 });
  if (combatSerial.current.prev !== view.combat) {
    if (isNewCombat(combatSerial.current.prev, view.combat, batchEvents)) combatSerial.current.n += 1;
    combatSerial.current.prev = view.combat;
  }
  const forcedKey =
    (view.prompt ? promptKeyOf(view.prompt) : null) ??
    (combatOpen
      ? `combat:${combatSerial.current.n}`
      : gameOver
        ? "winner"
        : stepping
          ? `stepping:${stepping.instanceKey ?? stepping.fighterName}`
          : "sheet");
  const [minimizedKey, setMinimizedKey] = useState<string | null>(null);
  // A prompt-less combat or walk has a constant key, so the minimise lasts only
  // while that sheet stays forced: once it lets go, the next combat / walk
  // opens in full instead of inheriting a stale "A decision is waiting" (#874).
  useEffect(() => {
    if (!sheetForced) setMinimizedKey(null);
  }, [sheetForced]);
  const forcedMinimized = sheetShell && sheetForced && minimizedKey === forcedKey;
  const compactBar = forcedMinimized || boardPickCompact;
  // An action picked from the optional sheet that lights the board (a maneuver's
  // gold spaces) gets the board back: the open sheet would hide the picks.
  const hadBoardPicks = useRef(boardPicks);
  useEffect(() => {
    if (boardPicks && !hadBoardPicks.current && sheetShell) setSheetOpen(false);
    hadBoardPicks.current = boardPicks;
  }, [boardPicks, sheetShell]);

  // Mobile step 2: the optional portrait sheet leads with Maneuver / Scheme /
  // Attack tiles. A tile with several legal choices narrows the list to them.
  // The landscape rail is always open, so it leads with them whenever nothing is forced.
  const tiles = mobile && !sheetForced ? actionTilesFor(rows.map((r) => r.action)) : [];
  const rowsKey = rows.map((r) => JSON.stringify(r.action)).join("|");
  // Double-tap latch (p2p #840): a thumb-bounce on a one-tap target fires
  // twice before the answering STATE re-renders the dock, and the second send
  // is ILLEGAL_ACTION. The first tap sends; repeats are ignored until a new
  // view / legal set arrives (the STATE landed) or a short grace passes (the
  // server said no, so no STATE is coming). The socket has its own in-flight
  // guard; this keeps the tap from even reaching it.
  const lastTapRef = useRef(0);
  useEffect(() => {
    lastTapRef.current = 0;
  }, [view, rowsKey]);
  const tapOnce = (action: Action) => {
    const now = Date.now();
    if (now - lastTapRef.current < TAP_LATCH_MS) return;
    lastTapRef.current = now;
    onAction(action);
  };
  const [tileFilter, setTileFilter] = useState<TileKind | null>(null);
  useEffect(() => {
    // The rail never closes, so a new set of legal actions is what ends a tile's
    // narrowed list there (the portrait sheet also closes after an action).
    setTileFilter(null);
  }, [sheetShown, rowsKey]);
  // Mobile step 2: card choices as card faces. Picking a card reveals one
  // confirm button per legal action for it (a face-up commit is its own action).
  const cardGroups = mobile && renderCard ? cardChoiceGroups(rows.map((r) => r.action)) : [];
  const cardKey = cardGroups.map((g) => `${g.type}:${g.cards.map((c) => c.card).join(",")}`).join("|");
  const [pickedCard, setPickedCard] = useState<CardInstanceId | null>(null);
  useEffect(() => {
    setPickedCard(null);
  }, [cardKey, sheetShown]);
  // Issue #1738: on a phone, a decision this seat owes during a combat (a prompt
  // such as SOULFIRE or an AFTER effect, or the attack / defense card to commit)
  // comes FIRST in the sheet, above the combat panel. The panel is the context
  // and the options are the question; under the panel the options sat below the
  // sheet's fold on small phones, where only a scroll reached them. Leading with
  // them needs no scroll at all, so nothing ever moves under a finger (#1748).
  // Desktop keeps its order; its dock is tall enough and #1744 scrolls it.
  const myPromptOpen = hasPrompt && !!view.prompt && view.prompt.player === view.you;
  const decisionFirst = !!mobile && combatOpen && (myPromptOpen || cardGroups.length > 0);
  // "Don't defend" is the other answer to the defense-card question, so it lives
  // with the defense cards rather than at the bottom of the list.
  const declineDefense =
    cardGroups.some((g) => g.type === "COMMIT_DEFENSE_CARD")
      ? rows.find((r) => r.action.type === "DECLINE_DEFENSE")?.action ?? null
      : null;
  const cardPickerEl = cardGroups.map((group) => {
    const picked = group.cards.find((c) => c.card === pickedCard) ?? null;
    const decline = group.type === "COMMIT_DEFENSE_CARD" ? declineDefense : null;
    return (
      <Flex key={group.type} data-testid="pro-card-picker" direction="column" gap="0.45rem">
        <Text fontSize="0.72rem" fontWeight={700} letterSpacing="0.08em" textTransform="uppercase" color="brand.accent">
          {group.title}
        </Text>
        <Flex gap="0.5rem" overflowX="auto" pb="0.3rem" sx={{ scrollSnapType: "x mandatory", "::-webkit-scrollbar": { display: "none" } }}>
          {group.cards.map((choice) => {
            const isPicked = choice.card === pickedCard;
            return (
              <Box
                key={choice.card}
                as="button"
                type="button"
                aria-label={`Pick: ${describe(choice.actions[0])}`}
                aria-pressed={isPicked}
                onClick={() => setPickedCard(isPicked ? null : choice.card)}
                // Phones shrink the cards to fit the row before they scroll it
                // (#1738): at 360px three 7.25rem cards ran off the right edge.
                flex={narrow ? "0 0 auto" : "0 1 7.25rem"}
                w={narrow ? "4.75rem" : undefined}
                minW={narrow ? undefined : "5.5rem"}
                borderRadius="0.55rem"
                outline={isPicked ? "3px solid" : "1px solid"}
                outlineColor={isPicked ? "brand.accent" : "rgba(250, 235, 215, 0.2)"}
                outlineOffset="2px"
                transform={isPicked ? "translateY(-4px)" : undefined}
                transition="transform 0.12s ease"
                // A press-and-hold reads the card large; stop iOS from offering
                // to save the art or select text instead.
                userSelect="none"
                sx={{ aspectRatio: "63 / 88", scrollSnapAlign: "center", WebkitTouchCallout: "none" }}
              >
                {renderCard?.(choice.card)}
              </Box>
            );
          })}
        </Flex>
        {/* Sticky, so the confirm stays on screen when the combat panel above
            pushes the picker past the fold of the scrolling sheet. */}
        <Flex
          direction="column"
          gap="0.35rem"
          // The short landscape rail has no room to pin it over the cards, and a
          // picker that leads the sheet (#1738) has nothing above it to scroll past.
          position={narrow || decisionFirst ? "static" : "sticky"}
          bottom={0}
          // Above the lifted (transformed) picked card, and opaque, so the card
          // scrolling under it never shows through the buttons.
          zIndex={3}
          py="0.35rem"
          bg={decisionFirst ? undefined : "#26142b"}
          boxShadow={decisionFirst ? undefined : "0 -8px 12px -6px rgba(12, 4, 16, 0.8)"}
          // The sheet keeps bottom padding for the controls row, and sticky
          // stops above it: cover that strip too, or the cards scroll through
          // underneath the buttons.
          _after={
            mobile === "portrait" && !decisionFirst
              ? { content: '""', position: "absolute", top: "100%", left: 0, right: 0, h: "4rem", bg: "#26142b" }
              : undefined
          }
        >
          {picked ? (
            <Flex direction="column" gap="0.35rem">
              {picked.actions.map((action, i) => (
                <Button
                  key={i}
                  minH={TAP_TARGET}
                  whiteSpace="normal"
                  h="auto"
                  py="0.5rem"
                  bg={i === 0 ? "brand.accent" : "rgba(20, 8, 24, 0.65)"}
                  color={i === 0 ? "brand.surfaceDim" : "brand.parchment"}
                  border={i === 0 ? undefined : "1px solid rgba(250, 235, 215, 0.3)"}
                  _hover={{ opacity: 0.92 }}
                  onClick={() => tapOnce(action)}
                >
                  {describe(action)}
                </Button>
              ))}
            </Flex>
          ) : (
            mobile === "portrait" && (
              <Text fontSize="0.75rem" color="brand.parchment" opacity={0.7}>
                Tap a card to choose it · hold to read it
              </Text>
            )
          )}
          {decline && (
            <Button
              minH={TAP_TARGET}
              variant="outline"
              color="brand.parchment"
              borderColor="rgba(250, 235, 215, 0.35)"
              _hover={{ bg: "rgba(20, 8, 24, 0.65)" }}
              onClick={() => tapOnce(decline)}
            >
              {describe(decline)}
            </Button>
          )}
        </Flex>
      </Flex>
    );
  });

  const tileSubline = (tile: ActionTile) => {
    const n = tile.actions.length;
    if (n === 0) return "Not available";
    if (tile.kind === "maneuver") return "Draw a card, then move";
    if (tile.kind === "attack") return n === 1 ? describe(tile.actions[0]) : `${n} targets`;
    return n === 1 ? describe(tile.actions[0]) : `${n} cards`;
  };
  const TILE_META: Record<TileKind, { label: string; icon: ReactNode }> = {
    maneuver: { label: "Maneuver", icon: <TbWalk size="1.5rem" /> },
    scheme: { label: "Scheme", icon: <TbCards size="1.5rem" /> },
    attack: { label: "Attack", icon: <TbSwords size="1.5rem" /> },
  };
  const railTiles = narrow;
  // A free hero ability (v41, p2p #1693) is a button of its own, never a row
  // in the plain list and never an action tile: it costs no action. `press`
  // differs by shell only in the phone's double-tap latch.
  const abilityButton = (
    a: Extract<Action, { type: "USE_ABILITY" }>,
    opts: {
      hotkey?: number | null;
      stretch?: boolean;
      floating?: boolean;
      press: (action: Action) => void;
    }
  ) => (
    <AbilityButton
      key={a.ability}
      label={describe(a)}
      ability={a.ability}
      card={a.card && abilityCard ? abilityCard(a.card) : null}
      hotkey={opts.hotkey}
      stretch={opts.stretch}
      floating={opts.floating}
      minH={mobile ? TAP_TARGET : "2rem"}
      onPress={() => opts.press(a)}
    />
  );
  // On the phone they stand directly under the three tiles, in one strip.
  const tileAbilities = tiles.length > 0 ? abilityActionsOf(rows.map((r) => r.action)) : [];
  const tilesEl =
    tiles.length > 0 &&
    (tileFilter ? (
      <Button
        size="sm"
        variant="ghost"
        alignSelf="flex-start"
        color="brand.parchment"
        leftIcon={<TbChevronLeft />}
        minH={TAP_TARGET}
        onClick={() => setTileFilter(null)}
      >
        All actions
      </Button>
    ) : (
      // Three across in both layouts; the short landscape rail drops the
      // subline so the tiles stay one compact row above the fold.
      <>
      <Flex data-testid="pro-action-tiles" gap={railTiles ? "0.3rem" : "0.5rem"}>
        {tiles.map((tile) => {
          const available = tile.actions.length > 0;
          const lead = tile.kind === "maneuver" && available;
          return (
            <Button
              key={tile.kind}
              flex="1 1 0"
              minW={0}
              h="auto"
              minH={railTiles ? "3.4rem" : "6rem"}
              py={railTiles ? "0.35rem" : "0.6rem"}
              px={railTiles ? "0.2rem" : "0.4rem"}
              display="flex"
              flexDirection="column"
              gap={railTiles ? "0.15rem" : "0.3rem"}
              whiteSpace="normal"
              borderRadius="0.8rem"
              border={lead ? "2px solid" : "1px solid"}
              borderColor={lead ? "brand.accent" : "rgba(250, 235, 215, 0.22)"}
              bg={lead ? "rgba(224, 168, 46, 0.14)" : "rgba(20, 8, 24, 0.55)"}
              color="brand.parchment"
              _hover={{ bg: "rgba(224, 168, 46, 0.2)" }}
              isDisabled={!available}
              onClick={() =>
                tile.actions.length === 1 ? tapOnce(tile.actions[0]) : setTileFilter(tile.kind)
              }
            >
              <Box as="span" color={available ? "brand.accent" : "inherit"}>
                {TILE_META[tile.kind].icon}
              </Box>
              <Text as="span" fontWeight={700} fontSize={railTiles ? "0.72rem" : "0.9rem"}>
                {TILE_META[tile.kind].label}
              </Text>
              {railTiles ? (
                // Kept for screen readers and tests; the narrow rail has no room.
                <Text as="span" srOnly>
                  {tileSubline(tile)}
                </Text>
              ) : (
                <Text as="span" fontWeight={400} fontSize="0.68rem" opacity={0.75} noOfLines={2}>
                  {tileSubline(tile)}
                </Text>
              )}
            </Button>
          );
        })}
      </Flex>
      {tileAbilities.length > 0 && (
        <Flex data-testid="pro-ability-tiles" gap={railTiles ? "0.3rem" : "0.5rem"} flexWrap="wrap">
          {tileAbilities.map((a) => abilityButton(a, { stretch: true, press: tapOnce }))}
        </Flex>
      )}
      </>
    ));
  // The HUD's side sheet counts too: the page makes room for it (fit, fan).
  const portraitSheetShown =
    (mobile === "portrait" && sheetShown) || (mobile === "hud" && sheetShown && !compactBar);
  useEffect(() => {
    onMobileSheetShown?.(portraitSheetShown);
    // `onMobileSheetShown` is a fresh closure each render; the boolean is the
    // only thing worth reacting to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portraitSheetShown]);

  // The mobile sheet's grab bar: the turn chips (so the sheet answers "whose
  // turn, how many actions left" the moment it opens) and a close affordance
  // that is disabled while the sheet is forced.
  const mobileBar = (
    <Flex
      as="button"
      type="button"
      aria-label={sheetForced ? "Minimize — the decision waits on a slim bar" : "Close actions"}
      aria-expanded
      onClick={() => (sheetForced ? setMinimizedKey(forcedKey) : setSheetOpen(false))}
      alignItems="center"
      justifyContent="space-between"
      gap="0.5rem"
      w="100%"
      minH={TAP_TARGET}
      px="0.75rem"
      py="0.4rem"
      textAlign="left"
      borderBottom="1px solid rgba(231, 204, 152, 0.14)"
      cursor="pointer"
      sx={{ userSelect: "none" }}
    >
      <Box minW={0} flex="1">
        {/* `turnChips` is `false` outside live turn chrome (replay/pre-game), so
            fall back with `||`, not `??`. */}
        {turnChips || (
          <Text
            fontSize="0.68rem"
            letterSpacing="0.08em"
            textTransform="uppercase"
            fontWeight={700}
            color="rgba(231, 204, 152, 0.6)"
          >
            Actions
          </Text>
        )}
      </Box>
      <Flex
        alignItems="center"
        gap="0.3rem"
        flexShrink={0}
        color="rgba(231, 204, 152, 0.72)"
      >
        <Text fontSize="0.68rem" fontWeight={700} letterSpacing="0.04em" whiteSpace="nowrap">
          {sheetForced ? "Minimize" : "Close"}
        </Text>
        <TbChevronDown size="0.9rem" />
      </Flex>
    </Flex>
  );

  // The post-game panel (p2p #1397) — the result, the end reason, the matchup
  // with final HP, who you played, and the SAME endgame actions under the
  // same conditions as the winner block it replaced: the tournament's
  // `endAction` first, else the rematch offer panel vs humans, else the
  // one-tap `rematchHref` vs bots; the local replay link and Copy share link
  // only when their caller wired them.
  const postGamePanel = (layout: "panel" | "sheet") => (
    <ProPostGame
      view={view}
      layout={layout}
      compact={narrow}
      {...postGame}
      endNote={endNote}
      endAction={endAction}
      rematchHref={rematchHref}
      rematchNegotiation={rematchNegotiation}
      replayHref={replayHref}
      onCopyShareLink={onCopyShareLink}
      shareLinkBusy={shareLinkBusy}
    />
  );

  // The body's middle blocks, as [key, node] so they can be laid out in either
  // order (see `decisionFirst`) without remounting.
  const combatNode: [string, ReactNode] = [
    "combat",
    // A decided combat shrinks to its result line on phones, so an after-combat
    // question sits right under it instead of below the fold.
    mobile && combatSummary && combatPanel ? (
      <Text data-testid="pro-combat-summary" fontSize="0.9rem" fontWeight={700} color="brand.parchment">
        {combatSummary}
      </Text>
    ) : (
      combatPanel
    ),
  ];
  const promptNode: [string, ReactNode] = ["prompt", promptPanel];
  const tilesNode: [string, ReactNode] = ["tiles", tilesEl];
  const pickerNode: [string, ReactNode] = ["picker", cardPickerEl];

  const bodyScroll = (
    <Flex
      ref={promptOptions.scrollRef}
      data-testid="pro-dock-scroll"
      onClickCapture={promptOptions.onClickCapture}
      // Focus lands here when the keyboard-activated cue goes away (#1744).
      tabIndex={-1}
      _focus={{ outline: "none" }}
      minH={0}
      direction="column"
      gap="0.6rem"
      px="0.6rem"
      pt="0.55rem"
      pb="0.6rem"
      overflowY="auto"
      sx={{ "::-webkit-scrollbar": { display: "none" } }}
    >
      {/* Incremental stepping controls (issue #285; effect moves #654): shown while
          a local hop-by-hop preview is in flight. The commit button sends the
          accumulated path as ONE message — a MOVE_FIGHTER for a maneuver, a
          RESPOND_PROMPT{optionId, path} for a card/scheme move — and auto-commits
          when 0 moves are left; "Cancel" resets the ghost to the origin — nothing
          was sent, so the cancel is free. Addresses the awkward prompt in #169. */}
      {stepping && (
        <Flex
          direction="column"
          gap="0.4rem"
          bg="rgba(0,0,0,0.55)"
          border="1px solid"
          borderColor="brand.accent"
          borderRadius="0.5rem"
          p="0.6rem"
        >
          <Text fontSize="0.8rem" color="brand.accent" fontWeight={700}>
            {`stepping ${stepping.fighterName} — ${stepping.movesLeft} move${stepping.movesLeft === 1 ? "" : "s"} left`}
          </Text>
          <Text fontSize="0.7rem" color="brand.parchment" opacity={0.85}>
            click a gold space to step (moving back counts too), or:
          </Text>
          <Flex gap="0.4rem">
            <Button
              size="sm"
              flex={1}
              colorScheme="yellow"
              isDisabled={!stepping.canEnd}
              onClick={stepping.onEnd}
            >
              {stepping.commitLabel ?? "End move here"}
            </Button>
            <Button size="sm" flex={1} variant="outline" color="brand.parchment" onClick={stepping.onCancel}>
              Cancel
            </Button>
          </Flex>
        </Flex>
      )}
      {/* On mobile the chips ride in the sheet's bar, where they stay readable
          when it is collapsed — rendering them again here would just repeat. */}
      {!mobile && turnChips}
      {moveChoiceLine && (
        <Text fontSize="0.8rem" color="#C4B5FD" fontWeight="bold" textShadow="0 1px 3px rgba(0,0,0,0.6)">
          {mobile ? touchCopy(moveChoiceLine) : moveChoiceLine}
        </Text>
      )}
      {poseChoiceHint && (
        <Text fontSize="0.8rem" color="#C4B5FD" fontWeight="bold" textShadow="0 1px 3px rgba(0,0,0,0.6)">
          {mobile ? touchCopy(poseChoiceHint) : poseChoiceHint}
        </Text>
      )}
      {highlightHint && (
        <Text fontSize="0.8rem" color="brand.accent" textShadow="0 1px 3px rgba(0,0,0,0.6)">
          {mobile ? touchCopy(highlightHint) : highlightHint}
        </Text>
      )}
      {boostHint && !cardGroups.some((g) => g.type === "BOOST_MOVE") && (
        <Text fontSize="0.75rem" color="brand.parchment" opacity={0.85} textShadow="0 1px 3px rgba(0,0,0,0.6)">
          {boostHint}
        </Text>
      )}
      {relocateHint && (
        <Text fontSize="0.75rem" color="brand.parchment" opacity={0.85} textShadow="0 1px 3px rgba(0,0,0,0.6)">
          {relocateHint}
        </Text>
      )}
      {/* Keyed, so a switch between the two orders MOVES these blocks instead
          of remounting them: the combat panel keeps its beats and a prompt its
          half-made picks (#1738). */}
      {(decisionFirst
        ? myPromptOpen
          ? [promptNode, pickerNode, combatNode, tilesNode]
          : // only the picker is ours: an opponent's "deciding…" stays below
            [pickerNode, combatNode, promptNode, tilesNode]
        : [combatNode, promptNode, tilesNode, pickerNode]
      ).map(([key, node]) => (
        <Fragment key={key}>{node}</Fragment>
      ))}
      <Flex direction="column" gap="0.4rem">
        {/* The synthetic relocate-arm rows (see prop doc): they close the FIRST
            band — the maneuver band, per GROUP_ORDER — so they render right under
            "End maneuver", above the divider into boosts/attacks. When `rows`
            is somehow empty they still render (alone; the spacebar never fires
            them — they are not server actions). */}
        {relocateArmBand && firstManeuverBandEnd === -1 && relocateArmBand}
        {rows.map(({ action: a, hotkey, dividerBefore }, i) => {
          // Rows a tile already stands for stay out of the list (or, with a tile
          // opened, everything but that tile's rows) — the relocate band keeps
          // its slot either way.
          const kind = tileKindOf(a);
          // …and so do the free abilities, which stand under the tiles there.
          const hiddenByTiles =
            tiles.length > 0 && (tileFilter ? kind !== tileFilter : kind !== null || a.type === "USE_ABILITY");
          const hiddenByCards = cardGroups.length > 0 && (isCardChoice(a) || a === declineDefense);
          if (hiddenByTiles || hiddenByCards)
            return <Fragment key={i}>{relocateArmBand && i === firstManeuverBandEnd && relocateArmBand}</Fragment>;
          return (
            <Fragment key={i}>
              {/* Group divider (issue #514): a hairline between bands — maneuver,
                  combat, schemes — so the eye lands on the right family of rows
                  instead of scanning one undifferentiated stack. */}
              {dividerBefore && <Box h="1px" bg="rgba(231, 204, 152, 0.16)" mx="0.15rem" my="0.1rem" />}
              {a.type === "USE_ABILITY" ? (
                abilityButton(a, { hotkey, press: onAction })
              ) : (
              <Button
                {...BTN}
                bg="rgba(20, 8, 24, 0.65)"
                justifyContent="flex-start"
                whiteSpace="normal"
                height="auto"
                minH={mobile ? TAP_TARGET : "2rem"}
                py="0.4rem"
                textAlign="left"
                onClick={() => onAction(a)}
              >
                <Flex as="span" align="center" gap="0.4rem" flexWrap="wrap">
                  {/* Number hotkey (issue #514): the digit that fires this row, in
                      rendered order. Only present with 2+ rows — the 1-row case is
                      the spacebar's (#353), whose chip renders on the right below. */}
                  {hotkey != null && (
                    <Kbd
                      flexShrink={0}
                      bg="rgba(255,255,255,0.08)"
                      borderColor="rgba(255,255,255,0.25)"
                      color="brand.parchment"
                      fontSize="0.68rem"
                      px="0.35rem"
                    >
                      {hotkey}
                    </Kbd>
                  )}
                  {/* Scheme-item use (v17): a leading yellow lightning glyph marks
                      this as a BOARD item action, visually distinct from a hand
                      scheme card. The item's label rides in the describe() text. */}
                  {a.type === "USE_SCHEME_ITEM" && (
                    <Box as="span" display="inline-flex" boxSize="1.1rem" flexShrink={0}>
                      <ItemGlyph kind="scheme" fill="#E4B106" />
                    </Box>
                  )}
                  {/* Attack rows show WHO hits WHOM in the board's own token art
                      (issue #514), so picking the right attacker is a glance rather
                      than a name-match. The text label stays — the faces annotate it. */}
                  {a.type === "DECLARE_ATTACK" && fighterFace && (
                    <Flex as="span" align="center" gap="0.15rem" flexShrink={0}>
                      <DockTokenFace face={fighterFace(a.attacker)} badge={attackerBadge[a.attacker]} />
                      <Box as="span" color="#E36B6B" display="inline-flex">
                        <TbArrowNarrowRight size="0.95rem" />
                      </Box>
                      <DockTokenFace face={fighterFace(a.target)} />
                    </Flex>
                  )}
                  {/* USE_SCHEME_ITEM carries the item's whole effect sentence in its
                      label (p2p #731) — one line, ellipsized when narrow, with the
                      full text kept in the native title so it stays reachable. */}
                  {a.type === "USE_SCHEME_ITEM" ? (
                    <Text as="span" noOfLines={1} title={describe(a)}>
                      {describe(a)}
                    </Text>
                  ) : (
                    <Text as="span">{describe(a)}</Text>
                  )}
                  {isExtendedReach(a) && (
                    <Tooltip label={LARGE_FIGHTER_BLURB} hasArrow placement="top" openDelay={150}>
                      <Tag
                        size="sm"
                        bg="brand.accent"
                        color="brand.surfaceDim"
                        fontWeight={700}
                        letterSpacing="0.01em"
                        flexShrink={0}
                      >
                        {LARGE_REACH_CHIP}
                      </Tag>
                    </Tooltip>
                  )}
                  {/* Bought attack range (issue #668). Same slot and shape as the
                      large-reach chip above — both explain a reach the row's text
                      cannot — but in the board's Broadcast violet, and carrying a
                      PRICE: the engine deducts it the moment this row is clicked. */}
                  {(() => {
                    const bought = rangePurchaseChip?.(a) ?? null;
                    return bought ? (
                      <Tooltip label={bought.blurb} hasArrow placement="top" openDelay={150}>
                        <Tag size="sm" bg="#C58BE8" color="#241033" fontWeight={700} flexShrink={0}>
                          {bought.chip}
                        </Tag>
                      </Tooltip>
                    ) : null;
                  })()}
                  {/* Sole-option shortcut hint (issue #353): only the lone eligible
                      dock action carries it, and pressing space fires this action. */}
                  {a === soleAction && (
                    <Kbd
                      ml="auto"
                      flexShrink={0}
                      bg="rgba(255,255,255,0.08)"
                      borderColor="rgba(255,255,255,0.25)"
                      color="brand.parchment"
                      fontSize="0.7rem"
                    >
                      space
                    </Kbd>
                  )}
                </Flex>
              </Button>
              )}
              {/* The relocate-arm rows close the maneuver band (see the consts
                  above) — after the band's last row, before the first divider. */}
              {relocateArmBand && i === firstManeuverBandEnd && relocateArmBand}
            </Fragment>
          );
        })}
        {!seatOwesDecision(view, legalActionCount) && !hasPrompt && liveChrome && (
          <Text opacity={0.7} fontSize="0.9rem" color="brand.parchment">
            {iAmSpectating
              ? iForfeited
                ? "You forfeited — spectating."
                : "You've been eliminated — spectating."
              : multiplayerView
              ? "waiting on another player…"
              : "waiting on opponent…"}
          </Text>
        )}
      </Flex>
      {/* The endgame, stacked for the sheet shells (p2p #1397): the desktop
          dock swaps itself for the wide centred panel below instead. */}
      {gameOver && mobile && postGamePanel("sheet")}
      {/* Undo — request to rewind our last action, pending opponent consent
          (issue #154). Shown only while live and only when the server says we
          have an eligible last action (view.canUndo); disabled while a request
          is already in flight. The rewind itself is server-side — we just ask. */}
      {view.phase === "PLAY" && !view.winner && view.canUndo && (
        <Button
          size="sm"
          mt="0.4rem"
          colorScheme="yellow"
          variant="outline"
          isDisabled={undoPending}
          onClick={guardedUndo}
        >
          {undoPending ? "Undo requested…" : "Undo last action"}
        </Button>
      )}
      {/* Forfeit — rendered whenever the engine offers FORFEIT to this seat
          (`canForfeit`, issue #140 + unbrewed-engine #117). No seat-count or
          seat-id gate: duel and multiplayer alike surface it via the same
          legal-action check, so it appears on your own clock and vanishes
          once you're eliminated. Destructive, so it's red and confirm-gated;
          the phase/winner gates stay as belt-and-suspenders. */}
      {/* Phones reach Forfeit through the ⋮ game menu instead (mobile step 2):
          next to the turn's actions it was one mistap from a lost game. */}
      {!mobile && view.phase === "PLAY" && !view.winner && canForfeit && (
        <Button size="sm" mt="0.4rem" colorScheme="red" variant="outline" onClick={onForfeit}>
          Forfeit
        </Button>
      )}
      {/* Issue #1747: keeps the scroll range (no clamp, no jump) when the cue strip
          goes away at the end of it. mt cancels the flex gap this item adds. */}
      {promptOptions.bottomPad > 0 && (
        <Box data-testid="pro-dock-scroll-pad" aria-hidden flexShrink={0} h={`${promptOptions.bottomPad}px`} mt="-0.6rem" />
      )}
    </Flex>
  );

  // Issue #1744: the scroll area plus, while options are below its fold, a strip of
  // its own UNDER it (never over it: it can never cover an option or pass a click
  // to one). Always wrapped, so the scroll element never remounts as the strip
  // comes and goes.
  const body = (
    <Flex direction="column" minH={0}>
      {bodyScroll}
      {promptOptions.cue.shown && (
        <Flex
          ref={promptOptions.cue.stripRef}
          data-testid="pro-prompt-more-options-strip"
          flexShrink={0}
          justify="center"
          gap="0.5rem"
          py="0.3rem"
          borderTop="1px solid rgba(231, 204, 152, 0.25)"
          boxShadow="0 -10px 14px -10px rgba(12, 4, 16, 0.85)"
        >
          {/* Options above the fold (issue #1747): after the cue's own scroll the
              first options sit above the visible top. Same strip, so the content
              above it never shifts when this appears. */}
          {promptOptions.cue.showUp && (
            <Button
              data-testid="pro-prompt-options-above"
              aria-label="Show the options above"
              size="xs"
              borderRadius="999px"
              bg="brand.accent"
              color="brand.surfaceDim"
              _hover={{ filter: "brightness(1.1)" }}
              rightIcon={<TbChevronUp />}
              onClick={promptOptions.cue.onActivateUp}
            >
              {promptOptions.cue.showDown ? "Above" : "More options"}
            </Button>
          )}
          {promptOptions.cue.showDown && (
            <Button
              data-testid="pro-prompt-more-options"
              aria-label="Show more options below"
              size="xs"
              borderRadius="999px"
              bg="brand.accent"
              color="brand.surfaceDim"
              _hover={{ filter: "brightness(1.1)" }}
              rightIcon={<TbChevronDown />}
              onClick={promptOptions.cue.onActivate}
            >
              {promptOptions.cue.showUp ? "Below" : "More options"}
            </Button>
          )}
        </Flex>
      )}
    </Flex>
  );

  // ----- rail (landscape): always open, inline, positioned by the caller -----
  if (mobile === "rail")
    return (
      <Flex direction="column" minH={0} flex="1 1 auto" overflow="hidden">
        <Box px="0.15rem" pb="0.4rem" flexShrink={0}>
          {turnChips}
        </Box>
        {body}
      </Flex>
    );

  // The one action the pill row (portrait) or the big hexagon (hud) promotes:
  // the spacebar's sole action when the engine offers exactly one, otherwise
  // the first row in the dock's own order (maneuver leads that order, which is
  // what a player reaches for).
  const primary = soleAction ?? rows[0]?.action ?? null;
  // Free abilities (v41) ride the collapsed phone pill row beside the primary
  // action (issue #1707): the author should not have to open the sheet to find
  // POMNI's Reward buttons. Each one shown there is no longer "more", so the
  // count drops by exactly those (the primary, if it is itself an ability, is
  // already counted out once). Only the portrait pill row does this: the rail is
  // always open and the HUD keeps its own hexagons.
  const primaryKey = primary ? JSON.stringify(primary) : null;
  const pillAbilities =
    mobile === "portrait"
      ? abilityActionsOf(rows.map((r) => r.action)).filter((a) => JSON.stringify(a) !== primaryKey)
      : [];
  const extra = Math.max(rows.length - (primary ? 1 : 0), 0);
  const extraOnPill = Math.max(extra - pillAbilities.length, 0);

  // ----- hud (tabletop, landscape): banner + hexagons, sheet only on demand ---
  if (mobile === "hud") {
    const hudSheetShown = sheetShown && !compactBar;
    const controls = tableHudControls(
      {
        stepping: stepping ? { canEnd: stepping.canEnd, commitLabel: stepping.commitLabel } : null,
        sheetShown: hudSheetShown,
        compact: forcedMinimized ? "minimized" : boardPickCompact ? "board-pick" : null,
        primary,
        extra,
        canUndo: view.phase === "PLAY" && !view.winner && !!view.canUndo,
        undoPending,
      },
      describe
    );
    const onControl = (id: HexId) => {
      if (id === "primary" && primary) tapOnce(primary);
      else if (id === "more") setSheetOpen(true);
      else if (id === "undo") guardedUndo();
      else if (id === "end-move") stepping?.onEnd();
      else if (id === "cancel-move") stepping?.onCancel();
      else if (id === "open-sheet") {
        setMinimizedKey(null);
        setExpandedPrompt(promptKey);
      }
    };
    const mine = myTurn && view.phase !== "SETUP";
    const banner = tableHudBanner({
      hint: boardPickHint ?? boardHint,
      combatSummary,
      stepping: stepping ? { fighterName: stepping.fighterName, movesLeft: stepping.movesLeft } : null,
      turn: liveChrome
        ? {
            mine,
            pips: mine ? Math.max(view.actionsRemaining, 0) : 0,
            label: view.phase === "SETUP" ? "Setup" : mine ? "Your turn" : activeTurnLabel,
          }
        : null,
    });
    return (
      <TableHudDock
        banner={banner}
        controls={controls}
        primaryTitle={primary ? describe(primary) : undefined}
        sheet={
          hudSheetShown ? (
            <>
              {mobileBar}
              {body}
            </>
          ) : null
        }
        onControl={onControl}
      />
    );
  }

  // ----- portrait: pill row at rest, sheet over a scrim when it is needed ----
  if (mobile === "portrait") {
    // Ending a move is never the thing to reach for first (mobile step 2): it
    // stays on the pill row, but as an outline pill, not the gold one.
    const primaryIsFinish = primary?.type === "END_MANEUVER";

    if (compactBar)
      return (
        <Flex
          ref={mobileSheetRef}
          data-testid="pro-mobile-pickbar"
          position="fixed"
          left={0}
          right={0}
          bottom={0}
          zIndex={2}
          px="0.75rem"
          pointerEvents="none"
          // Same reserved room as the full sheet: the log / hand / overflow row
          // floats in it, and the page measures this element to fit the board.
          sx={{
            paddingBottom: mobileHandPeekHidden
              ? "calc(4rem + env(safe-area-inset-bottom, 0px))"
              : "calc(7rem + env(safe-area-inset-bottom, 0px))",
          }}
        >
          <Flex
            flex="1"
            alignItems="center"
            gap="0.6rem"
            px="0.85rem"
            py="0.5rem"
            borderRadius="0.9rem"
            border="2px solid"
            borderColor="brand.accent"
            boxShadow="0 -6px 20px rgba(12, 4, 16, 0.5)"
            bg="linear-gradient(180deg, rgba(58, 33, 64, 0.97), rgba(38, 20, 43, 0.99))"
            pointerEvents="auto"
          >
            <Text flex="1" minW={0} fontSize="0.85rem" fontWeight={600} color="brand.accent" noOfLines={2}>
              {boardPickHint ?? boardHint ?? (forcedMinimized ? "A decision is waiting" : "Choose on the board")}
            </Text>
            <Button
              minH={TAP_TARGET}
              px="0.9rem"
              flexShrink={0}
              borderRadius="999px"
              bg="rgba(44, 24, 49, 0.9)"
              color="brand.parchment"
              border="1px solid rgba(250, 235, 215, 0.3)"
              fontSize="0.8rem"
              fontWeight={500}
              _hover={{ bg: "rgba(20, 8, 24, 0.95)" }}
              onClick={() => {
                setMinimizedKey(null);
                setExpandedPrompt(promptKey);
              }}
            >
              {forcedMinimized ? "Open" : "Options"}
            </Button>
          </Flex>
        </Flex>
      );

    if (!sheetShown)
      return (
        <Flex
          data-testid="pro-mobile-pills"
          direction="column"
          alignItems="center"
          gap="0.4rem"
          pointerEvents="none"
        >
          {boardHint && (
            <Text
              maxW="20rem"
              px="0.7rem"
              py="0.25rem"
              borderRadius="999px"
              bg="rgba(20, 8, 24, 0.72)"
              color="brand.accent"
              fontSize="0.72rem"
              textAlign="center"
              noOfLines={2}
              pointerEvents="none"
            >
              {boardHint}
            </Text>
          )}
          {!boardHint && combatSummary && (
            <Text
              px="0.8rem"
              py="0.3rem"
              borderRadius="999px"
              bg="rgba(20, 8, 24, 0.85)"
              color="brand.parchment"
              fontSize="0.8rem"
              fontWeight={700}
              pointerEvents="none"
            >
              {combatSummary}
            </Text>
          )}
          {pillAbilities.length > 0 && (
            <Flex
              data-testid="pro-pill-abilities"
              alignItems="center"
              justifyContent="center"
              flexWrap="wrap"
              gap="0.5rem"
              maxW="100%"
              px="0.5rem"
            >
              {pillAbilities.map((a) => abilityButton(a, { stretch: true, floating: true, press: tapOnce }))}
            </Flex>
          )}
          <Flex alignItems="center" justifyContent="center" gap="0.5rem" maxW="100%" px="0.5rem">
            {primary ? (
              <Button
                data-testid="pro-mobile-primary"
                data-emphasis={primaryIsFinish ? "secondary" : "primary"}
                minH="3rem"
                px="1.25rem"
                borderRadius="999px"
                bg={primaryIsFinish ? "rgba(44, 24, 49, 0.92)" : "brand.accent"}
                color={primaryIsFinish ? "brand.accent" : "brand.surfaceDim"}
                border={primaryIsFinish ? "2px solid" : undefined}
                borderColor={primaryIsFinish ? "brand.accent" : undefined}
                fontWeight={700}
                fontSize="0.95rem"
                boxShadow="0 6px 20px rgba(12,4,16,0.5)"
                _hover={{ bg: primaryIsFinish ? "rgba(20, 8, 24, 0.95)" : "brand.accent" }}
                _active={{ bg: primaryIsFinish ? "rgba(20, 8, 24, 0.95)" : "brand.accentDeep" }}
                maxW="15rem"
                overflow="hidden"
                pointerEvents="auto"
                onClick={() => onAction(primary)}
                // the pill truncates; the native title keeps whatever got cut
                // (e.g. a scheme item's effect sentence, p2p #731) reachable
                title={describe(primary)}
              >
                <Text as="span" noOfLines={1}>
                  {describe(primary)}
                </Text>
              </Button>
            ) : (
              // Whose turn it is lives in the turn strip under the chips now
              // (mobile step 2); only the spectating state still needs saying here.
              liveChrome && iAmSpectating && (
                <Flex
                  alignItems="center"
                  minH="2.75rem"
                  px="1rem"
                  borderRadius="999px"
                  bg="rgba(44, 24, 49, 0.9)"
                  border="1px solid rgba(250, 235, 215, 0.3)"
                  color="brand.parchment"
                  fontSize="0.8rem"
                  pointerEvents="none"
                >
                  {iForfeited ? "You forfeited — spectating." : "Eliminated — spectating."}
                </Flex>
              )
            )}
            <Button
              data-testid="pro-mobile-more"
              minH="3rem"
              px="1rem"
              borderRadius="999px"
              bg="rgba(44, 24, 49, 0.9)"
              color="brand.parchment"
              border="1px solid rgba(250, 235, 215, 0.3)"
              fontSize="0.8rem"
              fontWeight={500}
              _hover={{ bg: "rgba(20, 8, 24, 0.95)" }}
              pointerEvents="auto"
              onClick={() => setSheetOpen(true)}
            >
              {extraOnPill > 0 ? `${extraOnPill} more…` : "Details"}
            </Button>
          </Flex>
        </Flex>
      );

    return (
      <>
        {/* Scrim. Dismissible only when the sheet was opened by choice — a
            forced decision has nowhere to dismiss TO. */}
        {/* Scrim — ONLY for a sheet the player opened by choice, because its
            only job is "tap away to dismiss".
        
            A FORCED sheet must not have one: half the prompts it carries say
            "click a gold space on the board", and a full-viewport
            `pointer-events: auto` layer over the board silently eats every one
            of those taps (the sheet's own dismiss is disabled while forced, so
            the scrim was pure obstruction). This is the mobile shape of the
            desktop rule that a prompt owns the board.
        
            The z values in this branch are LOCAL to the mobile control
            container the page pins at z 160 — inside it the order runs scrim,
            sheet, then the log/hand/overflow row, so nothing the player needs
            ends up underneath the sheet. */}
        {!mobileHandOpen && !sheetForced && (
          <Box
            data-testid="pro-mobile-sheet-scrim"
            position="fixed"
            inset={0}
            zIndex={1}
            bg="rgba(12, 4, 16, 0.5)"
            pointerEvents="auto"
            onClick={() => setSheetOpen(false)}
          />
        )}
        <Flex
          ref={mobileSheetRef}
          data-testid="pro-mobile-sheet"
          position="fixed"
          left={0}
          right={0}
          bottom={mobileHandOpen ? "62svh" : 0}
          // Above the hand drawer's scrim when it is lifted, so the question is
          // legible over the cards it is asking about.
          zIndex={mobileHandOpen ? 4 : 2}
          direction="column"
          minH={0}
          // `svh`, never `vh`: the mobile URL bar makes `vh` taller than the
          // visible viewport, which is what used to cut the bottom off a
          // combat panel.
          maxH={mobileHandOpen ? "34svh" : mobileHandPeekHidden ? "80svh" : "72svh"}
          borderTopRadius="1.1rem"
          overflow="hidden"
          borderTop="2px solid"
          borderColor="brand.accent"
          boxShadow="0 -8px 24px rgba(12, 4, 16, 0.55)"
          bg="linear-gradient(180deg, rgba(58, 33, 64, 0.97), rgba(38, 20, 43, 0.99))"
          pointerEvents="auto"
          sx={{
            // Room for the log / hand / overflow row that floats above this
            // sheet, so the last action row is never tucked under it.
            paddingBottom: mobileHandOpen
              ? undefined
              : mobileHandPeekHidden
                ? "calc(4rem + env(safe-area-inset-bottom, 0px))"
                : "calc(7rem + env(safe-area-inset-bottom, 0px))",
          }}
        >
          {mobileBar}
          {body}
        </Flex>
      </>
    );
  }

  // ----- desktop, game over: the centred panel over the dimmed board --------
  // The floating dock has nothing left to say once the game ends (no turn
  // chrome, no actions), so it hands the screen to the panel. The scrim only
  // dims — it takes no pointer events, so whatever it covers stays reachable.
  // Layered just above the HUD (150): the result must not sit under a seat
  // plate; the top chip row (room, connection, report bug) stays clear above
  // the panel's top edge.
  if (gameOver)
    return (
      <Box position="fixed" inset={0} zIndex={155} pointerEvents="none" data-testid="pro-post-game-overlay">
        <Box position="absolute" inset={0} bg="rgba(20, 8, 24, 0.62)" />
        <Flex position="absolute" inset={0} justify="center" align="flex-start" pt="3.5rem" px="1rem" pb="1rem">
          <Box
            pointerEvents="auto"
            w="100%"
            maxW="1000px"
            maxH="calc(100vh - 4.5rem)"
            overflowY="auto"
            p="1.75rem 2.25rem 1.5rem"
            boxShadow="0 30px 80px rgba(0, 0, 0, 0.55)"
            {...PANEL_SURFACE}
          >
            {postGamePanel("panel")}
          </Box>
        </Flex>
      </Box>
    );

  return (
    <motion.div
      drag
      dragListener={false}
      dragControls={dragControls}
      dragMomentum={false}
      style={{
        x,
        y,
        position: "fixed",
        right: "0.75rem",
        top: "7.5rem",
        width: DOCK_WIDTH,
        maxHeight: "calc(100vh - 8.5rem)",
        display: "flex",
        flexDirection: "column",
        zIndex: dragging ? 200 : 140,
      }}
      onDragStart={() => setDragging(true)}
      onDragEnd={() => {
        setDragging(false);
        persistPos();
      }}
    >
      <Flex
        direction="column"
        minH={0}
        borderRadius="0.85rem"
        overflow="hidden"
        border="1px solid rgba(231, 204, 152, 0.2)"
        boxShadow="0 12px 30px rgba(12, 4, 16, 0.5)"
        bg="linear-gradient(180deg, rgba(58, 33, 64, 0.72), rgba(44, 24, 49, 0.74))"
        sx={{ backdropFilter: "blur(9px) saturate(1.1)", WebkitBackdropFilter: "blur(9px) saturate(1.1)" }}
      >
        {titleBar}
        {collapsed ? (
          // Collapsed: the key-info band only. Everything that could carry a
          // decision is gated behind `needsInput` above, so nothing is hidden.
          turnChips && (
            <Box px="0.6rem" py="0.5rem">
              {turnChips}
            </Box>
          )
        ) : (
          body
        )}
      </Flex>
    </motion.div>
  );
};
