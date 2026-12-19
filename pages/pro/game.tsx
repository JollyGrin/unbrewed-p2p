/**
 * Pro game page — renders the server's view, offers legalActions, answers
 * prompts. Contains ZERO rules logic (docs/pro/01-context.md).
 *
 * Modes:
 * - LIVE (default): WS_URL resolves to the Railway server → connects via
 *   useProSocket. `?room=<id>` joins; no room param creates one. This is what
 *   a plain GitHub Pages build ships, so /pro/game is playable with no env.
 * - PREVIEW (fallback): only reached if WS_URL is somehow empty → renders the
 *   Mended Drum fixture with placeholder fighters so board rendering can be
 *   verified without the backend. Clicking a fighter shows its movement
 *   out-edges (adjacentTo ∪ oneWayTo) — reading MAP data for display, not rules.
 */
import { ComponentProps, CSSProperties, FocusEvent as ReactFocusEvent, Fragment, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode, RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { useRouter } from "next/router";
import { LockIcon } from "@chakra-ui/icons";
import { Box, Button, Flex, Grid, Input, InputGroup, InputLeftElement, Link, Menu, MenuButton, MenuItem, MenuList, NumberDecrementStepper, NumberIncrementStepper, NumberInput, NumberInputField, NumberInputStepper, Tag, Text, Textarea, Tooltip } from "@chakra-ui/react";
import { keyframes } from "@emotion/react";
import { motion, useReducedMotion } from "framer-motion";
import { MOVE_STEP_SECONDS, MoveHint, PendingMove, ProBoard, ProBoardProps } from "@/components/Pro/ProBoard";
import { useLazyTableBoard } from "@/lib/pro/useLazyTableBoard";
import { useBoardView } from "@/lib/pro/useBoardView";
import { boardViewLockedHint, resolveBoardView } from "@/lib/pro/boardView";
import { promptOptionsMark } from "@/lib/pro/promptOptionsInView";
import { ProErrorBoundary } from "@/components/Pro/ProErrorBoundary";
import { assignableSeats, BotSlotPlan, SlotOccupant } from "@/components/Pro/CreateSeats";
import { availableBotTiers, botTierChoices, BotTierChoice, coerceBotTier, tierTooltip } from "@/lib/pro/botTiers";
import { applyTierLocks, isAllowlisted, JEVX3_ALLOWLIST, lockedTiers, TierUnlockProgress, tierUnlockProgress } from "@/lib/pro/tierUnlock";
import { OpponentChoice, useOpponentSeat } from "@/lib/pro/opponentSeat";
import { stateHash } from "@/lib/pro/stateHash";
import {
  Action,
  BotDifficulty,
  BotSeatFill,
  CardInstanceId,
  CardMeta,
  FighterId,
  GameEvent,
  HeroListing,
  LegalOption,
  PlayerId,
  PlayerView,
  ProMapDef,
  ProMapItem,
  ReplayBundle,
  SpaceId,
  ViewCombat,
  ViewFighter,
  ViewPrompt,
  ViewToken,
} from "@/lib/pro/protocol";
import {
  boardObjectOriginFighter,
  boardObjectVisualFor,
  disambiguateLabels,
} from "@/lib/pro/boardObjects";
import { buildPromptSpaceMap } from "@/lib/pro/promptSpaces";
import { replayId, saveReplay } from "@/lib/pro/replayStore";
import { toastReplaySaveResult } from "@/components/Pro/replaySaveToast";
import { shareReplayLink } from "@/lib/pro/replayShareLink";
import { proErrorMessage } from "@/lib/pro/proErrors";
import { deriveRelocateMode, resolveRelocateBoardClick } from "@/lib/pro/relocateMode";
import { ProConnectionStatus, useProSocket } from "@/lib/pro/useProSocket";
import { normalizeMap } from "@/lib/pro/normalizeMap";
import { SubmitMapDialog } from "@/components/Pro/SubmitMapDialog";
import {
  RecentRoom,
  getTabToken,
  getToken,
  listRecentHeroes,
  listRecentRooms,
  rememberHero,
} from "@/lib/pro/recentRooms";
import { HERO_DECK_IDS, ResolveCard, heroIdsForArt, useProCardArt } from "@/lib/pro/useProCardArt";
import { POPULAR_DECKS, PopularDeckMeta } from "@/lib/constants/top-decks";
import { GiFootprint, GiHearts } from "@/components/Icons/gi";
import {
  TbArrowsSort,
  TbBow,
  TbChevronDown,
  TbExternalLink,
  TbInfoCircle,
  TbCards,
  TbList,
  TbSearch,
  TbSword,
  TbUsers,
  TbX,
  TbZoomIn,
} from "react-icons/tb";
import { DeckAttribution } from "@/components/Pro/DeckAttribution";
import { ProDiscardsSheet } from "@/components/Pro/ProDiscardsSheet";
import { CardFace, ProHand } from "@/components/Pro/ProHand";
import { cardChoiceGroups } from "@/lib/pro/cardChoices";
import { CardPreviewProvider } from "@/components/Pro/CardPreview";
import { HeroPreviewModal } from "@/components/Pro/HeroPreviewModal";
import { MapPreviewModal } from "@/components/Pro/MapPreviewModal";
import { ProDock } from "@/components/Pro/ProDock";
import { ProHud, ProHudProps, STATUS_DISPLAY } from "@/components/Pro/ProHud";
import { MOBILE_BTN, ProMobileHud, ProMobileMenu } from "@/components/Pro/ProMobileHud";
import { touchCopy } from "@/lib/pro/touchCopy";
import { HandDecisionWatcher, ProMobileHand, RailHand } from "@/components/Pro/ProMobileHand";
import { TableHudHand } from "@/components/Pro/Table/Hud/TableHudHand";
import { TableHudSideButtons } from "@/components/Pro/Table/Hud/TableHudSideButtons";
import { HUD_RESET_VIEW_SPOT, tableHudFitInset } from "@/lib/pro/tableHud";
import { useSafeAreaInsets } from "@/lib/pro/useSafeAreaInsets";
import { ProLog, ProLogEntry } from "@/components/Pro/ProLog";
import { ReportBugDialog } from "@/components/Pro/ReportBugDialog";
import { ForfeitDialog } from "@/components/Pro/ForfeitDialog";
import { UndoRequestDialog } from "@/components/Pro/UndoRequestDialog";
import { MulliganDialog } from "@/components/Pro/MulliganDialog";
import { GameLostScreen } from "@/components/Pro/GameLostScreen";
import { RevealedHandPanel } from "@/components/Pro/RevealedHandPanel";
import { actionFallbackLine, batchPhase, batchTurnTag, combatCardsOf, diffViews, enrichLines, seatLabel } from "@/lib/pro/gameLog";
import { MulliganChoice, isMulliganPrompt, mulliganChoiceOf } from "@/lib/pro/mulligan";
import { isSidekickChoicePrompt, otherSidekickLines, sidekickChoiceHeadline, sidekickOptionCaption } from "@/lib/pro/sidekickChoice";
import { RAIL_WIDTH_CSS, TAP_TARGET, boardFitInsetFor, handDecisionKeyFor } from "@/lib/pro/mobileLayout";
import { effectiveFigureStyle, figureStyleOptions, pieceCredit, pieceForStyle } from "@/lib/pro/figures";
import { useMinis3dSource } from "@/lib/pro/minis3d/useMinis3dSource";
import { useFigureManifests } from "@/lib/pro/useFigureManifest";
import { useFigureStyle } from "@/lib/pro/useFigureStyle";
import { useZoneDiscs } from "@/lib/pro/useZoneDiscs";
import { useElementBottom, useElementHeight, useProLayout } from "@/lib/pro/useProLayout";
import { matchBoardOnScreen, usePageZoomGuard } from "@/lib/pro/usePageZoomGuard";
import {
  EMPTY_SUB_ATTACK_CHAIN,
  SubAttackChainProgress,
  SubAttackChainState,
  advanceSubAttackChain,
  isSubAttackInstance,
  parentCardTitle,
  subAttackChainProgress,
  subAttackDisplayName,
  NEUTRAL_SUB_ATTACK_NAME,
} from "@/lib/pro/subAttackChain";
import { effectAttackTagFor, type EffectAttackTag } from "@/lib/pro/effectAttack";
import {
  FACE_UP_BADGE,
  FACE_UP_TITLE,
  isFaceUpPreRevealAttack,
} from "@/lib/pro/faceUpCommit";
import {
  AttachItem,
  cardAffordances,
  promptCardAffordances,
  cardLabel,
  cardTitle,
  describeAction,
  dockRows,
  NON_DOCK_ACTION_TYPES,
  soleAction,
} from "@/lib/pro/actionDock";
import {
  isExtendedReachAttack,
  SpaceReach,
} from "@/lib/pro/largeReach";
import { useFlag } from "@/lib/flags";
import { maneuverBoostHint } from "@/lib/pro/maneuverHint";
import { badgedFighterName, fighterName, squadBadges } from "@/lib/pro/squadNumbers";
import {
  emergenceCaption,
  secretMarkPromptDescription,
  visibleSecretMarks,
  withSecretMarkStatuses,
} from "@/lib/pro/fighterStatuses";
import { buildPoseIndex, parsePoseOptions, poseHighlights, resolvePoseClick } from "@/lib/pro/moveChoice";
import { moveBudgetLine, steppingBudgetLine, unofferableMoveFeedback } from "@/lib/pro/moveFeedback";
import { cardFaceOptions, revealedHandPick, revealedPlayerPickOptions, type RevealedCard } from "@/lib/pro/cardOptions";
import { startPickQueue, stepPickQueue, type PickQueue } from "@/lib/pro/multiPickQueue";
import { CardMultiPick, multiPickConfirmLabel, multiPickInstruction } from "@/components/Pro/CardMultiPick";
import { seatNameplate } from "@/lib/pro/playerIdentity";
import {
  applyClick as applyStepClick,
  canCommit as canCommitStep,
  commitPath as stepCommitPath,
  commitTrailPath as stepCommitTrailPath,
  isFresh as isStepFresh,
  isPoseGraph,
  leadOf,
  legalNextSteps,
  poseGraph,
  poseNode,
  poseStopKey,
  previewPose,
  remaining as stepRemaining,
  restrictStops,
  startStepping,
  type PoseChoice,
  type StepState,
} from "@/lib/pro/moveSteps";
import { useGameFx, DamageArc } from "@/lib/pro/useGameFx";
import { useCombatCallouts, CombatCalloutItem } from "@/lib/pro/combatFx";
import { attackerSwapText, defenderChangeKind, defenderRedirect, defenderSwapText } from "@/lib/pro/combatDefender";
import { useAttackerSwap, useCombatTargeting, useDefenderSwap } from "@/lib/pro/useDefenderSwap";
import {
  useCombatStrike,
  CombatStrike,
  StrikeVariant,
  comparePulseFor,
  CompareBeat,
  panelCombatFor,
  combatForStrike,
} from "@/lib/pro/combatStrike";
import { combatOutcomeBannerText, isNoWinner } from "@/lib/pro/combatOutcome";
import { useCombatValueFx, CombatValueFx, SlotValueFx } from "@/lib/pro/combatValueFx";
import { useTokenLife } from "@/lib/pro/tokenLife";
import { resolveSpaceMove } from "@/lib/pro/moveResolve";
import { useIncomingMoveTween } from "@/lib/pro/moveTween";
import { usePositionSwaps } from "@/lib/pro/usePositionSwaps";
import mendedDrum from "@/lib/pro/fixtures/mended-drum.map.json";
import { PRO_WS_URL as WS_URL } from "@/lib/pro/wsUrl";
import { useAccount } from "@/lib/account/useAccount";
import { useAccountStats } from "@/lib/account/useAccountStats";
import { GameEndReason, gameEndReasonOf, gameResultOf, isGameOver } from "@/lib/pro/postGame";
import { earnedKindOf } from "@/lib/pro/earned";
import { useGameEarned } from "@/lib/pro/useGameEarned";
import { useBadges } from "@/lib/account/useBadges";
import {
  EMPTY_GAME_STATS_ACCUMULATOR,
  GameStats,
  firstActorOf,
  readOrMarkClockStart,
  reduceGameStats,
  statsFromExpansion,
} from "@/lib/pro/gameStats";
import { fetchReplayExpansion } from "@/lib/pro/replayApi";
import { InGameAccountChip } from "@/components/Account/AccountChip";
import { ChipCluster } from "@/components/Game/Header/header.styles";
import { formatChoice, PRO_FORMATS, ProFormatId, teamComposition } from "@/lib/pro/multiplayerPlaytest";
import { deriveTeams } from "@/lib/pro/teams";
import { fighterTokenStateByOwner } from "@/lib/pro/heroStateFlags";
import { clockTowerMitigationLine } from "@/lib/pro/clockTower";
import { kineticRingsPlacement, kineticRingsReleaseLine, type DrawnCardPlacement } from "@/lib/pro/kineticRings";
import { PromptDrawnCard } from "@/components/Pro/PromptDrawnCard";
import { boughtRangeAttacks, boughtRangeBlurb, boughtRangeChip } from "@/lib/pro/rangePurchase";
import { CosmeticRimTier } from "@/lib/pro/cosmetics";
import { seatCosmetics, tokenRimForSeat } from "@/lib/pro/seatCosmetics";
import { useHideOpponentCosmetics } from "@/lib/pro/useHideOpponentCosmetics";
import { useSlowMode } from "@/lib/pro/useSlowMode";
import { usePace } from "@/lib/pro/usePace";
import { paceFactor } from "@/lib/pro/pace";
import { scaledCombatAnimTiming, CombatAnimTiming } from "@/lib/pro/combatAnimTiming";
import type { TableStrike } from "@/components/Pro/Table/tableMiniCues";
import { batchActor } from "@/lib/pro/slowModeQueue";
import { ActionSpotlight, ActionSpotlightBatch } from "@/components/Pro/ActionSpotlight";
import {
  CUSTOM_MAP_ID,
  MAP_CATALOG,
  RANDOM_MAP_ID,
  catalogEntry,
  customMapForEntry,
  defaultMapIdForFormat,
  mapEligibleForFormat,
  mapHasItems,
  randomMapPool,
  rollRandomMap,
} from "@/lib/pro/mapCatalog";
import type { MapCatalogEntry } from "@/lib/pro/mapCatalog";
import { RANDOM_HERO_ID, resolveHeroPick } from "@/lib/pro/randomHero";
import { parseVsParam } from "@/lib/pro/vsParam";
import {
  buildFinishedGameSetup,
  ParsedRematch,
  parseRematchQuery,
  rematchCreateRoomArgs,
  rematchQuery,
  withoutRematchQuery,
} from "@/lib/pro/rematch";
import type { RematchNegotiation } from "@/components/Pro/RematchOfferPanel";
import { withoutTicketQuery } from "@/lib/pro/tournamentTicket";
import { proJoinLinkProps, trackInviteCopied, useEntryEvent } from "@/lib/growthAnalytics";
import { isTournamentRoom, TournamentGate, useTournamentGame, type GateTournament } from "@/components/Pro/TournamentGate";
import { TournamentWaiting } from "@/components/Pro/TournamentGameNotes";
import { useLobbyMatchCue } from "@/lib/pro/useLobbyMatchCue";
import { useTurnReminder } from "@/lib/pro/useTurnReminder";
import { useTurnReminderSetting } from "@/lib/pro/useTurnReminderSetting";
import { TurnReminderCue } from "@/components/Pro/TurnReminderCue";
import {
  advanceQuickMatch,
  botFallbackHref,
  isQuickMatchRetryable,
  isQuickMatchWaiting,
  QUICK_PLAY_TIMER_SECONDS,
  quickMatchStep,
  startQuickMatch,
} from "@/lib/pro/quickMatch";
import type { QuickMatchSearch } from "@/lib/pro/quickMatch";
import { useLobbySocket } from "@/lib/pro/useLobbySocket";
import type { PresenceEntry, QuickPlayBonus } from "@/lib/pro/lobbyProtocol";
import {
  activeBonus,
  effectiveLobbies,
  elapsedLabel,
  foundOpponent,
  heroPips as lobbyHeroPips,
  lookingCount,
  multiplierLabel,
  presenceAvatar,
  presenceName,
  presencePillModel,
  presentCount,
  quickMatchSubline as quickMatchSublineFor,
  ribbonItems,
  searchProgressLine,
  type Avatar as QuickPlayAvatar,
} from "@/lib/pro/quickPlayLobby";
import { AvatarDisc, LobbyRibbon } from "@/components/Pro/LobbyRibbon";
import { LobbyVisibilityToggle, PresencePill } from "@/components/Pro/PresencePill";
import { useLobbyVisible } from "@/lib/pro/lobbyVisibility";
import { PairActions, PartnerCard, type PartnerModel } from "@/components/Pro/PairPanel";
import {
  livePartner,
  NUDGE_REPLY_WINDOW_MS,
  NUDGE_TOAST_MS,
  nudgeReplyFailMessage,
  pairEndedMessage,
  pairPartnerName,
  partnerReady,
  reducePair,
  type LobbyPair,
  type PairEffect,
  type PairEvent,
} from "@/lib/pro/lobbyPair";
import { FoundPanel, QuickMatchLabel, SearchingPanel } from "@/components/Pro/QuickMatchDock";

/** sessionStorage key for a toast that has to survive a full navigation (#1556). */
const PRO_FLASH_KEY = "pro-game-flash";

/** How long the "Match found" panel holds before the table opens (#1542). */
const QUICK_FOUND_MS = 3_000;

/** same table felt the sandbox game uses (game.layout.tsx) */
const TABLE_BG = "radial-gradient(ellipse at 50% 20%, #5A3263 0%, #48284F 50%, #2C1831 100%)";
/** How long the pick-the-returned-cards queue (#1691) waits for the server to
 *  move on from an answered prompt before handing the prompt back to the player. */
const PICK_QUEUE_STALL_MS = 6_000;
/** Breathing room between the HUD and the Keen Hearing panel hanging below it. */
const REVEALED_PANEL_GAP_PX = 8;

const BTN = {
  size: "sm" as const,
  bg: "whiteAlpha.200",
  color: "brand.parchment",
  _hover: { bg: "whiteAlpha.400" },
  _active: { bg: "whiteAlpha.500" },
};
const BTN_GOLD = {
  ...BTN,
  bg: "brand.accent",
  color: "brand.surfaceDim",
  _hover: { bg: "brand.accentDeep" },
  _active: { bg: "brand.accentDeep" },
};

// Move-timer config (issue #223). The server accepts an integer 10–300s; the host
// opts in and picks a per-move duration. Quick-pick presets plus a free custom
// value, both clamped to the engine bound. `TURN_TIMER_DEFAULT` is what flipping
// the toggle ON lands on.
const TURN_TIMER_MIN = 10;
const TURN_TIMER_MAX = 300;
const TURN_TIMER_DEFAULT = 60;
// Rules-strip timer chips (issue #301): "Off" leads (the on/off toggle is gone),
// three quick presets, then "…" for an inline custom seconds field. The strip
// presets are a subset of TURN_TIMER_PRESETS; custom covers everything else.
const TURN_TIMER_STRIP_PRESETS = [30, 60, 90] as const;
const TIMER_CHIPS: { v: string; label: string }[] = [
  { v: "off", label: "Off" },
  ...TURN_TIMER_STRIP_PRESETS.map((s) => ({ v: String(s), label: `${s}s` })),
  { v: "custom", label: "…" },
];
/** Clamp a raw seconds value to the engine's accepted range (integer 10–300). */
const clampTurnTimer = (n: number) =>
  Math.min(TURN_TIMER_MAX, Math.max(TURN_TIMER_MIN, Math.round(n)));

/** Fallback safety net for a token-move tween (issue #80): the board clears
 * `pendingMove` itself once the tween's onAnimationComplete fires, but if
 * that ever gets missed (component churn, bad path data) this forces the
 * clear anyway so the board can't get stuck showing a stale animated token. */
const usePendingMoveTimeout = (
  pendingMove: PendingMove | null,
  clearPendingMove: () => void
) => {
  useEffect(() => {
    if (!pendingMove) return;
    const ms = (pendingMove.path.length - 1) * MOVE_STEP_SECONDS * 1000 + 500;
    const t = setTimeout(clearPendingMove, ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingMove]);
};

/**
 * Title for a `GameEvent` `source` (used by enrichLines for scheduled/fired
 * effect lines): a `CardInstanceId` resolves via the catalog, `'hero:<pid>'`
 * via the hero fighter's name, and the redacted `'(hidden)'` placeholder as
 * "a hidden card" (never crashes label resolution).
 */
const resolveEventSource = (view: PlayerView, source: string): string => {
  if (source === "(hidden)") return "a hidden card";
  if (source.startsWith("hero:")) {
    const pid = source.slice("hero:".length);
    return view.fighters.find((f) => f.id === `${pid}/hero`)?.name ?? "a hero ability";
  }
  return cardLabel(view.catalog, source);
};

/**
 * Best-effort source card for a prompt (issue #72 fix #2). ViewPrompt has no
 * source-card field, so we only trust an explicit `option.data.card` instance
 * id the server chose to attach — never a fabricated mapping. Returns null when
 * no option carries one (caller then falls back to combat context).
 */
const optionCardInstance = (options: ViewPrompt["options"]): CardInstanceId | null => {
  for (const o of options) {
    const d = o.data;
    if (d && typeof d === "object" && !Array.isArray(d)) {
      const card = (d as { card?: unknown }).card;
      if (typeof card === "string") return card;
    }
  }
  return null;
};

const PromptPanel = ({
  prompt,
  you,
  onRespond,
  buttonOptions,
  cardOptions,
  multiPick,
  multiPickHeading,
  boardHint,
  budgetLine,
  noteLine,
  previewInstance,
  drawnCard = null,
  sourceInstance,
  sourceLabel,
  resolveCard,
  catalog,
  title = null,
  headline = null,
  optionCaptions = null,
  waitingText = "opponent is deciding…",
  compact = false,
}: {
  prompt: ViewPrompt;
  you: PlayerView["you"];
  onRespond: (promptId: string, optionId: string) => void;
  /** options NOT answerable via the board (e.g. "Decline move") */
  buttonOptions: ViewPrompt["options"];
  /** hand-card options rendered as clickable card faces (issue #288 — Multi-Arm
   *  Barrage second-attack commit): each `{ id, instance }` shows the offered card;
   *  clicking answers with its option id. The sentinel stays in `buttonOptions`. */
  cardOptions: { id: string; instance: CardInstanceId; caption?: string }[];
  /** issue #1691: a "look at their hand, return up to N" count prompt answered by
   *  picking the cards themselves (or the "returning…" line while the picks are
   *  being sent). When set it REPLACES the card faces and option buttons, so the
   *  bare 0 / 1 / 2 count question is never shown. null for every other prompt. */
  multiPick: ReactNode | null;
  /** issue #1703: the primary line while `multiPick` is up, in place of the engine's
   *  count question (the picker's own instruction; "" = no primary line, for the
   *  "returning…" moment). Ignored — and the engine's line shown as always — when
   *  `multiPick` is null. While the picker is up the source / preview card faces
   *  are also left out: the hand to pick from needs the room, and the attribution
   *  line still names the card. */
  multiPickHeading: string;
  /** set when some options are answered by clicking the board */
  boardHint: string | null;
  /** issue #412: the step budget line for a CHOOSE_SPACE *move* prompt ("Move
   *  up to 2 spaces"), shown as the primary line so the player knows why some
   *  spaces aren't offered. null for non-move prompts (fall back to
   *  `prompt.description`). */
  budgetLine: string | null;
  /** issue #663: a live SECONDARY line for a prompt whose engine label is static but
   *  whose stakes are not — today only Skull Kid's Clock Tower mitigation, where the
   *  running reduction is the whole decision ("currently reduced by 3, so 2 would
   *  land"). Rendered under the primary line to chooser AND spectator alike, since
   *  every number in it is public. null for every other prompt. */
  noteLine: string | null;
  /**
   * Legacy best-effort card behind this prompt (issue #72 fix #2), used only when
   * the server sent no `source`: the caller approximates it from `option.data.card`
   * or the live combat card; null = no reliable signal, render header-only. Shown
   * to the CHOOSER only (spectator behaviour unchanged for source-less prompts).
   */
  previewInstance: CardInstanceId | null;
  /** issue #1752: the card a Kinetic Rings placement prompt asks about (a copy in the
   *  chooser's hand), shown with its BOOST. null for every other prompt. */
  drawnCard?: DrawnCardPlacement | null;
  /**
   * Authoritative source card (protocol v10 `ViewPrompt.source.card`) — the effect
   * that opened this prompt, shown to BOTH players. null when the prompt has no
   * card source (hero ability or a system/source-less prompt).
   */
  sourceInstance: CardInstanceId | null;
  /** Attribution line ("Effect of <card>" / "<hero>'s ability"), or null. */
  sourceLabel: string | null;
  resolveCard: ResolveCard;
  catalog: Record<string, CardMeta>;
  /** Panel title in place of the raw prompt kind ("CHOOSE OPTION"); null keeps the kind. */
  title?: string | null;
  /** Primary line in place of `prompt.description` (issue #1717: the sidekick choice
   *  says WHO is choosing to the seats that are only watching). `budgetLine` still wins. */
  headline?: string | null;
  /** A second line under an option button's label, by option id (issue #1717: the
   *  sidekick's HP and reach). */
  optionCaptions?: Record<string, string> | null;
  /** What a seat that is not choosing reads; null when `headline` already says it. */
  waitingText?: string | null;
  /** Phones, and the desktop dock during a combat (#1738): the source / preview
   *  card shrinks to a thumbnail beside the heading instead of a 6.5rem face
   *  above the options, so the options sit higher in the sheet / dock. */
  compact?: boolean;
}) => {
  const picking = !!multiPick && prompt.player === you;
  // Issue #1744: the option lists the dock keeps in view (lib/pro/promptOptionsInView).
  // Not for a board-target prompt: its answer is on the board, and it stays as before.
  const optionsMark = promptOptionsMark(!boardHint);
  const primaryLine = picking ? multiPickHeading : (budgetLine ?? headline ?? secretMarkPromptDescription(prompt.description));
  // The card faces that give the prompt its context: the source (both seats) and,
  // for the chooser, the legacy best-effort preview.
  const contextCards = [
    sourceInstance && !picking ? sourceInstance : null,
    prompt.player === you && previewInstance && !picking ? previewInstance : null,
  ].filter((c): c is CardInstanceId => !!c);
  const header = (
    <>
    <Text fontFamily="ArchivoNarrow" fontWeight="bold" mb="0.5rem" color="brand.accent">
      {title ?? prompt.kind.replace(/_/g, " ")}
    </Text>
    {/* v16 (issue #237): the mechanical step description — WHICH effect step is
        resolving on a multi-step card ("Choose a fighter to take 2 damage"). When
        present it is the PRIMARY line and the card attribution (`sourceLabel`)
        demotes below it; when absent we fall back to the v10 attribution-only copy.
        Both shown to chooser and spectator alike. Issue #412: for a CHOOSE_SPACE
        move prompt `budgetLine` (the "Move up to N spaces" budget, or a move-shaped
        fallback) takes the primary line so the step budget is always stated. */}
    {primaryLine ? (
      <>
        <Text fontSize="0.95rem" fontWeight="bold" mb="0.25rem" color="brand.parchment" data-testid="pro-prompt-heading">
          {primaryLine}
        </Text>
        {sourceLabel && (
          <Text fontSize="0.75rem" mb="0.5rem" color="brand.parchment" opacity={0.7}>
            {sourceLabel}
          </Text>
        )}
      </>
    ) : (
      sourceLabel && (
        <Text fontSize="0.8rem" mb="0.5rem" color="brand.parchment" opacity={0.85}>
          {sourceLabel}
        </Text>
      )
    )}
    {noteLine && (
      <Text fontSize="0.85rem" fontWeight="bold" mb="0.5rem" color="brand.accent">
        {noteLine}
      </Text>
    )}
    {drawnCard && prompt.player === you && (
      <PromptDrawnCard
        compact={compact}
        title={drawnCard.title}
        boost={drawnCard.boost}
        face={<CardFace card={resolveCard(drawnCard.instance)} fallback={drawnCard.title} />}
      />
    )}
    </>
  );
  return (
  <Box bg="brand.surface" border="2px solid" borderColor="brand.accent" borderRadius="0.5rem" p={compact ? "0.75rem" : "1rem"}>
    {compact && contextCards.length > 0 ? (
      <Flex gap="0.6rem" alignItems="flex-start">
        <Box flex="1" minW={0}>
          {header}
        </Box>
        {contextCards.map((c, i) => (
          <Box key={i} data-testid="pro-prompt-context-thumb" w="3.5rem" flexShrink={0} sx={{ aspectRatio: "63 / 88" }} mb="0.5rem">
            <CardFace card={resolveCard(c)} fallback={cardLabel(catalog, c)} />
          </Box>
        ))}
      </Flex>
    ) : (
      <>
        {header}
        {contextCards.map((c, i) => (
          <Box key={i} w="6.5rem" sx={{ aspectRatio: "63 / 88" }} mb="0.5rem">
            <CardFace card={resolveCard(c)} fallback={cardLabel(catalog, c)} />
          </Box>
        ))}
      </>
    )}
    {prompt.player === you ? (
      <>
        {boardHint && (
          <Text fontSize="0.85rem" mb={buttonOptions.length ? "0.5rem" : 0} color="brand.parchment">
            {boardHint}
          </Text>
        )}
        {multiPick}
        {!multiPick && cardOptions.length > 0 && (
          <Flex gap="0.5rem" flexWrap="wrap" mb="0.5rem" {...optionsMark}>
            {cardOptions.map((c) => (
              <Flex key={c.id} as="button" direction="column" alignItems="center" gap="0.25rem"
                w="5rem"
                sx={{ "@media (max-width: 420px)": { w: "4.25rem" } }}
              >
                <Box
                  w="100%"
                  sx={{ aspectRatio: "63 / 88" }}
                  borderRadius="0.35rem"
                  transition="transform 0.1s, box-shadow 0.1s"
                  _hover={{ transform: "translateY(-3px)", boxShadow: "0 0 0 2px var(--chakra-colors-brand-accent)" }}
                  onClick={() => onRespond(prompt.promptId, c.id)}
                  aria-label={`Choose ${cardLabel(catalog, c.instance)}`}
                >
                  <CardFace card={resolveCard(c.instance)} fallback={cardLabel(catalog, c.instance)} />
                </Box>
                {c.caption && (
                  <Text fontSize="0.7rem" lineHeight="1.1" textAlign="center" color="brand.parchment" whiteSpace="normal">
                    {c.caption}
                  </Text>
                )}
              </Flex>
            ))}
          </Flex>
        )}
        {!multiPick && (
          <Flex gap="0.5rem" flexWrap="wrap" {...(buttonOptions.length > 0 ? optionsMark : {})}>
            {buttonOptions.map((o) => (
              <Button
                key={o.id}
                {...BTN_GOLD}
                whiteSpace="normal"
                height="auto"
                minH="2rem"
                py="0.35rem"
                textAlign="left"
                onClick={() => onRespond(prompt.promptId, o.id)}
              >
                {optionCaptions?.[o.id] ? (
                  <Flex direction="column" alignItems="flex-start" gap="0.1rem">
                    <span>{o.label}</span>
                    <Text as="span" fontSize="0.75rem" fontWeight="normal" opacity={0.85}>
                      {optionCaptions[o.id]}
                    </Text>
                  </Flex>
                ) : (
                  o.label
                )}
              </Button>
            ))}
          </Flex>
        )}
      </>
    ) : (
      waitingText && (
        <Text opacity={0.7} fontSize="0.9rem">
          {waitingText}
        </Text>
      )
    )}
  </Box>
  );
};

/** red edge-vignette when YOUR hero takes damage (keyed remount replays it) */
const hurtVignette = keyframes`
  0%   { opacity: 0; }
  12%  { opacity: 1; }
  100% { opacity: 0; }
`;

// --- Combat Callouts (issue #162) -------------------------------------------
// Full-screen decorative flourishes, following the hurtVignette overlay pattern.
// Each keyframe both enters AND exits, so a keyed remount plays the whole beat.

/** YOUR-TURN / opponent's-turn banner: sweep in from the top, hold, lift away. */
const calloutBanner = keyframes`
  0%   { opacity: 0; transform: translateY(-1.2rem) scaleX(0.94); }
  12%  { opacity: 1; transform: translateY(0) scaleX(1); }
  80%  { opacity: 1; transform: translateY(0) scaleX(1); }
  100% { opacity: 0; transform: translateY(-0.6rem) scaleX(1); }
`;

/** DEFEND!: slam in, then throb twice in red to pull the eye to the prompt. */
const defendPulse = keyframes`
  0%       { opacity: 0; transform: translate(-50%, -50%) scale(0.6); }
  14%      { opacity: 1; transform: translate(-50%, -50%) scale(1.18); }
  28%      { transform: translate(-50%, -50%) scale(1); }
  46%      { transform: translate(-50%, -50%) scale(1.1); }
  64%      { transform: translate(-50%, -50%) scale(1); }
  82%      { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  100%     { opacity: 0; transform: translate(-50%, -50%) scale(1.04); }
`;

/** Scheme / effect card-reveal: rise to center, hold, drift up and fade. */
const calloutReveal = keyframes`
  0%   { opacity: 0; transform: translate(-50%, -40%) scale(0.72); }
  12%  { opacity: 1; transform: translate(-50%, -50%) scale(1.05); }
  25%  { transform: translate(-50%, -50%) scale(1); }
  78%  { opacity: 1; transform: translate(-50%, -52%) scale(1); }
  100% { opacity: 0; transform: translate(-50%, -66%) scale(0.98); }
`;

// --- "The Snuff" cancel-effects callout (issue #346) ------------------------
// One rule to teach: a cancel kills the card's TEXT, not its printed value. So
// the victim card rises, the feint slaps over it, its effect-text band chars to
// ash — while the printed value stays LIT and pulses ("this part still hits").

/** The victim card rises to center, holds while it's foiled, then fades. */
const calloutSnuff = keyframes`
  0%   { opacity: 0; transform: translate(-50%, -40%) scale(0.72); }
  10%  { opacity: 1; transform: translate(-50%, -50%) scale(1.05); }
  20%  { transform: translate(-50%, -50%) scale(1); }
  82%  { opacity: 1; transform: translate(-50%, -51%) scale(1); }
  100% { opacity: 0; transform: translate(-50%, -62%) scale(0.98); }
`;

/** The feint card sweeps in from the canceller's side and slaps over at an angle. */
const snuffSlap = keyframes`
  0%   { opacity: 0; transform: translate(115%, -32%) rotate(26deg) scale(1.12); }
  20%  { opacity: 0; transform: translate(115%, -32%) rotate(26deg) scale(1.12); }
  40%  { opacity: 1; transform: translate(9%, 5%) rotate(10deg) scale(1.03); }
  48%  { transform: translate(6%, 3%) rotate(8deg) scale(1); }
  84%  { opacity: 1; transform: translate(6%, 3%) rotate(8deg) scale(1); }
  100% { opacity: 0; transform: translate(6%, -4%) rotate(8deg) scale(0.98); }
`;

/** The victim's effect-text band chars to ash — smoke washes over the lower card
 *  while the printed value (top band) stays clear. Waits for the slap to land. */
const snuffAsh = keyframes`
  0%   { opacity: 0; }
  42%  { opacity: 0; }
  70%  { opacity: 0.88; }
  100% { opacity: 0.82; }
`;

/** The printed value pulses once — "this part still hits you." */
const snuffValuePulse = keyframes`
  0%   { transform: scale(1); }
  58%  { transform: scale(1); box-shadow: 0 0 0 0 rgba(224,168,46,0); }
  72%  { transform: scale(1.32); box-shadow: 0 0 22px 6px rgba(224,168,46,0.85); }
  86%  { transform: scale(1.08); }
  100% { transform: scale(1.12); box-shadow: 0 0 14px 3px rgba(224,168,46,0.6); }
`;

/** NOPE. stamps in hard, rotated, once the effect is snuffed. */
const snuffStamp = keyframes`
  0%   { opacity: 0; transform: translate(-50%, -50%) rotate(-13deg) scale(2.6); }
  50%  { opacity: 0; transform: translate(-50%, -50%) rotate(-13deg) scale(2.6); }
  60%  { opacity: 1; transform: translate(-50%, -50%) rotate(-13deg) scale(0.9); }
  68%  { transform: translate(-50%, -50%) rotate(-13deg) scale(1.08); }
  76%  { transform: translate(-50%, -50%) rotate(-13deg) scale(1); }
  100% { opacity: 1; transform: translate(-50%, -50%) rotate(-13deg) scale(1); }
`;

/**
 * Card-back stand-in for a redacted (`'(hidden)'`) reveal source. A real reveal
 * shows the source card's art; a redacted one used to fall back to bare text,
 * which read as a blank tooltip mid-flourish. This fills the same card frame with
 * an art-forward "hidden scheme" back in the parchment/purple language so the
 * beat still lands like a card, not a label.
 */
const HiddenRevealBack = () => (
  <Flex
    w="100%"
    h="100%"
    direction="column"
    alignItems="center"
    justifyContent="center"
    gap="0.35rem"
    borderRadius="0.5rem"
    border="2px solid"
    borderColor="brand.accent"
    bgGradient="linear(160deg, brand.surface 0%, brand.surfaceDim 100%)"
    boxShadow="inset 0 0 24px rgba(0,0,0,0.45)"
    position="relative"
    overflow="hidden"
  >
    {/* inner gold keyline echoes the printed-card frame */}
    <Box
      position="absolute"
      inset="0.45rem"
      borderRadius="0.35rem"
      border="1px solid"
      borderColor="rgba(224,168,46,0.4)"
    />
    <Text
      fontFamily="LeagueGothic"
      fontSize={{ base: "3rem", md: "4rem" }}
      lineHeight="0.9"
      color="brand.accent"
      textShadow="0 2px 10px rgba(0,0,0,0.6)"
    >
      ?
    </Text>
    <Text
      fontFamily="BebasNeueRegular"
      fontSize={{ base: "0.85rem", md: "1rem" }}
      letterSpacing="0.22em"
      color="brand.parchment"
      opacity={0.85}
    >
      HIDDEN
    </Text>
  </Flex>
);

/** A deck's cardback filling the combat-slot card frame; the gold "?" back when
 *  the deck has no cardback art. */
const CardBackFace = ({ url }: { url?: string }) =>
  url ? (
    <Box
      w="100%"
      h="100%"
      borderRadius="0.5rem"
      border="1px solid"
      borderColor="whiteAlpha.400"
      bgImage={`url("${url}")`}
      bgSize="cover"
      bgPos="center"
      boxShadow="0 2px 8px rgba(0,0,0,0.5)"
      aria-label="face-down card"
    />
  ) : (
    <HiddenRevealBack />
  );

/**
 * Shared card-callout primitive (issue #380). A card face that rises to center
 * screen, holds, then drifts up and fades — the motion the scheme reveal and the
 * effect ribbon share. Callers supply the face (`children`), an optional `ribbon`
 * banner drawn across the card, an optional `caption` below it, and a `slot`
 * cascade index (overlapping callouts step down-right instead of stacking
 * dead-center). The base style is the *settled* state (opacity 1, centered) so
 * that under reduced motion — where NO_MOTION disables the keyframe — a static,
 * readable card remains instead of a card frozen at the keyframe's 0% (invisible)
 * frame. The reveal branch used to lack this reduced-motion fallback; expressing
 * it through the primitive fixes that in passing.
 *
 * The Snuff (#346/#350) keeps its own bespoke render below: its choreography
 * (the feint card sweeping in, the ash wash, the value pill, the NOPE. stamp)
 * is too specialized to fold in without risking that hardened behavior.
 */
const CardCallout = ({
  slot = 0,
  ribbon,
  caption,
  zIndex = 205,
  children,
}: {
  slot?: number;
  ribbon?: ReactNode;
  caption?: ReactNode;
  zIndex?: number;
  children: ReactNode;
}) => (
  <Flex
    data-testid="combat-callout"
    position="fixed"
    top={`calc(46% + ${slot * 1.4}rem)`}
    left={`calc(50% + ${slot * 1.6}rem)`}
    zIndex={zIndex}
    direction="column"
    alignItems="center"
    gap="0.75rem"
    pointerEvents="none"
    // base (reduced-motion) state: settled + visible; the keyframe overrides at runtime
    opacity={1}
    transform="translate(-50%, -50%)"
    animation={`${calloutReveal} 2.3s ease-out both`}
    sx={NO_MOTION}
  >
    <Box
      position="relative"
      w={{ base: "9rem", md: "12rem" }}
      sx={{ aspectRatio: "63 / 88" }}
      filter="drop-shadow(0 8px 24px rgba(0,0,0,0.6))"
    >
      {children}
      {ribbon}
    </Box>
    {caption}
  </Flex>
);

/** The name band beneath a card callout (reveal + effect ribbon share it). */
const CalloutCaption = ({ children }: { children: ReactNode }) => (
  <Text
    fontFamily="BebasNeueRegular"
    fontSize={{ base: "1.4rem", md: "1.9rem" }}
    letterSpacing="0.06em"
    textAlign="center"
    color="brand.parchment"
    textShadow="0 2px 8px rgba(0,0,0,0.7)"
  >
    {children}
  </Text>
);

/**
 * Banner ribbon draped across an effect callout, naming its combat window so a
 * fired During/After-Combat effect never looks like a plain scheme reveal. Sits
 * over the card art (a slight tilt reads as a physical sash) in the parchment /
 * purple / gold language of the rest of the callout layer.
 */
const EffectRibbon = ({ window }: { window: "during" | "after" }) => (
  <Flex
    position="absolute"
    top="42%"
    left="-0.5rem"
    right="-0.5rem"
    justifyContent="center"
    alignItems="center"
    px="0.5rem"
    py="0.3rem"
    transform="rotate(-5deg)"
    bgGradient="linear(90deg, brand.accentDeep 0%, brand.accent 50%, brand.accentDeep 100%)"
    borderTop="1px solid"
    borderBottom="1px solid"
    borderColor="rgba(0,0,0,0.35)"
    boxShadow="0 4px 14px rgba(0,0,0,0.55)"
  >
    <Text
      fontFamily="LeagueGothic"
      fontSize={{ base: "1rem", md: "1.25rem" }}
      lineHeight="1"
      letterSpacing="0.1em"
      whiteSpace="nowrap"
      color="brand.surfaceDim"
      textShadow="0 1px 1px rgba(255,255,255,0.25)"
    >
      {window === "during" ? "⚡ DURING COMBAT" : "AFTER COMBAT"}
    </Text>
  </Flex>
);

/**
 * The overlay for one live combat callout. Decorative only, pointer-transparent,
 * and above the board/vignette. `reveal` names its source with the SAME resolver
 * the activity log uses (`resolveEventSource`); a real source shows its art via
 * CardFace, while the redacted `'(hidden)'` placeholder shows a HiddenRevealBack
 * card-back so it stays art-forward instead of bare text. `item.slot` cascades
 * overlapping reveals/effects down-right so they never stack dead-center.
 */
const CombatCalloutOverlay = ({
  item,
  view,
  resolveCard,
}: {
  item: CombatCalloutItem;
  view: PlayerView;
  resolveCard: ResolveCard;
}) => {
  if (item.kind === "turn") {
    const mine = item.mine;
    return (
      <Flex
        position="fixed"
        top="18%"
        left="0"
        right="0"
        zIndex={205}
        justifyContent="center"
        pointerEvents="none"
        animation={`${calloutBanner} ${mine ? "1.9s" : "1.6s"} ease-out both`}
      >
        <Box
          px={{ base: "2rem", md: "4rem" }}
          py="0.6rem"
          bg={mine ? "rgba(224,168,46,0.16)" : "rgba(0,0,0,0.35)"}
          borderTop="2px solid"
          borderBottom="2px solid"
          borderColor={mine ? "brand.accent" : "whiteAlpha.300"}
          boxShadow={mine ? "0 0 32px 4px rgba(224,168,46,0.35)" : "none"}
        >
          <Text
            fontFamily="LeagueGothic"
            fontSize={{ base: "2.4rem", md: "3.4rem" }}
            lineHeight="1"
            letterSpacing="0.12em"
            textAlign="center"
            color={mine ? "brand.accent" : "brand.parchment"}
            opacity={mine ? 1 : 0.72}
            textShadow="0 2px 10px rgba(0,0,0,0.6)"
          >
            {mine ? "YOUR TURN" : "OPPONENT'S TURN"}
          </Text>
        </Box>
      </Flex>
    );
  }

  if (item.kind === "defend") {
    return (
      <Text
        position="fixed"
        top="42%"
        left="50%"
        zIndex={206}
        pointerEvents="none"
        fontFamily="LeagueGothic"
        fontSize={{ base: "3.5rem", md: "5.5rem" }}
        lineHeight="1"
        letterSpacing="0.1em"
        color="brand.danger"
        textShadow="0 0 24px rgba(255,99,71,0.7), 0 2px 8px rgba(0,0,0,0.7)"
        animation={`${defendPulse} 1.7s ease-out both`}
      >
        DEFEND!
      </Text>
    );
  }

  if (item.kind === "cancel") {
    // "The Snuff" — a cancel-effects card foiled the `role` side's card TEXT. EVERY
    // field is read from the payload captured at diff time (issue #350); the live
    // `view.combat` is deliberately NOT consulted here, because a Feint that ends the
    // combat in one server drive already carries `combat: null` by the time this
    // mounts. The victim (cancelled side) rises, the canceller (opposite side, e.g.
    // Feint) slaps over it; the pill value stays lit because the number still hits,
    // only the words burn to ash. `view.catalog` (match-level, stable) is fine — it's
    // the static title/value source, not the transient combat state.
    const victimFace = item.victim ? resolveCard(item.victim) : null;
    // A cancel that lands on a follow-up attack (COVER FIRE, …) names a synthetic
    // `sub-attack:<fighter>` card the catalog does not know: draw its own face and the
    // neutral name, not a blank card labelled with the raw id (#1731).
    const victimSynthetic = !!item.victim && isSubAttackInstance(item.victim);
    const victimName = victimSynthetic
      ? NEUTRAL_SUB_ATTACK_NAME
      : item.victim
      ? cardLabel(view.catalog, item.victim)
      : item.role === "ATTACK"
        ? "Attack card"
        : "Defense card";
    const cancellerFace = item.canceller ? resolveCard(item.canceller) : null;
    const cancellerName = item.canceller ? cardLabel(view.catalog, item.canceller) : "Cancel";
    const printedValue = item.value ?? undefined;
    return (
      <Flex
        position="fixed"
        top="46%"
        left="50%"
        zIndex={206}
        direction="column"
        alignItems="center"
        gap="0.6rem"
        pointerEvents="none"
        // base (reduced-motion) state: settled + visible; the keyframe overrides at runtime
        opacity={1}
        transform="translate(-50%, -50%)"
        animation={`${calloutSnuff} 2.3s ease-out both`}
        sx={NO_MOTION}
      >
        <Box
          position="relative"
          w={{ base: "9rem", md: "12rem" }}
          sx={{ aspectRatio: "63 / 88" }}
          filter="drop-shadow(0 8px 24px rgba(0,0,0,0.6))"
        >
          {/* the victim card — its text is about to be snuffed, its number spared */}
          {victimSynthetic ? (
            <SubAttackFace title={victimName} />
          ) : (
            <CardFace card={victimFace} fallback={victimName} />
          )}

          {/* effect-text band chars to ash: a dark smoke gradient washes up from the
              bottom (where card text sits), leaving the top value band clear */}
          <Box
            position="absolute"
            inset="0"
            borderRadius="0.5rem"
            bgGradient="linear(to-t, rgba(12,10,9,0.96) 42%, rgba(20,16,14,0.55) 66%, transparent 82%)"
            opacity={0.82}
            animation={`${snuffAsh} 2.3s ease-out both`}
            sx={NO_MOTION}
          />

          {/* the printed value stays LIT and pulses once — "this part still hits" */}
          {printedValue !== undefined && (
            <Flex
              position="absolute"
              bottom="-0.6rem"
              left="50%"
              transform="translateX(-50%)"
              direction="column"
              align="center"
              px="0.7rem"
              py="0.25rem"
              borderRadius="999px"
              bg="rgba(20,16,14,0.9)"
              border="2px solid"
              borderColor="brand.accent"
              animation={`${snuffValuePulse} 2.3s ease-out both`}
              sx={NO_MOTION}
            >
              <Text fontFamily="LeagueGothic" fontSize="1.9rem" lineHeight="1" color="brand.accent" textShadow="0 0 12px rgba(224,168,46,0.8)">
                {printedValue}
              </Text>
              <Text fontFamily="BebasNeueRegular" fontSize="0.55rem" letterSpacing="0.14em" color="brand.parchment" opacity={0.85}>
                STILL HITS
              </Text>
            </Flex>
          )}

          {/* the feint card sweeps in from the side and slaps over at an angle */}
          {item.canceller && (
            <Box
              position="absolute"
              inset="0"
              transform="translate(6%, 3%) rotate(8deg)"
              filter="drop-shadow(0 10px 20px rgba(0,0,0,0.7))"
              animation={`${snuffSlap} 2.3s cubic-bezier(0.2, 0.8, 0.3, 1.2) both`}
              sx={NO_MOTION}
            >
              <CardFace card={cancellerFace} fallback={cancellerName} />
            </Box>
          )}

          {/* the stamp: NOPE. */}
          <Text
            position="absolute"
            top="46%"
            left="50%"
            transform="translate(-50%, -50%) rotate(-13deg)"
            fontFamily="LeagueGothic"
            fontSize={{ base: "2.6rem", md: "3.4rem" }}
            lineHeight="1"
            letterSpacing="0.06em"
            color="brand.danger"
            textShadow="0 0 18px rgba(255,99,71,0.7), 0 2px 6px rgba(0,0,0,0.8)"
            border="3px solid"
            borderColor="brand.danger"
            borderRadius="0.35rem"
            px="0.4rem"
            animation={`${snuffStamp} 2.3s ease-out both`}
            sx={NO_MOTION}
          >
            NOPE.
          </Text>
        </Box>
        <Text
          fontFamily="BebasNeueRegular"
          fontSize={{ base: "1.1rem", md: "1.4rem" }}
          letterSpacing="0.06em"
          textAlign="center"
          color="brand.parchment"
          textShadow="0 2px 8px rgba(0,0,0,0.7)"
        >
          {victimName} — effects cancelled
        </Text>
      </Flex>
    );
  }

  // effect — a fired During/After-Combat effect (issue #380). Same rise as a
  // reveal, but wearing a combat-window ribbon across the card so it never reads
  // as a plain scheme play. A redacted source reuses the HiddenRevealBack card
  // with the ribbon still shown, so the window still reads even when the card can't.
  if (item.kind === "effect") {
    const hidden = item.source === "(hidden)";
    const card = hidden ? null : resolveCard(item.source);
    const name = resolveEventSource(view, item.source);
    return (
      <CardCallout
        slot={item.slot ?? 0}
        ribbon={<EffectRibbon window={item.window} />}
        caption={<CalloutCaption>{name}</CalloutCaption>}
      >
        {hidden ? <HiddenRevealBack /> : <CardFace card={card} fallback={name} />}
      </CardCallout>
    );
  }

  // reveal — float the source card's art + name center-screen (plain look).
  const hidden = item.source === "(hidden)";
  const card = hidden ? null : resolveCard(item.source);
  const name = resolveEventSource(view, item.source);
  // Cascade overlapping reveals down-right from dead-center (slot 0) so a
  // multi-reveal turn fans out instead of piling on one spot.
  return (
    <CardCallout slot={item.slot ?? 0} caption={<CalloutCaption>{name}</CalloutCaption>}>
      {hidden ? <HiddenRevealBack /> : <CardFace card={card} fallback={name} />}
    </CardCallout>
  );
};

/** The reveal beat: cards flip in from edge-on, defender a breath later. */
const flipIn = keyframes`
  from { transform: perspective(600px) rotateY(88deg) scale(1.12); opacity: 0.4; }
  60%  { transform: perspective(600px) rotateY(-8deg) scale(1.06); opacity: 1; }
  to   { transform: perspective(600px) rotateY(0) scale(1); opacity: 1; }
`;

// ---------------------------------------------------------------------------
// The strike beat (issue #381 — #379 battle-sequence epic). After both cards
// settle (~0.85s after reveal), the attack card lunges right and slams the
// defense card; the defense reacts by outcome. Same physical grammar as the
// token gestures (TokenLifeLayer / TOKEN_LIFE_TUNING) — lunge / recoil / brace,
// similar durations — at card scale. Emotion keyframes + Chakra `animation`,
// sequenced by CSS animation-delay off the flip; derived + keyed once per combat
// by useCombatStrike so it plays exactly once. Wrapped in NO_MOTION at every use.
// ---------------------------------------------------------------------------

// Durations/delays (STRIKE_DELAY, STRIKE_LUNGE_DUR, STRIKE_REACT_DUR, the derived
// STRIKE_CONTACT_DELAY, the flip transition, the chip fly, the compare beat) used to
// live here as fixed 1× constants — CSS animation-delay/duration sequenced off the
// flip, but deaf to the player's Combat pace setting (only the JS-side linger/hold
// in combatTiming.ts stretched, so a slower pace held the pose longer without the
// motion itself taking any longer to play). They now live in combatAnimTiming.ts,
// derived once per render via `scaledCombatAnimTiming(factor)` in CombatPanel and
// threaded down as props — see CombatPanel/CombatSlot/StrikeRing below.

// Attack card — win: lunge across into contact, follow through, settle back home.
const strikeLungeWin = keyframes`
  0%   { transform: translateX(0) scale(1); }
  55%  { transform: translateX(46%) scale(1.07); }
  72%  { transform: translateX(30%) scale(1.03); }
  100% { transform: translateX(0) scale(1); }
`;
// Attack card — blocked: lunge, bounce off the shield, recoil past the slot, rest.
const strikeLungeBlocked = keyframes`
  0%   { transform: translateX(0) scale(1); }
  42%  { transform: translateX(40%) scale(1.05); }
  60%  { transform: translateX(-16%) scale(0.96); }
  80%  { transform: translateX(7%); }
  100% { transform: translateX(0) scale(1); }
`;
// Attack card — tie: a shorter shove in and separate, neutral.
const strikeLungeTie = keyframes`
  0%   { transform: translateX(0); }
  50%  { transform: translateX(28%) scale(1.02); }
  100% { transform: translateX(0); }
`;
// Defense card — win: struck, staggers, settles knocked aside + dimmed. Distance
// and tilt ride --kb / --tilt (scaled with damage). `both` holds the pose until
// the strike descriptor clears (or the lingered panel unmounts).
const strikeKnockback = keyframes`
  0%   { transform: translateX(0) rotate(0deg); opacity: 1; }
  16%  { transform: translateX(var(--kb)) rotate(var(--tilt)); opacity: 1; }
  42%  { transform: translateX(calc(var(--kb) * 0.55)) rotate(calc(var(--tilt) * 0.6)); }
  66%  { transform: translateX(calc(var(--kb) * 0.82)) rotate(calc(var(--tilt) * 0.85)); }
  100% { transform: translateX(calc(var(--kb) * 0.6)) rotate(calc(var(--tilt) * 0.66)); opacity: 0.66; }
`;
// Defense card — blocked: a small proud brace pulse (held its ground).
const strikeBrace = keyframes`
  0%,100% { transform: scale(1); }
  35%     { transform: scale(1.09) translateY(-4%); }
  60%     { transform: scale(1.02); }
`;
// Defense card — tie: shoved right and separates, neutral, returns.
const strikeShoveDef = keyframes`
  0%   { transform: translateX(0); }
  45%  { transform: translateX(16%) rotate(2deg); }
  100% { transform: translateX(0); }
`;
// A 2–3px panel shake at the contact moment.
const strikeShake = keyframes`
  0%,100% { transform: translate(0, 0); }
  20%     { transform: translate(-2px, 1px); }
  40%     { transform: translate(2px, -2px); }
  60%     { transform: translate(-2px, 2px); }
  80%     { transform: translate(2px, -1px); }
`;
// Impact ring at the contact point (win / tie).
const strikeImpact = keyframes`
  0%   { transform: translate(-50%, -50%) scale(0.2); opacity: 0; }
  30%  { opacity: 0.85; }
  100% { transform: translate(-50%, -50%) scale(1.9); opacity: 0; }
`;
// Shield ring flashing on the defense card (blocked).
const strikeShield = keyframes`
  0%   { transform: translate(-50%, -50%) scale(0.55); opacity: 0; }
  25%  { opacity: 0.95; }
  100% { transform: translate(-50%, -50%) scale(1.3); opacity: 0; }
`;

const STRIKE_ATTACK_KF: Record<StrikeVariant, ReturnType<typeof keyframes>> = {
  win: strikeLungeWin,
  blocked: strikeLungeBlocked,
  tie: strikeLungeTie,
};
const STRIKE_DEFENSE_KF: Record<StrikeVariant, ReturnType<typeof keyframes>> = {
  win: strikeKnockback,
  blocked: strikeBrace,
  tie: strikeShoveDef,
};

/** Knockback distance/tilt for the defense card, scaled with damage (win only).
 *  Passed via inline `style` (custom properties) — the proven pattern for CSS vars
 *  read by an Emotion keyframe (see game.carousel.tsx's --rot/--droop). */
const strikeKnockVars = (damage: number): CSSProperties =>
  ({
    "--kb": `${Math.min(22, 8 + damage * 2.5).toFixed(1)}px`,
    "--tilt": `${Math.min(12, 7 + damage).toFixed(1)}deg`,
  } as CSSProperties);

// ---------------------------------------------------------------------------
// The math beat (issue #382 — #379 battle-sequence epic). Value modifiers fly in
// as chips onto the slot's value pill (useCombatValueFx paces them through the
// battle timeline); the pill ticks up as each lands. When the combat resolves the
// comparison beat pulses the winning value gold (snuffValuePulse) and dims/cracks
// the loser — sequenced by CSS delay off the strike's contact moment.
// ---------------------------------------------------------------------------

/** A modifier chip flies in from up-right and settles onto the value pill. Its
 *  duration is CHIP_FLY_DUR (combatAnimTiming.ts), which matches CHIP_TTL_MS in
 *  combatValueFx.ts — both scaled by the SAME pace factor — so the fly-in + fade
 *  still covers exactly the window the hook keeps the chip mounted at any pace. */
const chipFly = keyframes`
  0%   { opacity: 0; transform: translate(1.5rem, -0.6rem) scale(0.7); }
  35%  { opacity: 1; transform: translate(0.45rem, -0.25rem) scale(1.08); }
  72%  { opacity: 1; transform: translate(0, 0) scale(1); }
  100% { opacity: 0; transform: translate(0, 0.15rem) scale(0.92); }
`;
/** The pill pops as its number ticks — keyed by the displayed value so each step
 *  replays it, reading as a count-up rather than a silent jump. */
const valueTick = keyframes`
  0%   { transform: scale(1); }
  45%  { transform: scale(1.3); text-shadow: 0 0 12px rgba(255,224,138,0.9); }
  100% { transform: scale(1); }
`;
/** The losing value cracks: a small shake, then desaturates and dims in place. */
const loserDim = keyframes`
  0%   { transform: translateX(0) rotate(0deg); filter: none; opacity: 1; }
  22%  { transform: translateX(-2px) rotate(-1.5deg); }
  46%  { transform: translateX(2px) rotate(1.5deg); }
  100% { transform: translateX(0) rotate(0deg); filter: grayscale(0.85) brightness(0.7); opacity: 0.5; }
`;
/** A tie's neutral two-way pulse: BOTH values flash (no gold, no dim) so an
 *  equal-values draw reads as a resolved clash, not "nothing happened" (#382
 *  0-damage regression). Parchment glow, not the winner's gold. */
const neutralPulse = keyframes`
  0%   { transform: scale(1); }
  50%  { transform: scale(1.2); text-shadow: 0 0 12px rgba(240,230,210,0.75); }
  100% { transform: scale(1); }
`;

/**
 * Synthetic sub-attack combat card (issue #288 — engine batch D; extended to chains
 * in issue #596 ↔ engine #359).
 * A `subAttack` op's attack has no catalog/deck entry (its instance is
 * `sub-attack:<fighter>`, `synthetic: true` server-side) and carries no printed text,
 * so resolveCard can't find art. Render a distinct card-shaped tile rather than the
 * raw-instance-id text fallback. The value rides the normal combat math
 * (effectiveValue) shown by the slot's detail line.
 *
 * `title`/`note` name WHICH sub-attack this is. Grievous's single droid shot keeps its
 * printed "Blast 'em!" graphic (the default), while a chain hit is labelled by the
 * PARENT card plus its index — "Hundred-Fist Rush" / "chain hit 2 of up to 3" — since
 * engine #359 lets one card open three of these in a row and the synthetic faces are
 * otherwise indistinguishable.
 */
const SubAttackFace = ({ title, note }: { title?: string; note?: string }) => (
  <Flex
    w="100%"
    h="100%"
    direction="column"
    align="center"
    justify="center"
    borderRadius="0.35rem"
    border="2px solid"
    borderColor="brand.accent"
    bg="linear-gradient(160deg, #6b2b2b, #3a1414)"
    color="brand.parchment"
    px="0.35rem"
    textAlign="center"
  >
    <Text fontFamily="BebasNeueRegular" fontSize="1.1rem" letterSpacing="0.04em" lineHeight="1.05">
      {title ?? NEUTRAL_SUB_ATTACK_NAME}
    </Text>
    <Text fontSize="0.6rem" opacity={0.8} mt="0.2rem">
      {note ?? "bonus attack"}
    </Text>
  </Flex>
);

/** One combat slot: revealed card face, own face-down commit, or a card back. */
const CombatSlot = ({
  label,
  card,
  detail,
  resolveCard,
  facedownInstance,
  facedownState,
  catalog,
  cardbackUrl,
  revealDelay = "0s",
  strikeAnimation,
  strikeVars,
  valueFx,
  comparePulse,
  subAttackFace,
  faceUp,
  width = "6.5rem",
  anim,
}: {
  label: string;
  card: ViewCombat["attackerCard"];
  detail?: string;
  resolveCard: ResolveCard;
  /** own committed instance when this slot is mine and unrevealed */
  facedownInstance: CardInstanceId | null;
  facedownState: "committed" | "deciding" | "none";
  catalog: Record<string, CardMeta>;
  /** the committing player's deck cardback, shown while their card is committed
   *  but unrevealed (#735); undefined ⇒ the gold "?" HiddenRevealBack fallback. */
  cardbackUrl?: string;
  revealDelay?: string;
  /** strike beat (#381): a lunge/knockback animation applied to the card box, plus
   *  --kb/--tilt vars scaling the defense knockback with damage. */
  strikeAnimation?: string;
  strikeVars?: CSSProperties;
  /** math beat (#382): chips flying onto the pill + the pill's ticking value.
   *  Undefined ⇒ visual-fx off / reduced motion ⇒ the pill shows the raw value. */
  valueFx?: SlotValueFx;
  /** comparison beat (#382): "gold" pulses the winning value, "dim" cracks the
   *  loser, "neutral" flashes both on a tie. */
  comparePulse?: CompareBeat;
  /** labels for a SYNTHETIC sub-attack face in this slot (#596). Ignored unless the
   *  revealed card is one; absent ⇒ the Grievous "Blast 'em!" default. */
  subAttackFace?: { title?: string; note?: string };
  /** this face is on the table because the attacker played it FACE UP (#772), with
   *  the defender still to answer — badged so nobody reads a pre-reveal face as a
   *  reveal that already happened. Every viewer sees it: both seats, spectators and
   *  the replay scrubber. */
  faceUp?: boolean;
  /** slot card width; the phone sheet shrinks it until the reveal (mobile step 3) */
  width?: string;
  /** the combat sequence's CSS clock at the player's pace (combatAnimTiming.ts),
   *  derived ONCE by CombatPanel and passed down — the flip transition, the chip
   *  fly, the compare pulse and its delay all read from here instead of a fixed
   *  1× literal, so a slower pace genuinely slows the motion, not just its dwell. */
  anim: CombatAnimTiming;
}) => (
  <Box textAlign="center">
    <Text opacity={0.6} fontSize="0.75rem" mb="0.25rem">
      {label}
    </Text>
    <Box
      w={width}
      mx="auto"
      position="relative"
      animation={strikeAnimation}
      style={strikeVars}
      sx={{ aspectRatio: "63 / 88", ...(strikeAnimation ? NO_MOTION : {}) }}
    >
      {facedownInstance ? (
        // own committed instance: YOUR card shows its face — you know what you
        // played; only the opponent's commit is hidden from you.
        <Box position="relative" w="100%" h="100%">
          <CardFace
            card={resolveCard(facedownInstance)}
            fallback={cardLabel(catalog, facedownInstance)}
          />
          <Tag position="absolute" top="-0.4rem" left="50%" transform="translateX(-50%)" size="sm">
            face-down
          </Tag>
        </Box>
      ) : (
        // Two-layer 3D flip (#735): back = the committing player's deck cardback
        // while a card is committed (dashed placeholder otherwise), front = the
        // revealed face. The container stays mounted across commit → reveal, so
        // the rotation transition IS the flip — no remount keyframe. On initial
        // mount with a card already revealed (e.g. a sub-attack arriving face up)
        // no transition fires; the face just shows. When a new combat opens, the
        // next committed card visibly flips back over (180°→0°).
        <Box w="100%" h="100%" sx={{ perspective: "600px" }}>
          <Box
            position="relative"
            w="100%"
            h="100%"
            transform={card ? "rotateY(180deg)" : "rotateY(0deg)"}
            transition={`transform ${anim.flipTransitionDur}s cubic-bezier(0.2, 0.9, 0.3, 1.1) ${revealDelay}`}
            sx={{
              transformStyle: "preserve-3d",
              "@media (prefers-reduced-motion: reduce)": { transition: "none !important" },
            }}
          >
            {/* back layer: cardback while committed, dashed placeholder otherwise */}
            <Box position="absolute" inset={0} sx={{ backfaceVisibility: "hidden" }}>
              {facedownState === "committed" ? (
                <Box position="relative" w="100%" h="100%">
                  <CardBackFace url={cardbackUrl} />
                  <Tag
                    position="absolute"
                    top="-0.4rem"
                    left="50%"
                    transform="translateX(-50%)"
                    size="sm"
                  >
                    face-down
                  </Tag>
                </Box>
              ) : (
                <Flex
                  w="100%"
                  h="100%"
                  border="1px dashed"
                  borderColor="whiteAlpha.400"
                  borderRadius="0.5rem"
                  alignItems="center"
                  justifyContent="center"
                >
                  <Text fontSize="0.7rem" opacity={0.6}>
                    {facedownState === "deciding" ? "deciding…" : "no card"}
                  </Text>
                </Flex>
              )}
            </Box>
            {/* front layer: the revealed face (or sub-attack synthetic face) */}
            <Box
              position="absolute"
              inset={0}
              transform="rotateY(180deg)"
              sx={{ backfaceVisibility: "hidden" }}
            >
              {card &&
                (isSubAttackInstance(card.instance) ? (
                  <SubAttackFace title={subAttackFace?.title} note={subAttackFace?.note} />
                ) : (
                  <CardFace card={resolveCard(card.instance)} fallback={cardLabel(catalog, card.instance)} />
                ))}
            </Box>
          </Box>
        </Box>
      )}
      {/* FACE-UP badge (#772 ↔ engine #555). The slot already knows how to draw a
          pre-reveal face — a sub-attack and a linked effect attack have arrived that
          way for ages — but a face-up commit is a HAND card, and without a marker the
          defender reads their opponent's still-undefended attack as a reveal that has
          already happened. Drawn OUTSIDE the flip container (whose front layer is
          mirrored) so it reads right way round, and mirroring the "face-down" tag's
          placement so the two states occupy the same spot. */}
      {faceUp && card && (
        <Tag
          position="absolute"
          top="-0.4rem"
          left="50%"
          transform="translateX(-50%)"
          size="sm"
          zIndex={2}
          bg="#1F6B2A"
          color="#F2EAD3"
          cursor="help"
          title={FACE_UP_TITLE}
          aria-label={FACE_UP_TITLE}
        >
          {FACE_UP_BADGE}
        </Tag>
      )}
    </Box>
    {card && (
      // The value row is a positioning context: chips fly in beside the pill, and
      // the pill's number ticks (valueFx.displayValue) up to the effective value.
      <Flex position="relative" justify="center" align="center" h="1.4rem">
        {/* modifier chips flying onto the pill (issue #382) */}
        {(valueFx?.chips ?? []).map((chip) => (
          <Box
            key={chip.key}
            position="absolute"
            left="50%"
            bottom="100%"
            transform="translateX(-50%)"
            px="0.4rem"
            py="0.05rem"
            mb="0.1rem"
            borderRadius="999px"
            whiteSpace="nowrap"
            fontFamily="SpaceGrotesk"
            fontSize="0.62rem"
            fontWeight="bold"
            letterSpacing="0.02em"
            color={chip.delta < 0 ? "#ff9a8a" : "brand.accent"}
            bg="rgba(20,16,14,0.92)"
            border="1px solid"
            borderColor={chip.delta < 0 ? "rgba(255,120,90,0.6)" : "rgba(224,168,46,0.6)"}
            boxShadow="0 2px 8px rgba(0,0,0,0.6)"
            pointerEvents="none"
            zIndex={3}
            animation={`${chipFly} ${anim.chipFlyDur}s cubic-bezier(0.2, 0.8, 0.3, 1) both`}
            sx={NO_MOTION}
            title={chip.source ? cardLabel(catalog, chip.source) : undefined}
          >
            {chip.label}
          </Box>
        ))}
        <Text
          // Keyed by the displayed value so each tick replays the pop (count-up feel).
          key={valueFx?.displayValue ?? card.effectiveValue}
          fontSize="0.95rem"
          fontWeight="bold"
          color="brand.accent"
          animation={
            comparePulse === "gold"
              ? `${snuffValuePulse} ${anim.compareDur.gold}s ease-out ${anim.compareDelay}s both`
              : comparePulse === "dim"
                ? `${loserDim} ${anim.compareDur.dim}s ease-out ${anim.compareDelay}s both`
                : comparePulse === "neutral"
                  ? `${neutralPulse} ${anim.compareDur.neutral}s ease-out ${anim.compareDelay}s both`
                  : valueFx?.displayValue != null
                    ? `${valueTick} ${anim.valueTickDur}s ease-out both`
                    : undefined
          }
          sx={comparePulse || valueFx?.displayValue != null ? NO_MOTION : undefined}
        >
          {/* One text node (#1608): the boost suffix appearing beside a bare
              value node trips React under browser translation. */}
          {`${valueFx?.displayValue ?? card.effectiveValue}${card.boosts.length ? ` (+${card.boosts.length} boost)` : ""}`}
        </Text>
      </Flex>
    )}
    {detail && (
      <Text fontSize="0.75rem" opacity={0.7}>
        {detail}
      </Text>
    )}
  </Box>
);

/** A decorative ring flashed at the strike's contact point / on the blocked card.
 *  `pointerEvents="none"`; mounts with the strike so its animation plays once. */
const StrikeRing = ({
  variant,
  delay,
  dur,
  left,
}: {
  variant: StrikeVariant;
  delay: number;
  /** the ring's own animation duration (STRIKE_RING_DUR, scaled by pace). */
  dur: number;
  left: string;
}) => {
  const shield = variant === "blocked";
  return (
    <Box
      position="absolute"
      top="42%"
      left={left}
      w="2.6rem"
      h="2.6rem"
      borderRadius="50%"
      border={shield ? "3px solid #6fd3c6" : "3px solid #f0c14b"}
      boxShadow={shield ? "0 0 16px rgba(111,211,198,0.7)" : "0 0 16px rgba(240,193,75,0.7)"}
      pointerEvents="none"
      zIndex={2}
      opacity={0}
      animation={`${shield ? strikeShield : strikeImpact} ${dur}s ease-out ${delay}s both`}
      sx={NO_MOTION}
    />
  );
};

/**
 * Combat windows for the panel ticker (issue #380). The two COMMIT_* stages
 * collapse into a leading pre-reveal "commit" state; HERO_POST/CLEANUP fold into
 * the trailing "after". The named windows mirror the resolution order the engine
 * walks (IMMEDIATELY → DURING → DAMAGE → AFTER, ViewCombat.stage in protocol.ts).
 */
const COMBAT_WINDOWS = ["commit", "immediately", "during", "damage", "after"] as const;

const combatWindowIndex = (stage: ViewCombat["stage"]): number => {
  switch (stage) {
    case "COMMIT_ATTACK":
    case "COMMIT_DEFENSE":
      return 0;
    case "IMMEDIATELY":
      return 1;
    case "DURING":
      return 2;
    case "DAMAGE":
      return 3;
    case "AFTER":
    case "HERO_POST":
    case "CLEANUP":
      return 4;
    default:
      return 0;
  }
};

/** Compact one-row ticker of the combat windows: active lit, past dimmed. */
const CombatStageTicker = ({ stage }: { stage: ViewCombat["stage"] }) => {
  const active = combatWindowIndex(stage);
  return (
    <Flex mt="0.5rem" justifyContent="center" alignItems="center" gap="0.3rem" flexWrap="wrap">
      {COMBAT_WINDOWS.map((w, i) => (
        <Fragment key={w}>
          {i > 0 && (
            <Text fontSize="0.55rem" opacity={0.3} aria-hidden>
              ›
            </Text>
          )}
          <Text
            fontFamily="SpaceGrotesk"
            fontSize="0.6rem"
            letterSpacing="0.08em"
            textTransform="uppercase"
            fontWeight={i === active ? "bold" : "normal"}
            color={i === active ? "brand.accent" : "brand.parchment"}
            opacity={i === active ? 1 : i < active ? 0.5 : 0.28}
          >
            {w}
          </Text>
        </Fragment>
      ))}
    </Flex>
  );
};

/** The reveal beat + running combat math, straight from the server view. The
 *  strike beat (#381) rides on top: when `strike` is set, the attack card lunges
 *  and slams the defense card, the panel shakes, and a ring flashes — all sequenced
 *  by CSS delay off the flip and gated on the caller (visual-fx off ⇒ null). Every
 *  one of those durations/delays is derived ONCE from `factor` via
 *  `scaledCombatAnimTiming` (combatAnimTiming.ts) and threaded down, so a slower
 *  Combat pace genuinely slows the motion, not just how long the panel lingers
 *  after it. The stage ticker (#380) sits below the slots; the outcome line reads
 *  from combatOutcome.ts (incl. the no-winner case, #545). */
const CombatPanel = ({
  combat,
  catalog,
  resolveCard,
  you,
  selfCommitted,
  attackerCardbackUrl,
  defenderCardbackUrl,
  strike,
  valueFx,
  clashRef,
  chain,
  subAttackName,
  effectAttack,
  defenderCallout,
  attackerCallout,
  compact = false,
  collapsed = false,
  fighterName,
  factor = 1,
}: {
  combat: ViewCombat;
  catalog: Record<string, CardMeta>;
  resolveCard: ResolveCard;
  you: PlayerView["you"];
  selfCommitted: CardInstanceId | null;
  /** each side's deck cardback for the face-down slot (#735) — resolved by the
   *  caller from the SAME combat this panel renders (may be the frozen hold
   *  snapshot, not the live view's). */
  attackerCardbackUrl?: string;
  defenderCardbackUrl?: string;
  strike?: CombatStrike | null;
  /** math beat (#382): per-role chips + ticking pill value (undefined ⇒ off). */
  valueFx?: CombatValueFx;
  /** the clash point (seam between the cards) — the arc launches from here. The
   *  page owns the ref and reads its rect at launch time (#382). */
  clashRef?: React.Ref<HTMLDivElement>;
  /** live sub-attack CHAIN progress (#596 ↔ engine #359), when this combat is a
   *  synthetic followup: names the parent card and which hit of the chain this is.
   *  Null/undefined for an ordinary combat and for a lone unnamed sub-attack. */
  chain?: SubAttackChainProgress | null;
  /** printed name of the synthetic sub-attack card ("UNLOAD!", "COVER FIRE", …), from
   *  the parent card (#1731); absent ⇒ the neutral "Bonus attack". */
  subAttackName?: string;
  /** effect-initiated attack marker (#671 ↔ engine #463, protocol v32): this combat
   *  was opened by `{op:'attackWith'}` with a LINKED printed card, outside any
   *  action. Null/undefined for every declared combat. */
  effectAttack?: EffectAttackTag | null;
  /** the defender is not the fighter that was attacked. Two ways in: a card moved
   *  the DEFENDING FIGHTER mid-combat (#681 ↔ engine #494, protocol v34 — Ripley's
   *  *GET BEHIND ME*), or the combat OPENED against a fighter the attacker never
   *  declared against (#694 — Grievous's Multi-Arm Barrage Combat 2, whose target
   *  is picked at commit time). Either way the cards do not move — the slots below
   *  are unchanged — which is precisely why the panel has to say it in words. The
   *  caller picks the wording; this just draws it. Null for an ordinary combat. */
  defenderCallout?: { tag: string; full: string } | null;
  /** v36 attacker takeover tag ("<name> attacks instead"). */
  attackerCallout?: { tag: string; full: string } | null;
  /** phone sheet (mobile step 3): smaller slots until the reveal, so the card
   *  picker under the panel still fits, plus a "who attacks whom" line. */
  compact?: boolean;
  /** issue #1703: hidden (not unmounted, so no beat replays) while the look-at-their-
   *  hand picker is up — the hand needs the dock's height more than the summary does. */
  collapsed?: boolean;
  fighterName?: (id: FighterId) => string;
  /** Combat pace (lib/pro/pace.ts) as a plain multiplier — 1 = today's pace. The
   *  ONE place the panel derives its CSS clock (combatAnimTiming.ts) from the
   *  player's setting; every animation below reads from `anim` instead of a fixed
   *  1× literal, so a slower pace stretches the motion itself, not just how long
   *  the panel stays mounted (that's combatTiming.ts, a separate clock). */
  factor?: number;
}) => {
  const attackerCommitted = combat.stage !== "COMMIT_ATTACK";
  const pastReveal = !["COMMIT_ATTACK", "COMMIT_DEFENSE"].includes(combat.stage);
  // The attacker played their card FACE UP (#772 ↔ engine #555): it is on the table,
  // public to everyone, with the defender still to choose. Inferred from the view's
  // shape — the wire carries no marker — by the one shared helper.
  const faceUpAttack = isFaceUpPreRevealAttack(combat);
  const anim = scaledCombatAnimTiming(factor);
  const attackAnim = strike
    ? `${STRIKE_ATTACK_KF[strike.variant]} ${anim.strikeLungeDur}s cubic-bezier(0.3, 0, 0.2, 1) ${anim.strikeDelay}s both`
    : undefined;
  const defenseAnim = strike
    ? `${STRIKE_DEFENSE_KF[strike.variant]} ${anim.strikeReactDur}s cubic-bezier(0.2, 0.8, 0.3, 1) ${anim.strikeContactDelay}s both`
    : undefined;
  // The panel shakes at the contact moment; the ring flashes there too. Blocked
  // flashes a shield on the defense card (right), win/tie an impact ring at the seam.
  const ring = strike ? (
    <StrikeRing
      variant={strike.variant}
      delay={anim.strikeContactDelay}
      dur={anim.strikeRingDur}
      left={strike.variant === "blocked" ? "72%" : "50%"}
    />
  ) : null;
  return (
    <Box
      bg="brand.surface"
      border="1px solid"
      borderColor="whiteAlpha.300"
      borderRadius="0.5rem"
      p="0.75rem"
      position="relative"
      display={collapsed ? "none" : undefined}
      data-testid="pro-combat-panel"
      animation={
        strike ? `${strikeShake} ${anim.strikeShakeDur}s ease-in-out ${anim.strikeContactDelay}s both` : undefined
      }
      sx={strike ? NO_MOTION : undefined}
    >
      {/* The tag row wraps: a combat can wear several of these at once (chain +
          effect-attack + "now defending: <fighter>"), and the redirect tag is the
          long one — a name it cannot fit is a name the defender cannot read. */}
      <Flex gap="0.5rem" alignItems="center" mb="0.5rem" flexWrap="wrap">
        <Tag colorScheme="red" size="sm">
          COMBAT
        </Tag>
        {/* Chain progress (#596): engine #359's followup queue can open up to three
            of these back to back, each with its own defense window. Without an
            ordinal the defender cannot tell hit 2 from hit 3 — the synthetic faces
            are identical and the card that opened them is long gone from the table. */}
        {chain && (
          <Tag size="sm" bg="#B3232C" color="#FDF3E3" letterSpacing="0.03em">
            {chain.text}
          </Tag>
        )}
        {/* Effect-initiated attack (#671 ↔ engine #463). Every other combat on this
            panel was DECLARED by someone spending an action; this one opened on a
            turn edge with nothing declared, and its attack card is printed on
            another card rather than drawn — a defender who cannot find it in the
            opponent's 30 needs to be told why. The face itself needs no special
            path: the engine sends it face UP at COMMIT_DEFENSE, same as a drained
            sub-attack, and it resolves art through the ordinary catalog+snapshot
            route off the deck's `extraCards`. */}
        {effectAttack && (
          <Tag
            size="sm"
            bg="#1F6B2A"
            color="#F2EAD3"
            letterSpacing="0.03em"
            cursor="help"
            title={effectAttack.title}
            aria-label={effectAttack.title}
          >
            {effectAttack.text}
          </Tag>
        )}
        {/* Defender substitution (#681 ↔ engine #494, protocol v34). The combat
            card slots do NOT move with the fighter — the committed defense card
            stays where it was — so without this tag the only sign that a
            different figure is about to eat the damage is the board arrow
            quietly re-pointing between two frames. */}
        {attackerCallout && (
          <Tag
            size="sm"
            bg="#3B1D63"
            color="#F2EAD3"
            letterSpacing="0.03em"
            cursor="help"
            title={attackerCallout.full}
            aria-label={attackerCallout.full}
          >
            {attackerCallout.tag}
          </Tag>
        )}
        {defenderCallout && (
          <Tag
            size="sm"
            bg="#3B1D63"
            color="#F2EAD3"
            letterSpacing="0.03em"
            cursor="help"
            title={defenderCallout.full}
            aria-label={defenderCallout.full}
          >
            {defenderCallout.tag}
          </Tag>
        )}
      </Flex>
      {/* The defense picker's whole reason to exist (#772): when the attack was played
          FACE UP the defender is choosing with information, so the panel says WHAT they
          are defending against in words, above their hand, instead of making them read
          it off a card face they have never been shown before the reveal. "printed" is
          literal — `effectiveValue` at COMMIT_DEFENSE carries no boosts, and a hidden
          ability boost is deliberately invisible on the wire. */}
      {faceUpAttack && combat.defenderPlayer === you && combat.attackerCard && (
        <Text
          fontSize="0.8rem"
          mb="0.5rem"
          textAlign="center"
          color="brand.parchment"
          opacity={0.85}
        >
          Played face up: {cardTitle(catalog, combat.attackerCard.instance)} — printed value{" "}
          {combat.attackerCard.effectiveValue}. Choose your defense knowing it.
        </Text>
      )}
      {compact && fighterName && (
        <Text fontSize="0.85rem" fontWeight={700} mb="0.35rem" noOfLines={2}>
          {fighterName(combat.attacker)}{" "}
          <Text as="span" color="#E36B6B" fontWeight={600}>
            attacks
          </Text>{" "}
          {fighterName(combat.target)}
        </Text>
      )}
      <Flex gap="1rem" justifyContent="center" position="relative">
        <CombatSlot
          label="attack"
          width={compact && !pastReveal ? "5.25rem" : undefined}
          card={combat.attackerCard}
          faceUp={faceUpAttack}
          resolveCard={resolveCard}
          facedownInstance={
            !combat.attackerCard && combat.attackerPlayer === you ? selfCommitted : null
          }
          facedownState={attackerCommitted ? "committed" : "deciding"}
          catalog={catalog}
          cardbackUrl={attackerCardbackUrl}
          subAttackFace={
            chain
              ? {
                  title: subAttackName ?? chain.label,
                  note: `chain hit ${chain.hit}${chain.max ? ` of up to ${chain.max}` : ""}`,
                }
              : { title: subAttackName }
          }
          strikeAnimation={attackAnim}
          valueFx={valueFx?.ATTACK}
          comparePulse={comparePulseFor(strike?.variant, "ATTACK")}
          anim={anim}
        />
        <CombatSlot
          label="defense"
          width={compact && !pastReveal ? "5.25rem" : undefined}
          card={combat.defenderCard}
          revealDelay={`${anim.defenseFlipDelay}s`}
          resolveCard={resolveCard}
          facedownInstance={
            !combat.defenderCard && combat.defenderPlayer === you && !pastReveal ? selfCommitted : null
          }
          facedownState={combat.stage === "COMMIT_DEFENSE" ? "deciding" : pastReveal ? "none" : "committed"}
          catalog={catalog}
          cardbackUrl={defenderCardbackUrl}
          strikeAnimation={defenseAnim}
          strikeVars={strike?.variant === "win" ? strikeKnockVars(strike.damage) : undefined}
          valueFx={valueFx?.DEFENSE}
          comparePulse={comparePulseFor(strike?.variant, "DEFENSE")}
          anim={anim}
        />
        {ring}
        {/* Clash point — the seam between the two cards. Zero-size marker whose
            viewport rect is the arc's launch origin (#382). */}
        <Box
          ref={clashRef}
          position="absolute"
          top="42%"
          left="50%"
          w="1px"
          h="1px"
          pointerEvents="none"
        />
      </Flex>
      <CombatStageTicker stage={combat.stage} />
      {combat.outcome && (
        // A no-winner resolve (UNKNOWN — the Doppelgänger, engine #303) used to be
        // suppressed here, so the panel went silent on a mechanic whose whole point
        // is the stalemate. It now says so, in the muted steel of the neutral
        // "tie" strike variant rather than the plain bold of a decided combat.
        <Text
          textAlign="center"
          mt="0.5rem"
          fontWeight="bold"
          color={isNoWinner(combat.outcome) ? "#B8C4CE" : undefined}
        >
          {combatOutcomeBannerText(combat.outcome, combat.attackDamageDealt)}
        </Text>
      )}
    </Box>
  );
};

// ---------------------------------------------------------------------------
// The damage arc (issue #382 — #379 battle-sequence epic). One fixed-position
// projectile per resolved hit, arcing from the panel clash point down to the
// defender's token. Both endpoints are viewport px CAPTURED AT LAUNCH by useGameFx
// (correct under the board's zoom/pan transform, where board coords are not), so
// this layer just tweens between two frozen points along a quadratic bézier. The
// board `−N` / ring / hit sound are delayed to the landing by useGameFx, so no
// duplicate is spawned here. framer-motion drives the flight (the epic sanctions it
// for genuine springs/paths); the whole layer is absent when there are no arcs.
// ---------------------------------------------------------------------------

/** Sample a quadratic bézier (P0→P2, control lifted above the midpoint so the shot
 *  arcs) into N viewport points for framer-motion keyframe arrays. */
const arcPoints = (from: DamageArc["from"], to: DamageArc["to"], n = 18) => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  // Control point: midpoint, lifted UP (screen y−) by a fraction of the span so the
  // projectile lobs rather than sliding straight; clamped so long shots don't balloon.
  const cx = (from.x + to.x) / 2;
  const cy = (from.y + to.y) / 2 - Math.min(220, dist * 0.28 + 40);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const mt = 1 - t;
    xs.push(mt * mt * from.x + 2 * mt * t * cx + t * t * to.x);
    ys.push(mt * mt * from.y + 2 * mt * t * cy + t * t * to.y);
  }
  return { xs, ys };
};

const DamageArcLayer = ({ arcs }: { arcs: DamageArc[] }) => {
  if (arcs.length === 0) return null;
  return (
    <Box position="fixed" inset="0" pointerEvents="none" zIndex={205}>
      {arcs.map((arc) => {
        const { xs, ys } = arcPoints(arc.from, arc.to);
        const dur = arc.flightMs / 1000;
        return (
          <motion.div
            key={arc.key}
            style={{ position: "fixed", top: 0, left: 0, willChange: "transform" }}
            initial={{ x: arc.from.x, y: arc.from.y, opacity: 0, scale: 0.6 }}
            animate={{
              x: xs,
              y: ys,
              // pop in on launch, hold, then a touch bigger as it lands
              opacity: [0, 1, 1, 1],
              scale: [0.6, 1.1, 1, arc.heavy ? 1.25 : 1.1],
            }}
            // ease-in so it accelerates into the token like a thrown blow
            transition={{ duration: dur, ease: "easeIn", opacity: { duration: dur * 0.3 } }}
          >
            <Box
              transform="translate(-50%, -50%)"
              px={arc.heavy ? "0.6rem" : "0.5rem"}
              py="0.1rem"
              borderRadius="999px"
              fontFamily="BebasNeueRegular"
              fontSize={arc.heavy ? "1.7rem" : "1.35rem"}
              fontWeight="bold"
              lineHeight="1"
              color="#fff"
              bg="rgba(200,40,40,0.92)"
              border="2px solid #ff7a5c"
              boxShadow="0 0 18px rgba(255,90,60,0.85), 0 2px 6px rgba(0,0,0,0.7)"
              whiteSpace="nowrap"
            >
              −{arc.amount}
            </Box>
          </motion.div>
        );
      })}
    </Box>
  );
};

// ---------------------------------------------------------------------------
// Pre-join lobby — hero select (T-021)
// ---------------------------------------------------------------------------

const agoLabel = (ts: number) => {
  const mins = Math.max(1, Math.round((Date.now() - ts) / 60_000));
  if (mins < 60) return `${mins}m ago`;
  return `${Math.round(mins / 60)}h ago`;
};

/** server hero id -> pretty display fallback ('king-kong' -> 'King Kong') */
const prettyHeroId = (heroId: string) =>
  heroId
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

const heroNameOf = (heroes: HeroListing[] | null, heroId: string | null) => {
  if (!heroId) return null;
  return heroes?.find((h) => h.heroId === heroId)?.name ?? prettyHeroId(heroId);
};

const viewHeroIdOf = (view: PlayerView, player: PlayerId): string | null =>
  view.players.find((p) => p.id === player)?.heroId ??
  (view.self.id === player ? view.self.heroId : null) ??
  (view.opponent?.id === player ? view.opponent.heroId : null);

const playerLabel = (view: PlayerView, player: PlayerId): string => {
  if (player === view.you) return "your";
  return view.players.length === 2 ? "opponent's" : `${player.toUpperCase()}'s`;
};

/**
 * Community-deck metadata (author, likes, cardback) for a server hero via the
 * deck-id bridge. Every /pro hero originates as a fan deck on unmatched.cards —
 * the tile credits its author and links back to the source listing.
 */
const heroDeckMeta = (heroId: string): PopularDeckMeta | undefined => {
  const deckId = HERO_DECK_IDS[heroId];
  return POPULAR_DECKS.find((d) => d.id === deckId);
};

const LabDeckTag = () => (
  <Tag
    size="sm"
    variant="subtle"
    bg="rgba(224,168,46,0.24)"
    color="brand.accent"
    border="1px solid rgba(224,168,46,0.35)"
    borderRadius="999px"
    fontFamily="SpaceGrotesk"
    fontSize="0.58rem"
    fontWeight={700}
    letterSpacing="0.12em"
    textTransform="uppercase"
    px="0.45rem"
    py="0.05rem"
    boxShadow="0 2px 6px rgba(0,0,0,0.35)"
  >
    In the lab
  </Tag>
);

/**
 * The tile-corner lab marker (#768). `LabDeckTag` above spells "In the lab" and
 * is ~9rem wide — on a 5.25rem roster tile it reads as a banner laid across the
 * art, swallowing the name strip on the busiest cards (Boba Fett, Ellen Ripley,
 * Appa). The tile gets this three-letter pill instead; the full tag stays on the
 * splash panel and in HeroPreviewModal where there is room for the words.
 */
const LabCornerPill = () => (
  <Box
    position="absolute"
    top="5px"
    right="5px"
    zIndex={3}
    px="5px"
    py="2px"
    borderRadius="4px"
    bg="rgba(224,168,46,0.92)"
    color="brand.surfaceDim"
    fontFamily="SpaceGrotesk"
    fontSize="8px"
    fontWeight={600}
    letterSpacing="0.08em"
    lineHeight="1"
    pointerEvents="none"
  >
    LAB
  </Box>
);

/**
 * Playtest-tier fighter. The server's own `tier` is authoritative when it sends
 * one; the client deck table is the fallback for servers that predate it (and
 * is what the "In the lab" section is counted from today).
 */
const isLabHero = (hero: HeroListing) =>
  hero.tier === "lab" || !!heroDeckMeta(hero.heroId)?.lab;

// --- roster sorting (#768) --------------------------------------------------

type RosterSort = "az" | "recent" | "newest";
const ROSTER_SORTS: { v: RosterSort; label: string }[] = [
  { v: "az", label: "A\u2013Z" },
  { v: "recent", label: "Recently played" },
  { v: "newest", label: "Newest" },
];

/**
 * "Newest" order. There is no per-deck ship date on the wire or in the deck
 * table, but POPULAR_DECKS is append-ordered — every wire-a-deck ticket pushes
 * its entry onto the end — so a deck's index in it IS its arrival order. A hero
 * with no deck-table row (a server-only listing) has no arrival order and sorts
 * last, then alphabetically.
 */
const DECK_ARRIVAL = new Map(POPULAR_DECKS.map((d, i) => [d.id, i]));
const arrivalOf = (hero: HeroListing) =>
  DECK_ARRIVAL.get(HERO_DECK_IDS[hero.heroId] ?? "") ?? -1;

const byName = (a: HeroListing, b: HeroListing) => a.name.localeCompare(b.name);

/** Order a roster group. A–Z is the default and the tie-break for the others. */
const sortRoster = (
  heroes: HeroListing[],
  sort: RosterSort,
  recentHeroIds: string[],
): HeroListing[] => {
  const list = [...heroes];
  if (sort === "newest") return list.sort((a, b) => arrivalOf(b) - arrivalOf(a) || byName(a, b));
  if (sort === "recent") {
    const rank = (h: HeroListing) => {
      const i = recentHeroIds.indexOf(h.heroId);
      return i === -1 ? Number.MAX_SAFE_INTEGER : i;
    };
    return list.sort((a, b) => rank(a) - rank(b) || byName(a, b));
  }
  return list.sort(byName);
};

// --- stage splash preview (#768) --------------------------------------------

/**
 * What the splash panel is previewing while a board tile is hovered/focused.
 * `random` has no board behind it yet (it rolls at create time), so it previews
 * the pool text the tile used to carry as a tooltip.
 */
type StagePreview =
  | { kind: "random"; pool: string }
  | { kind: "board"; entry: MapCatalogEntry };

/**
 * Provenance word for a board, read off the image the catalog already ships:
 * `/maps/legacy-*` are the original Unbrewed boards, `/maps/community-*` the
 * fan battlefields. Anything else stays an unqualified "board" rather than
 * claiming a lineage we can't see.
 */
const boardKindWord = (entry: MapCatalogEntry): string => {
  const url = entry.map.meta.imageUrl ?? entry.thumbnailUrl ?? "";
  if (url.includes("/maps/legacy-")) return "Legacy board";
  if (url.includes("/maps/community-")) return "Community board";
  return "Board";
};

const boardSpaceCount = (entry: MapCatalogEntry) => entry.map.spaces.length;
const boardSeatCount = (entry: MapCatalogEntry) => entry.map.meta.maxPlayers;
const boardHasItemsOn = (entry: MapCatalogEntry) => (entry.map.items?.length ?? 0) > 0;

const skeletonPulse = keyframes`
  0%, 100% { opacity: 0.35; }
  50%      { opacity: 0.7; }
`;

// Character-select micro-interactions (issue #301). All three are decorative and
// disabled under prefers-reduced-motion via NO_MOTION below.
const namePop = keyframes`
  0%   { transform: skewX(-4deg) scale(1.14); }
  100% { transform: skewX(-4deg) scale(1); }
`;
const tokenStamp = keyframes`
  0%   { transform: rotate(-8deg) scale(1.9); opacity: 0; }
  100% { transform: rotate(-8deg) scale(1); opacity: 1; }
`;
const createArm = keyframes`
  0%   { transform: scale(1); }
  40%  { transform: scale(1.06); box-shadow: 0 4px 0 #8a6420, 0 0 34px rgba(224,168,46,0.65); }
  100% { transform: scale(1); }
`;
/** Spread into an animated element's `sx` to honor prefers-reduced-motion. */
const NO_MOTION = {
  "@media (prefers-reduced-motion: reduce)": { animation: "none !important" },
} as const;

/** Board tiles the setup rail shows inline; the rest live in the popover (#768). */
const RAIL_STAGE_TILES = 3;
/** Tiles in the roster's "Recently played" row (#768) — exactly one row. */
const RECENT_ROSTER_TILES = 4;
/**
 * Roster mosaic columns. Eight across on the desktop rail layout (the redesign
 * mockup's grid); below it the tiles keep their old intrinsic minimum so a
 * phone gets four and a tablet as many as fit.
 */
const ROSTER_GRID_COLUMNS = {
  base: "repeat(auto-fill, minmax(5.25rem, 1fr))",
  lg: "repeat(7, minmax(0, 1fr))",
  xl: "repeat(8, minmax(0, 1fr))",
} as const;

/** Gold selection ring for a locked roster tile (brand.accent = #E0A82E). */
const GOLD_RING = "0 0 0 2px #E0A82E, 0 0 18px rgba(224,168,46,0.4)";
/** Matched mode's P2 token (the partner's pick), teal like the presence pill. */
const P2_TEAL = "#39B7A8";
/** Teal used for the viewer's own team/seat, matching CreateSeats + #195/#201. */
const ALLY_ACCENT = "#39B7A8";

const STRIP_LBL = {
  fontFamily: "SpaceGrotesk",
  fontSize: "0.6rem",
  letterSpacing: "0.16em",
  color: "whiteAlpha.600",
  whiteSpace: "nowrap" as const,
};

const StatPip = ({ icon, label }: { icon: ReactNode; label: string }) => (
  <Flex align="center" gap="0.25rem" fontSize="0.8rem" fontWeight="bold">
    {icon}
    <Text sx={{ fontVariantNumeric: "tabular-nums" }}>{label}</Text>
  </Flex>
);

// --- Character-select building blocks (issue #301) --------------------------

/** the roster's attack-style filter buckets. `melee` also covers LUNGE, mirroring
 *  the tile/splash icon rule (bow = RANGED, sword = everything else). */
type ReachFilter = "all" | "melee" | "ranged";
const reachIsRanged = (reach: HeroListing["reach"]) => reach === "RANGED";
const matchesReachFilter = (hero: HeroListing, f: ReachFilter) =>
  f === "all" || (f === "ranged" ? reachIsRanged(hero.reach) : !reachIsRanged(hero.reach));
const reachWord = (reach: HeroListing["reach"]) =>
  reach === "RANGED" ? "ranged" : reach === "LUNGE" ? "lunge" : "melee";

// icon held as a component (not a JSX element) so nothing renders at module
// scope — the render-fuzz harness imports this file with a classic JSX runtime.
const REACH_FILTERS: { v: ReachFilter; label: string; Icon?: typeof TbSword }[] = [
  { v: "all", label: "All" },
  { v: "melee", label: "Melee", Icon: TbSword },
  { v: "ranged", label: "Ranged", Icon: TbBow },
];

/**
 * One compact roster tile — art + name strip only (per-tile stats/credit/version
 * moved to the splash panel). Hovering/focusing previews it in the splash;
 * clicking locks it (gold ring + a P1 token that stamps in).
 */
const RosterTile = ({
  hero,
  selected,
  onSelect,
  onHover,
  pip,
  last = false,
  partnerPick = null,
}: {
  hero: HeroListing;
  selected: boolean;
  onSelect: () => void;
  onHover: () => void;
  /** #1542: the host of an open lobby on this hero, as an 18px pip top-right */
  pip?: QuickPlayAvatar;
  /** #1542: the most recent entry in Recently played — a "LAST" badge top-left */
  last?: boolean;
  /** matched mode: the partner has this fighter on their picker — a P2 token top-right */
  partnerPick?: { ready: boolean } | null;
}) => {
  const deck = heroDeckMeta(hero.heroId);
  const cardback = deck?.cardbackUrl;
  return (
    <Box
      as="button"
      type="button"
      onClick={onSelect}
      onMouseEnter={onHover}
      onFocus={onHover}
      aria-pressed={selected}
      aria-label={deck ? `${hero.name} by ${deck.author}` : hero.name}
      position="relative"
      w="100%"
      sx={{ aspectRatio: "1" }}
      borderRadius="0.5rem"
      overflow="hidden"
      border="1px solid"
      borderColor="blackAlpha.500"
      bg="brand.surface"
      bgImage={cardback ? `url("${cardback}")` : undefined}
      bgSize="cover"
      bgPos="center"
      transition="transform 0.12s ease, box-shadow 0.12s ease"
      boxShadow={selected ? GOLD_RING : "0 2px 5px rgba(0,0,0,0.35)"}
      _hover={{ transform: "scale(1.06)", zIndex: 2, boxShadow: "0 8px 18px rgba(0,0,0,0.55)" }}
      _focusVisible={{ outline: "2px solid", outlineColor: "brand.accent", outlineOffset: "2px" }}
    >
      {selected && (
        <Flex
          position="absolute"
          top="0.3rem"
          left="0.3rem"
          zIndex={3}
          w="1.4rem"
          h="1.4rem"
          borderRadius="50%"
          bg="brand.accent"
          color="brand.surfaceDim"
          align="center"
          justify="center"
          fontFamily="BebasNeueRegular"
          fontSize="0.7rem"
          boxShadow="0 2px 5px rgba(0,0,0,0.5)"
          sx={{ transform: "rotate(-8deg)", animation: `${tokenStamp} 0.22s ease`, ...NO_MOTION }}
        >
          P1
        </Flex>
      )}
      {(deck?.lab || hero.tier === "lab") && <LabCornerPill />}
      {last && !selected && (
        <Box
          as="span"
          data-testid="roster-last"
          position="absolute"
          top="0.3rem"
          left="0.3rem"
          zIndex={3}
          px="0.28rem"
          py="0.1rem"
          borderRadius="3px"
          bg="brand.accent"
          color="brand.surfaceDim"
          fontFamily="SpaceGrotesk"
          fontWeight={600}
          fontSize="0.5rem"
          letterSpacing="0.06em"
          textTransform="uppercase"
        >
          Last
        </Box>
      )}
      {partnerPick && (
        <Flex
          data-testid="roster-p2"
          data-ready={partnerPick.ready || undefined}
          position="absolute"
          top="0.3rem"
          right="0.3rem"
          zIndex={3}
          h="1.4rem"
          minW="1.4rem"
          px={partnerPick.ready ? "0.35rem" : 0}
          borderRadius="999px"
          bg={partnerPick.ready ? "brand.positive" : P2_TEAL}
          color="brand.surfaceDim"
          align="center"
          justify="center"
          gap="0.15rem"
          fontFamily="BebasNeueRegular"
          fontSize="0.7rem"
          boxShadow={partnerPick.ready ? "0 0 0 2px rgba(47,158,104,0.45), 0 0 12px rgba(47,158,104,0.8)" : "0 2px 5px rgba(0,0,0,0.5)"}
          sx={{ transform: "rotate(8deg)", animation: `${tokenStamp} 0.22s ease`, ...NO_MOTION }}
        >
          {`P2${partnerPick.ready ? " ✓" : ""}`}
        </Flex>
      )}
      {pip && !partnerPick && (
        <Box as="span" data-testid="roster-pip" position="absolute" top="0.3rem" right="0.3rem" zIndex={3}>
          <AvatarDisc avatar={pip} size={18} ring="rgba(0,0,0,0.6)" />
        </Box>
      )}
      <Text
        position="absolute"
        left="0"
        right="0"
        bottom="0"
        px="0.3rem"
        pt="0.6rem"
        pb="0.25rem"
        fontFamily="BebasNeueRegular"
        fontSize="0.72rem"
        letterSpacing="0.04em"
        lineHeight="1.1"
        textAlign="center"
        noOfLines={2}
        textShadow="0 1px 3px rgba(0,0,0,0.95)"
        bgGradient="linear(to-t, rgba(10,4,12,0.92), rgba(10,4,12,0))"
      >
        {/* Reflavored/baseline decks (only reachable under ?debug) keep the ★ so
            they read apart from their identically-named spice replacement. */}
        {hero.name}
        {hero.tier === "reflavored" ? " ★" : ""}
      </Text>
    </Box>
  );
};

/**
 * A roster section rule (#768): "BALANCED DECKS · 22", "IN THE LAB · 9 ·
 * playtest tier, balance may change". The count is the section's own, after
 * filtering — so it always agrees with the tiles under it.
 */
const RosterSectionHeading = ({
  label,
  count,
  note,
}: {
  label: string;
  count?: number;
  note?: string;
}) => (
  <Flex align="center" gap="0.5rem" mb="0.4rem">
    <Text
      fontFamily="SpaceGrotesk"
      fontSize="10px"
      letterSpacing="0.16em"
      textTransform="uppercase"
      color="whiteAlpha.600"
      whiteSpace="nowrap"
    >
      {label}
    </Text>
    {count !== undefined && (
      <Text fontSize="10px" color="whiteAlpha.400" sx={{ fontVariantNumeric: "tabular-nums" }}>
        {count}
      </Text>
    )}
    {note && (
      <Text fontSize="10px" color="whiteAlpha.400" fontFamily="SpaceGrotesk" noOfLines={1}>
        · {note}
      </Text>
    )}
    <Box flex="1" h="1px" bg="whiteAlpha.200" />
  </Flex>
);

/**
 * The "🎲 Random" roster tile (#697) — the fighter-side twin of the Random
 * stage tile, and dashed for the same reason: it is a promise, not a picture.
 * Nothing is chosen until Create/Join, where `resolveHeroPick` rolls over the
 * fighters this grid is currently showing (so the reach filter and the search
 * box narrow the roll). With every fighter filtered away there is nothing to
 * roll, and the tile goes disabled rather than silently doing nothing.
 */
const RandomRosterTile = ({
  selected,
  disabled,
  poolSize,
  onSelect,
  onHover,
}: {
  selected: boolean;
  disabled: boolean;
  /** how many fighters the roll would draw from right now — shown in the tooltip */
  poolSize: number;
  onSelect: () => void;
  onHover: () => void;
}) => (
  <Box
    as="button"
    type="button"
    onClick={disabled ? undefined : onSelect}
    onMouseEnter={onHover}
    onFocus={onHover}
    disabled={disabled}
    aria-pressed={selected}
    aria-label="Random fighter — rolled when the game starts"
    title={
      disabled
        ? "No fighters match — clear the search or filter"
        : `Rolled when the game starts, from the ${poolSize} fighter${poolSize === 1 ? "" : "s"} shown`
    }
    position="relative"
    w="100%"
    sx={{ aspectRatio: "1", ...NO_MOTION }}
    borderRadius="0.5rem"
    overflow="hidden"
    border="1px dashed"
    borderColor={selected ? "brand.accent" : "whiteAlpha.300"}
    bg="rgba(0,0,0,0.18)"
    display="flex"
    flexDirection="column"
    alignItems="center"
    justifyContent="center"
    gap="0.15rem"
    cursor={disabled ? "not-allowed" : "pointer"}
    opacity={disabled ? 0.35 : 1}
    transition="transform 0.12s ease, box-shadow 0.12s ease, border-color 0.15s"
    boxShadow={selected ? GOLD_RING : undefined}
    _hover={disabled ? undefined : { transform: "scale(1.06)", zIndex: 2, borderColor: "whiteAlpha.500" }}
    _focusVisible={{ outline: "2px solid", outlineColor: "brand.accent", outlineOffset: "2px" }}
  >
    <Text fontSize="1.5rem" lineHeight="1" aria-hidden>
      🎲
    </Text>
    <Text
      fontFamily="BebasNeueRegular"
      fontSize="0.72rem"
      letterSpacing="0.04em"
      lineHeight="1.1"
      textAlign="center"
    >
      Random
    </Text>
  </Box>
);

/**
 * The splash body for a hovered STAGE tile (#768) — the board's own answer to
 * the fighter splash: art behind, "click to lock in" above the title, and the
 * three facts a creator actually picks a board on (kind + size, seats, whether
 * it prints items). The Random tile has no board yet, so it shows the pool it
 * will roll from — the text that used to hide in a `title` tooltip.
 */
const StageSplashBody = ({
  stage,
  onViewBoard,
  viewBoardRef,
}: {
  stage: StagePreview;
  onViewBoard?: () => void;
  /**
   * The rail hands keyboard focus here when Tab walks off the end of the stage
   * row (#781) — the button is in the splash, which precedes the row in the
   * DOM, so forward Tab would otherwise skip the only way into the map preview.
   */
  viewBoardRef?: RefObject<HTMLButtonElement>;
}) => {
  const entry = stage.kind === "board" ? stage.entry : undefined;
  return (
    <Flex
      position="relative"
      direction="column"
      mt="auto"
      p={{ base: "0.85rem", lg: "0 1rem 0.875rem" }}
      gap="4px"
      w="100%"
      minW="0"
    >
      <Text
        fontFamily="SpaceGrotesk"
        fontSize="0.62rem"
        letterSpacing="0.16em"
        color="brand.accent"
      >
        PREVIEW — CLICK TO LOCK IN
      </Text>
      <Text
        key={entry?.id ?? "random"}
        fontFamily="LeagueGothic"
        fontSize={{ base: "1.5rem", lg: "2.125rem" }}
        lineHeight="1"
        noOfLines={2}
        sx={{
          transform: "skewX(-4deg)",
          transformOrigin: "left",
          animation: `${namePop} 0.28s ease`,
          ...NO_MOTION,
        }}
      >
        {entry ? entry.title : "Random board"}
      </Text>
      <Text fontSize="0.75rem" fontStyle="italic" color="rgba(250,235,215,0.8)" noOfLines={2}>
        {entry
          ? `${boardKindWord(entry)} · ${boardSpaceCount(entry)} spaces · ${boardSeatCount(entry)} players`
          : `Rolled when the room is created: ${stage.kind === "random" ? stage.pool : ""}`}
      </Text>
      {entry && (
        <Flex gap="0.875rem" mt="6px" align="center" fontSize="0.8rem" fontWeight={600}>
          <Flex align="center" gap="5px">
            <TbUsers size="14px" aria-hidden />
            <Text>
              {boardSeatCount(entry)} seat{boardSeatCount(entry) === 1 ? "" : "s"}
            </Text>
          </Flex>
          {boardHasItemsOn(entry) && (
            <Flex
              align="center"
              gap="4px"
              color="brand.accent"
              title="This board prints battlefield items — the creator can switch them off"
            >
              🎁 items
            </Flex>
          )}
          <Box flex="1" minW="0" />
          {onViewBoard && (
            <Button
              ref={viewBoardRef}
              type="button"
              onClick={onViewBoard}
              display={{ base: "none", lg: "inline-flex" }}
              size="xs"
              h="auto"
              py="4px"
              px="9px"
              fontSize="0.7rem"
              fontFamily="SpaceGrotesk"
              variant="outline"
              leftIcon={<TbZoomIn />}
              bg="transparent"
              borderColor="whiteAlpha.400"
              color="brand.parchment"
              _hover={{ borderColor: "brand.accent", color: "brand.accent" }}
            >
              View board
            </Button>
          )}
        </Flex>
      )}
    </Flex>
  );
};

/**
 * The left splash panel. Shows the hovered fighter live (preview state), reverts
 * to the locked pick on mouse-leave, and carries all the per-fighter info the
 * tiles no longer do: big name, author credit, stats and the deck-preview link
 * (which shares the stat row). Collapses to a short wide banner under `lg`.
 *
 * The rules-freeze date the panel used to print moved out with the #768
 * redesign: it is still on the /pro landing tile and in the bag's deck list,
 * and the rail has 300px for the whole panel.
 */
const SplashPanel = ({
  hero,
  locked,
  onViewDeck,
  stage,
  onViewBoard,
  viewBoardRef,
}: {
  hero: HeroListing | undefined;
  /** true → showing the committed pick ("P1 · locked in"); false → live preview */
  locked: boolean;
  onViewDeck: () => void;
  /**
   * A hovered/focused STAGE tile (#768). When present it takes the panel over
   * from the fighter for as long as the pointer is on the tile — boards get the
   * same "preview here, click to lock in" treatment fighters have had since
   * #301, which is what let the per-tile magnifiers go.
   */
  stage?: StagePreview;
  onViewBoard?: () => void;
  viewBoardRef?: RefObject<HTMLButtonElement>;
}) => {
  const deck = hero ? heroDeckMeta(hero.heroId) : undefined;
  const cardback = deck?.cardbackUrl;
  const stageArt = stage?.kind === "board" ? stage.entry.thumbnailUrl : undefined;
  const art = stage ? stageArt : cardback;
  return (
    <Flex
      direction={{ base: "row", lg: "column" }}
      position="relative"
      borderRadius="0.9rem"
      overflow="hidden"
      data-testid="pro-splash"
      // Sized for the rail (#768): 19rem when the viewport has the room, shrinking
      // to 13rem when it doesn't, so the seats + Create block below always clears
      // the fold. On mobile it is the short wide banner it has always been.
      minH={{ base: "9rem", lg: "13rem" }}
      h={{ lg: "19rem" }}
      maxH={{ lg: "19rem" }}
      flex={{ lg: "0 1 auto" }}
      border="1px solid"
      borderColor={stage ? "brand.accent" : "whiteAlpha.200"}
      bg="brand.surfaceDim"
      boxShadow="0 14px 34px rgba(0,0,0,0.5)"
    >
      {art && (
        <Box
          position="absolute"
          inset="0"
          bgImage={`url("${art}")`}
          bgSize="cover"
          // Cardbacks put the face in the upper third; board photographs are
          // centre-weighted.
          bgPos={stage ? "center" : "center 30%"}
        />
      )}
      {/* Board art is busier than a hero cardback (a photograph of a board
          covered in coloured discs), so a stage preview gets the heavier scrim. */}
      <Box
        position="absolute"
        inset="0"
        bg={
          stage
            ? "linear-gradient(180deg, rgba(20,9,24,0) 40%, rgba(20,9,24,0.94) 100%)"
            : "linear-gradient(180deg, rgba(20,9,24,0) 35%, rgba(20,9,24,0.92) 100%)"
        }
      />
      {stage ? (
        <StageSplashBody stage={stage} onViewBoard={onViewBoard} viewBoardRef={viewBoardRef} />
      ) : !hero ? (
        <Flex
          position="relative"
          flex="1"
          direction="column"
          align="center"
          justify="center"
          textAlign="center"
          color="brand.parchment"
          opacity={0.6}
          p="1.5rem"
          gap="0.5rem"
        >
          <Box fontSize="2.4rem" opacity={0.5}>
            <TbSword />
          </Box>
          {/* Touch screens have no hover (journeys polish, #1279): the
              CSS media query picks the copy, so SSR and jsdom agree. */}
          <Text fontSize="0.85rem" sx={{ "@media (hover: none)": { display: "none" } }} data-testid="splash-hint-mouse">
            Hover a fighter to preview.
            <br />
            Click to lock in.
          </Text>
          <Text fontSize="0.85rem" display="none" sx={{ "@media (hover: none)": { display: "block" } }} data-testid="splash-hint-touch">
            Tap a fighter to preview it and lock it in.
          </Text>
        </Flex>
      ) : (
        <Flex
          position="relative"
          direction="column"
          mt="auto"
          p={{ base: "0.85rem", lg: "0 1rem 0.875rem" }}
          gap="4px"
          w="100%"
          minW="0"
        >
          <Text
            fontFamily="SpaceGrotesk"
            fontSize="0.62rem"
            letterSpacing="0.16em"
            color={locked ? "brand.accent" : "whiteAlpha.600"}
          >
            {locked ? "P1 · LOCKED IN" : "PREVIEW — CLICK TO LOCK IN"}
          </Text>
          <Text
            key={hero.heroId}
            fontFamily="LeagueGothic"
            fontSize={{ base: "1.5rem", lg: "2.125rem" }}
            lineHeight="1"
            noOfLines={2}
            sx={{
              transform: "skewX(-4deg)",
              transformOrigin: "left",
              animation: `${namePop} 0.28s ease`,
              ...NO_MOTION,
            }}
          >
            {hero.name}
            {hero.tier === "reflavored" ? " ★" : ""}
          </Text>
          {deck?.lab && (
            <Flex mt="0.25rem">
              <LabDeckTag />
            </Flex>
          )}
          {deck && <DeckAttribution deck={deck} />}
          {/* Stats and "View deck" share one line (the mockup's splash foot):
              the rail has 300px of height for the whole panel, and the deck
              link is a garnish on the stat row, not a block of its own. */}
          <Flex
            gap="0.875rem"
            mt="6px"
            align="center"
            color="brand.parchment"
            fontSize="0.875rem"
            fontWeight={600}
            sx={{ fontVariantNumeric: "tabular-nums" }}
          >
            <StatPip icon={<GiHearts color="#C0392B" size="15px" />} label={String(hero.hp)} />
            <StatPip icon={<GiFootprint size="14px" />} label={String(hero.move)} />
            <Flex align="center" gap="0.3rem">
              {reachIsRanged(hero.reach) ? <TbBow size="15px" /> : <TbSword size="15px" />}
              <Text>{reachWord(hero.reach)}</Text>
            </Flex>
            <Box flex="1" minW="0" />
            <Button
              type="button"
              onClick={onViewDeck}
              display={{ base: "none", lg: "inline-flex" }}
              size="xs"
              h="auto"
              py="4px"
              px="9px"
              fontSize="0.7rem"
              fontFamily="SpaceGrotesk"
              fontWeight={600}
              variant="outline"
              leftIcon={<TbInfoCircle />}
              bg="transparent"
              borderColor="whiteAlpha.400"
              color="brand.parchment"
              _hover={{ borderColor: "brand.accent", color: "brand.accent" }}
            >
              View deck
            </Button>
          </Flex>
        </Flex>
      )}
    </Flex>
  );
};

/**
 * One board tile in the stage row / board popover (#768).
 *
 * Hover or focus previews the board in the splash panel (`onHover`), which is
 * what replaced the per-tile magnifier button: the inspect affordance moved to
 * the splash's "View board", so the tile is a single, whole click target again
 * and the art is never covered by a control.
 *
 * The tile deliberately does NOT tear the preview down on mouse-leave (#781).
 * "View board" lives in the splash, several hundred pixels of dead grid away,
 * so a per-tile `onMouseLeave` unmounted the button while the pointer was still
 * travelling towards it. Clearing is the rail's job now — see
 * `clearStagePreview` in the picker — and the tile only reports a blur, which
 * the rail ignores while focus is still somewhere inside it.
 */
const StageTile = ({
  ariaLabel,
  title,
  thumbnailUrl,
  glyph,
  selected,
  dashed,
  onSelect,
  onHover,
  onBlurAway,
}: {
  ariaLabel: string;
  title: string;
  /** board art; omitted for the Random / Custom tiles, which show `glyph` */
  thumbnailUrl?: string;
  glyph?: string;
  selected: boolean;
  dashed?: boolean;
  onSelect: () => void;
  onHover?: () => void;
  /** blur handler; the rail decides from `relatedTarget` whether to clear */
  onBlurAway?: (e: ReactFocusEvent<HTMLElement>) => void;
}) => (
  <Box
    as="button"
    type="button"
    onClick={onSelect}
    onMouseEnter={onHover}
    onFocus={onHover}
    onBlur={onBlurAway}
    aria-pressed={selected}
    aria-label={ariaLabel}
    position="relative"
    w="100%"
    borderRadius="8px"
    overflow="hidden"
    border={dashed ? "1px dashed" : "1px solid"}
    borderColor={selected ? "brand.accent" : "whiteAlpha.300"}
    boxShadow={selected ? "0 0 0 1px #E0A82E" : undefined}
    bg="rgba(0,0,0,0.18)"
    cursor="pointer"
    transition="border-color 0.15s, transform 0.12s ease, box-shadow 0.12s ease"
    _hover={{
      borderColor: "brand.accent",
      transform: "scale(1.06)",
      zIndex: 2,
      boxShadow: "0 0 0 2px #E0A82E, 0 8px 18px rgba(0,0,0,0.55)",
    }}
    _focusVisible={{ outline: "2px solid", outlineColor: "brand.accent", outlineOffset: "2px" }}
  >
    {thumbnailUrl ? (
      <Box
        h="56px"
        bgImage={`url("${thumbnailUrl}")`}
        bgSize="cover"
        bgPosition="center"
        bgColor="rgba(0,0,0,0.4)"
      />
    ) : (
      <Flex h="56px" align="center" justify="center" fontSize="1.5rem" color="whiteAlpha.700" aria-hidden>
        {glyph}
      </Flex>
    )}
    <Text
      fontFamily="SpaceGrotesk"
      fontSize="9px"
      letterSpacing="0.05em"
      textTransform="uppercase"
      textAlign="center"
      px="3px"
      py="4px"
      lineHeight="1.25"
      minH="22px"
      noOfLines={2}
    >
      {title}
    </Text>
  </Box>
);

/** A generic gold/ghost segmented control (aria-pressed, keyboard-operable). */
function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  return (
    <Flex gap="0.3rem" role="group" aria-label={ariaLabel}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Button
            key={o.value}
            type="button"
            size="xs"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            fontFamily="SpaceGrotesk"
            fontWeight={active ? "bold" : "normal"}
            bg={active ? "brand.accent" : "rgba(0,0,0,0.25)"}
            color={active ? "brand.surfaceDim" : "brand.parchment"}
            border="1px solid"
            borderColor={active ? "brand.accent" : "whiteAlpha.200"}
            _hover={{ bg: active ? "brand.accentDeep" : "whiteAlpha.100", borderColor: active ? "brand.accentDeep" : "whiteAlpha.400" }}
            sx={{ fontVariantNumeric: "tabular-nums" }}
          >
            {o.label}
          </Button>
        );
      })}
    </Flex>
  );
}


/** One chip: "Hum" plus whichever bot tiers THIS SERVER offers for the picked
 *  heroes. The bot tiers are never hardcoded here — see lib/pro/botTiers.ts. */
type SeatChip = {
  v: OpponentChoice;
  label: string;
  badge?: string;
  tooltip?: string;
  /** Offered but not yet earned (#933) — rendered, never selectable. */
  locked?: boolean;
  lockHint?: string;
  fullName?: string;
};
const seatChips = (tiers: BotTierChoice[]): SeatChip[] => [
  { v: "human", label: "Hum" },
  ...tiers.map((t) => ({
    v: t.id as OpponentChoice,
    label: t.chip,
    badge: t.badge,
    tooltip: t.tooltip,
    locked: t.locked,
    lockHint: t.lockHint,
    fullName: t.fullName,
  })),
];

/** Fail-closed default when no unlock progress is passed down (#933). */
const LOCKED_TIER_UNLOCK: TierUnlockProgress = tierUnlockProgress("loading", null);

/** The pre-roster strip: the always-available tiers, never an empty picker. */
const FALLBACK_SEAT_CHIPS = seatChips(botTierChoices(null, []));

const PlateChips = ({
  value,
  onChange,
  chips,
}: {
  value: OpponentChoice;
  onChange: (v: OpponentChoice) => void;
  chips: SeatChip[];
}) => (
  <Flex gap="0.25rem" mt="0.3rem" flexWrap="wrap">
    {chips.map((c) => {
      const active = value === c.v;
      // A locked tier (#933) stays focusable and hoverable so its hint shows —
      // aria-disabled + a no-op click, NOT isDisabled: Chakra tooltips never fire
      // on a disabled button.
      const locked = !!c.locked;
      const tip = tierTooltip(c);
      const btn = (
        <Button
          key={c.v}
          type="button"
          size="xs"
          aria-pressed={active}
          aria-disabled={locked || undefined}
          aria-label={locked && tip ? `${c.label} (locked): ${tip.replace(/\n/g, " · ")}` : undefined}
          data-locked={locked || undefined}
          data-testid={`seat-chip-${c.v}`}
          h="1.3rem"
          minW="auto"
          px="0.45rem"
          fontSize="0.62rem"
          fontFamily="SpaceGrotesk"
          onClick={locked ? undefined : () => onChange(c.v)}
          bg={active ? "brand.accent" : "rgba(0,0,0,0.3)"}
          color={active ? "brand.surfaceDim" : "brand.parchment"}
          border="1px solid"
          borderColor={active ? "brand.accent" : "whiteAlpha.200"}
          opacity={locked ? 0.5 : undefined}
          cursor={locked ? "not-allowed" : undefined}
          _hover={{ borderColor: active ? "brand.accentDeep" : locked ? "whiteAlpha.200" : "whiteAlpha.400" }}
        >
          {locked && <LockIcon boxSize="0.55rem" mr="0.25rem" aria-hidden />}
          {c.label}
          {c.badge && (
            <Text as="span" ml="0.25rem" fontSize="0.5rem" letterSpacing="0.05em" opacity={0.85} textTransform="uppercase">
              {c.badge}
            </Text>
          )}
        </Button>
      );
      return tip ? (
        <Tooltip key={c.v} label={tip} openDelay={locked ? 0 : 200} fontSize="0.7rem" whiteSpace="pre-line">
          {btn}
        </Tooltip>
      ) : (
        btn
      );
    })}
  </Flex>
);

/**
 * One player plate in the bottom row. The angled/skewed styling gives the
 * fighting-game feel; the P1 (you) plate shows your locked fighter, every other
 * seat carries its own Human/AI chips.
 */
/** A duel P2 plate driven by Quick Match (#1542) instead of the Human/AI chips. */
interface SeatPlateStatus {
  /** the plate's role line: "Opponent", or the matched player's name */
  role: string;
  /** "Searching…" while the search runs; the opponent's fighter once it lands */
  title: string;
  found: boolean;
}

const SeatPlate = ({
  tag,
  role,
  you,
  heroName,
  occupant,
  onChange,
  teamAccent,
  chips,
  footer,
  status,
}: {
  tag: string;
  role?: string;
  you?: boolean;
  heroName?: string | null;
  occupant?: OpponentChoice;
  onChange?: (v: OpponentChoice) => void;
  teamAccent?: boolean;
  /** Who-fills-this-seat chips, built from the server's advertised bot tiers. */
  chips?: SeatChip[];
  /** extra content inside the plate — the duel AI-hero picker folds in here */
  footer?: ReactNode;
  /** Quick Match (#1542): name the seat's state instead of offering chips */
  status?: SeatPlateStatus;
}) => {
  const isAi = !!occupant && occupant !== "human";
  return (
    <Flex
      // Rail plate (#768): 320px has to hold P1 · VS · P2, so the plate is a
      // column that shrinks to nothing rather than the wide skewed card #301
      // put in the page-wide bar. Tinted by role — gold for your seat, purple
      // for everyone else's.
      direction="column"
      gap="6px"
      flex="1 1 0"
      minW="0"
      borderRadius="8px"
      border="1px solid"
      borderColor={
        you ? "rgba(224,168,46,0.35)" : teamAccent ? ALLY_ACCENT : "rgba(255,255,255,0.12)"
      }
      bg={you ? "rgba(224,168,46,0.08)" : "rgba(122,80,180,0.14)"}
      p="8px 10px"
      overflow="hidden"
    >
      <Text
        fontFamily="SpaceGrotesk"
        fontSize="10px"
        letterSpacing="0.16em"
        textTransform="uppercase"
        color={you ? "brand.accent" : "whiteAlpha.600"}
        noOfLines={1}
      >
        {`${tag}${role ? ` · ${role}` : ""}`}
      </Text>
      {/* Only your own seat names a fighter; every other seat is described by
          its chips (which one is lit says human / which bot tier). */}
      {you && (
        <Text fontFamily="BebasNeueRegular" fontSize="16px" letterSpacing="0.03em" noOfLines={1}>
          {heroName ?? "Pick a fighter"}
        </Text>
      )}
      {status && (
        <Text
          data-testid="p2-plate-status"
          data-found={status.found ? "true" : "false"}
          fontFamily="BebasNeueRegular"
          fontSize="16px"
          letterSpacing="0.03em"
          noOfLines={1}
          color={status.found ? ALLY_ACCENT : "whiteAlpha.700"}
        >
          {status.title}
        </Text>
      )}
      {!you && !status && onChange && (
        <PlateChips value={occupant ?? "human"} onChange={onChange} chips={chips ?? FALLBACK_SEAT_CHIPS} />
      )}
      {footer}
    </Flex>
  );
};

const VsBadge = () => (
  <Flex
    align="center"
    alignSelf="center"
    px="0.1rem"
    color="whiteAlpha.500"
    fontFamily="LeagueGothic"
    fontSize="1rem"
    letterSpacing="0.08em"
  >
    VS
  </Flex>
);

const SkeletonTile = () => (
  <Box
    w="100%"
    sx={{ aspectRatio: "63 / 88" }}
    borderRadius="0.6rem"
    border="2px solid"
    borderColor="whiteAlpha.200"
    bg="whiteAlpha.100"
    animation={`${skeletonPulse} 1.3s ease-in-out infinite`}
  />
);

/**
 * The create/join screen — a video-game character-select (issue #301). A quiet
 * rules strip (format + timer + rejoin chips) sits above a splash panel + dense
 * roster mosaic + stage row; the room assembles in the player-plates row at the
 * bottom where Create lives. While the roster hasn't arrived (`heroes === null`)
 * the mosaic shows skeletons — or, if the creator arrived with a valid `?hero=`,
 * that hero as a preselected tile so they can Create the instant the socket opens.
 */
const HeroSelectLobby = ({
  room,
  status,
  heroes,
  heroParam,
  selectedHeroId,
  opponent,
  selectedFormat,
  onSelectFormat,
  onSelectOpponent,
  onSelectHero,
  aiHeroId,
  onSelectAiHero,
  botSlotPlan,
  onChangeBotSlot,
  turnTimerSeconds,
  onSelectTurnTimer,
  mulligan,
  onSelectMulligan,
  itemsEnabled,
  onSelectItemsEnabled,
  onConfirm,
  onQuickMatch,
  quickMatchArmed,
  customMapJson,
  onCustomMapJsonChange,
  selectedMapId,
  onSelectMap,
  mapError,
  recentRooms,
  onResumeRoom,
  tierUnlock,
  tournament = null,
  presencePill = null,
  ribbon = null,
  quickMatchSubline = null,
  quickMatchBonusLabel = null,
  bonusSummary = null,
  heroPips,
  dockPanel = null,
  p1HeroName,
  p2Status = null,
  pairMode = null,
}: {
  room: string | null;
  /**
   * A tournament game whose hero is the player's choice (#1218): the room's
   * setup (board, format, no bots) comes from the match's ticket, so the lobby
   * shows the hero pick only — like a `?room=` join.
   */
  tournament?: { label: string } | null;
  status: ProConnectionStatus;
  heroes: HeroListing[] | null;
  heroParam: string | null;
  selectedHeroId: string | null;
  opponent: OpponentChoice;
  selectedFormat: ProFormatId;
  onSelectFormat: (format: ProFormatId) => void;
  onSelectOpponent: (o: OpponentChoice) => void;
  onSelectHero: (heroId: string) => void;
  /** the specific hero the AI should play, or null to let the server pick at random */
  aiHeroId: string | null;
  onSelectAiHero: (heroId: string | null) => void;
  botSlotPlan: BotSlotPlan;
  onChangeBotSlot: (player: PlayerId, occupant: SlotOccupant) => void;
  /** per-decision move timer in seconds (issue #223); 0 = off (create flow only) */
  turnTimerSeconds: number;
  onSelectTurnTimer: (seconds: number) => void;
  /** opening-hand mulligan for this room (engine #395); true = on (create flow only) */
  mulligan: boolean;
  onSelectMulligan: (on: boolean) => void;
  /**
   * battlefield items for this room's map (engine #519, issue #725); true = on.
   * Create flow only, and only meaningful when the chosen board carries items —
   * the chip (and the wire field) are gated on `mapHasItems` below.
   */
  itemsEnabled: boolean;
  onSelectItemsEnabled: (on: boolean) => void;
  /** commit the room with this CONCRETE hero id — a Random pick is already rolled */
  onConfirm: (heroId: string) => void;
  /** Quick Match (#687), create flow only: find a game instead of configuring one. */
  onQuickMatch?: (heroId: string) => void;
  /** arrived from the landing's Quick Match CTA (`?quick=1`) — highlight it */
  quickMatchArmed?: boolean;
  /** raw custom-map JSON (create flow only) — persisted in the parent */
  customMapJson: string;
  onCustomMapJsonChange: (json: string) => void;
  /** chosen board: a MAP_CATALOG id, or CUSTOM_MAP_ID for the paste-JSON option */
  selectedMapId: string;
  onSelectMap: (id: string) => void;
  /** local parse error or the server's BAD_MAP message, shown inline */
  mapError: string | null;
  /** recent matches this browser was seated in — "rejoin" chips in the strip */
  recentRooms: RecentRoom[];
  onResumeRoom: (roomId: string) => void;
  /** the player's progress toward gated bot tiers (#933); absent = everything locked */
  tierUnlock?: TierUnlockProgress;
  // ----- Quick Play lobby (#1542) — every one optional; absent renders today's picker -----
  /** the presence pill at the right end of the rules strip */
  presencePill?: ReactNode;
  /** the "Here now" ribbon between the roster header and the tiles */
  ribbon?: ReactNode;
  /** the Quick Match button's second line ("3 waiting right now") */
  quickMatchSubline?: string | null;
  /** "2×" while the Quick Play bonus runs: the button's tag (and armed style) */
  quickMatchBonusLabel?: string | null;
  /** "2×" while the bonus runs: the summary's second line ("Quick Match pays 2× XP · Create room is 1×") */
  bonusSummary?: string | null;
  /** hero id → host avatar of an open lobby holding that hero (roster pips) */
  heroPips?: ReadonlyMap<string, QuickPlayAvatar>;
  /** replaces Create + Quick Match (and the summary) while a search runs or lands */
  dockPanel?: ReactNode;
  /** the P1 plate's fighter while a search runs (the hero the search committed) */
  p1HeroName?: string | null;
  /** the duel P2 plate while a search runs ("Searching…") or lands (the opponent) */
  p2Status?: SeatPlateStatus | null;
  /**
   * Matched mode (#1556): a 👋 was accepted. The partner card takes the header,
   * Go / Cancel take Create / Quick Match, and every setup control `fixedSetup`
   * hides goes too — the room is a standard Quick Match duel.
   */
  pairMode?: {
    partner: PartnerModel;
    /** host picks the board (its Go opens the room); the guest sees whose pick it is */
    role: "host" | "guest";
    /** guest pressed Go and waits for the host's room */
    waiting: boolean;
    bonusLabel: string | null;
    onGo: (heroId: string) => void;
    onCancel: () => void;
  } | null;
}) => {
  // A `?room=` join and a tournament game both arrive with the room's setup
  // decided elsewhere: only the fighter is picked here. So does a pair (#1556).
  const fixedSetup = room !== null || tournament !== null || pairMode !== null;
  // Matched mode keeps ONE setup control: the host's board (its Go opens the room).
  const showStage = !fixedSetup || pairMode?.role === "host";
  // While the list is loading, a valid-looking `?hero=` stands in so the
  // creator isn't blocked; once the list arrives the real selection takes over.
  const effective = selectedHeroId ?? (heroes === null ? heroParam : null);
  const format = formatChoice(selectedFormat);
  const multiplayer = selectedFormat !== "duel";
  const [previewHero, setPreviewHero] = useState<HeroListing>();
  const [previewMap, setPreviewMap] = useState<MapCatalogEntry | null>(null);

  // Roster browse state: the hovered fighter drives the splash live and reverts
  // to the locked pick on mouse-leave; search + reach filter narrow the mosaic.
  const [hoverHero, setHoverHero] = useState<HeroListing>();
  const [search, setSearch] = useState("");
  const [reachFilter, setReachFilter] = useState<ReachFilter>("all");
  // #768 roster controls: the LAB chip narrows to playtest-tier fighters, the
  // sort menu reorders every section, and the stage popover / stage hover drive
  // the rail's board row and the splash respectively.
  const [labOnly, setLabOnly] = useState(false);
  const [rosterSort, setRosterSort] = useState<RosterSort>("az");
  const [stagePickerOpen, setStagePickerOpen] = useState(false);
  const [stageHover, setStageHover] = useState<StagePreview>();
  // #781: the board preview is sticky across the WHOLE rail, not per tile. The
  // only way into the full-map modal is "View board" inside the splash, so the
  // preview has to outlive the trip from a tile to that button — it is torn
  // down when the pointer/focus reaches somewhere that is plainly not the
  // preview (the roster, the seats block, or off the setup grid entirely).
  const splashRef = useRef<HTMLDivElement>(null);
  const stageRowRef = useRef<HTMLDivElement>(null);
  const boardPickerRef = useRef<HTMLDivElement>(null);
  const viewBoardRef = useRef<HTMLButtonElement>(null);
  const clearStagePreview = () => setStageHover(undefined);
  /** true while `related` is still inside the splash / stage row / popover */
  const insideStageRegion = (related: EventTarget | null) => {
    if (!(related instanceof Node)) return false;
    return [splashRef, stageRowRef, boardPickerRef].some((r) => !!r.current?.contains(related));
  };
  /**
   * Keyboard mirror of the sticky hover: Tab off a tile towards "View board"
   * fires the tile's blur first, and clearing there unmounted the button before
   * focus could land on it.
   */
  const onStageTileBlur = (e: ReactFocusEvent<HTMLElement>) => {
    if (!insideStageRegion(e.relatedTarget)) clearStagePreview();
  };
  /**
   * The splash sits BEFORE the stage row in the DOM (it is above it on screen),
   * so Shift+Tab out of the row already walks back to "View board"; forward Tab
   * off the end of the row would sail past the splash entirely. Hand it over
   * instead — but only from the last tile, so Tab still steps through the row.
   */
  const handoffTabToViewBoard = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || e.shiftKey) return;
    const tiles = e.currentTarget.querySelectorAll("button");
    if (e.target !== tiles[tiles.length - 1]) return;
    viewBoardRef.current?.focus();
    if (document.activeElement === viewBoardRef.current) e.preventDefault();
  };
  // Recently-played fighters (localStorage, this browser only). Read after mount
  // so a static export's HTML and the first client render still match.
  const [recentHeroIds, setRecentHeroIds] = useState<string[]>([]);
  useEffect(() => setRecentHeroIds(listRecentHeroes()), []);
  // The roster's bottom fade is a scroll HINT, so it only appears when there is
  // actually something below the fold — with a short catalog (or a narrow
  // filter) the region doesn't scroll and a fade would just be a smudge.
  const rosterRef = useRef<HTMLDivElement>(null);
  const [rosterScrolls, setRosterScrolls] = useState(false);

  // Timer chips: "Off" is the first chip (the on/off toggle is gone); "…" opens
  // an inline seconds field for any value in the engine's 10–300 range. Seeded
  // open when we arrive on a non-preset custom value.
  const [customTimerOpen, setCustomTimerOpen] = useState(
    () => turnTimerSeconds > 0 && !TURN_TIMER_STRIP_PRESETS.includes(turnTimerSeconds as never)
  );

  // The Random tile (#697) is a selection without a fighter behind it: nothing
  // is rolled until Create/Join, so there is no locked hero to splash or to ask
  // bot tiers about — only a name for the summary line.
  const randomPicked = effective === RANDOM_HERO_ID;
  const lockedHero = randomPicked ? undefined : heroes?.find((h) => h.heroId === effective);
  const lockedName = randomPicked
    ? "Random fighter 🎲"
    : lockedHero?.name ?? (effective ? prettyHeroId(effective) : null);
  // The bot tiers this server offers for the heroes THIS room names — the
  // creator's pick and, in a duel, the AI's named hero. Derived from the live
  // listing every render, so switching fighter swaps the strip immediately; a
  // server that advertises nothing (old, or the tier switched off) yields the
  // unchanged easy/medium/hard set. See lib/pro/botTiers.ts.
  // A Random pick contributes no hero to the tier query (it isn't one yet), so
  // the strip falls back to the server's unnarrowed set until it resolves.
  // Gated tiers (#933) still render, but locked until the player has earned them.
  const seatChipStrip = seatChips(
    applyTierLocks(
      botTierChoices(heroes, [
        randomPicked ? null : effective,
        selectedFormat === "duel" ? aiHeroId : null,
      ]),
      tierUnlock ?? LOCKED_TIER_UNLOCK,
    ),
  );
  // Splash shows the hover preview, else the locked pick. Hovering your own
  // locked tile keeps the "locked" wording (matches the mockup).
  const splashHero = hoverHero ?? lockedHero;
  const splashLocked =
    !!splashHero && (!hoverHero || (!!lockedHero && hoverHero.heroId === lockedHero.heroId));

  const visibleHeroes = (heroes ?? []).filter((h) => {
    if (!matchesReachFilter(h, reachFilter)) return false;
    if (labOnly && !isLabHero(h)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const author = heroDeckMeta(h.heroId)?.author ?? "";
    return h.name.toLowerCase().includes(q) || author.toLowerCase().includes(q);
  });

  // The three roster sections (#768). They partition the SAME `visibleHeroes`
  // the Random tile rolls over, so search / reach / LAB narrow all of them at
  // once and the roll pool never disagrees with what is on screen.
  const sortedVisible = sortRoster(visibleHeroes, rosterSort, recentHeroIds);
  const labHeroes = sortedVisible.filter(isLabHero);
  const balancedHeroes = sortedVisible.filter((h) => !isLabHero(h));
  // Recently played: this browser's own history, newest first, capped at one
  // row. Fighters that fell out of the roster (or the current filter) simply
  // don't appear — the row is a shortcut, never a second source of truth.
  const recentHeroes = recentHeroIds
    .map((id) => visibleHeroes.find((h) => h.heroId === id))
    .filter((h): h is HeroListing => !!h)
    .slice(0, RECENT_ROSTER_TILES);

  // A Random pick with everything filtered away has nothing to roll, so it can't
  // confirm — the same state that greys the tile greys Create/Quick Match.
  const canConfirm =
    status === "open" && !!effective && !(randomPicked && visibleHeroes.length === 0);

  useEffect(() => {
    const el = rosterRef.current;
    if (!el) return;
    const update = () => setRosterScrolls(el.scrollHeight - el.clientHeight > 8);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  });

  // Escape closes the board popover — it covers the roster, so there has to be
  // a keyboard way out that isn't "tab to the ✕".
  useEffect(() => {
    if (!stagePickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setStagePickerOpen(false);
        setStageHover(undefined);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stagePickerOpen]);

  // READY-TO-FIGHT pulse: fire the create button's gold pulse once, on the
  // transition from disabled → enabled (the moment a fighter is first locked).
  const [armed, setArmed] = useState(false);
  const wasConfirmable = useRef(false);
  useEffect(() => {
    if (canConfirm && !wasConfirmable.current) {
      setArmed(true);
      const t = setTimeout(() => setArmed(false), 500);
      wasConfirmable.current = canConfirm;
      return () => clearTimeout(t);
    }
    wasConfirmable.current = canConfirm;
  }, [canConfirm]);

  // Boards the Random tile can land on for the current format. Since #768 this
  // is splash copy, not a tooltip: hovering Random previews the pool it rolls
  // from, so "Random" is never a black box (#685).
  const randomPoolTitles = randomMapPool(selectedFormat)
    .map((e) => e.title)
    .join(", ");
  const randomStage: StagePreview = { kind: "random", pool: randomPoolTitles };

  // Every board this format can seat. Boards it can't host are hidden outright
  // rather than dimmed (#685) — the format chips above already say how many
  // seats are needed.
  const eligibleBoards = MAP_CATALOG.filter(
    (e) => !e.hidden && mapEligibleForFormat(e.map, selectedFormat),
  );
  const selectedEntry = eligibleBoards.find((e) => e.id === selectedMapId);
  // The rail row shows a handful of boards; the rest live in the popover. A
  // board picked in there takes the first slot so the rail always shows what is
  // actually selected without opening anything.
  const railHead = eligibleBoards.slice(0, RAIL_STAGE_TILES);
  const railBoards =
    selectedEntry && !railHead.includes(selectedEntry)
      ? [selectedEntry, ...railHead.slice(0, RAIL_STAGE_TILES - 1)]
      : railHead;
  const stageName =
    selectedMapId === CUSTOM_MAP_ID
      ? "Custom board"
      : selectedMapId === RANDOM_MAP_ID
        ? "Random board"
        : catalogEntry(selectedMapId)?.title ?? "Default board";
  const timerText = turnTimerSeconds > 0 ? `${clampTurnTimer(turnTimerSeconds)}s timer` : "no timer";
  const mulliganText = mulligan ? "mulligan on" : "no mulligan";
  // 🎁 items (#725): the chip — and the summary leg — exist only when the chosen
  // board actually carries items, so an item-less create reads exactly as before.
  const boardHasItems = mapHasItems(selectedMapId, customMapJson);
  const itemsText = boardHasItems && !itemsEnabled ? " · no items" : "";
  const summary = effective
    ? `${lockedName} · ${stageName} · ${timerText} · ${mulliganText}${itemsText}`
    : "Pick a fighter to preview — click a tile to lock in.";

  const createLabel = !effective
    ? "Pick a fighter"
    : fixedSetup
      ? tournament ? "Play" : "Join"
      : multiplayer
        ? `Create ${format.label}`
        : opponent === "human"
          ? "Create"
          : "Play vs Bot";

  const onTimerChip = (v: string) => {
    if (v === "custom") {
      setCustomTimerOpen(true);
      if (turnTimerSeconds === 0) onSelectTurnTimer(TURN_TIMER_DEFAULT);
      return;
    }
    setCustomTimerOpen(false);
    onSelectTurnTimer(v === "off" ? 0 : Number(v));
  };
  const timerActive = (v: string) => {
    if (customTimerOpen) return v === "custom";
    if (v === "off") return turnTimerSeconds === 0;
    return turnTimerSeconds === Number(v);
  };

  // Deferred resolution for the Random tile (#697), the fighter-side twin of the
  // stage roll: the sentinel becomes a real hero HERE, at the click, drawn from
  // the fighters the grid is showing — so the reach filter and search box are
  // the roll's pool. Both commit buttons go through it, and each is disabled
  // when there is nothing to roll (`canConfirm`).
  const commitHeroId = () => resolveHeroPick(effective, visibleHeroes);

  // One element, two mounts (desktop dock + mobile bar below): CSS picks the
  // visible copy per breakpoint, so neither is ever shown twice on screen
  // (#765) — the render test pins the count.
  const createButton = (
    <Button
      type="button"
      data-testid="pro-create-button"
      onClick={() => {
        const heroId = commitHeroId();
        if (heroId) onConfirm(heroId);
      }}
      isDisabled={!canConfirm}
      h="auto"
      py="13px"
      px="18px"
      borderRadius="6px"
      fontFamily="LeagueGothic"
      fontSize="20px"
      letterSpacing="0.08em"
      textTransform="uppercase"
      bg="linear-gradient(180deg, #F0C874, #E0A82E 45%, #C48F1E)"
      color="#2c1a10"
      boxShadow="0 4px 0 #8a6420, 0 10px 22px rgba(0,0,0,0.45)"
      _hover={{ transform: "translateY(-1px)", bg: "linear-gradient(180deg, #F0C874, #E0A82E 45%, #C48F1E)" }}
      _active={{ transform: "translateY(2px)", boxShadow: "0 2px 0 #8a6420" }}
      _disabled={{ filter: "grayscale(0.75) brightness(0.65)", boxShadow: "none", cursor: "not-allowed", opacity: 1 }}
      sx={{
        transition: "transform 0.12s ease, box-shadow 0.12s ease",
        ...(armed ? { animation: `${createArm} 0.45s ease` } : {}),
        ...NO_MOTION,
      }}
    >
      {createLabel}
    </Button>
  );

  // Quick Match (#687) sits BESIDE Create, because it is the other answer to the
  // same question — configure a room, or just get me a game. Same enablement as
  // Create (a fighter is locked and the socket is up); everything else on this
  // screen (board, timer, format) is deliberately ignored by it, so the room the
  // next searcher joins is always a standard duel.
  // #1542: the bonus window keeps the armed style on, not just `?quick=1`.
  const quickArmed = !!quickMatchArmed || !!quickMatchBonusLabel;
  // #1542: two lines + the 2× tag on desktop; the mobile bar keeps the short label.
  const quickTwoLine = (testId: string) => quickMatchSubline !== null && testId === "quick-match";
  const quickMatchButton = (testId: string) =>
    !onQuickMatch || fixedSetup ? null : (
      <Button
        type="button"
        data-testid={testId}
        onClick={() => {
          const heroId = commitHeroId();
          if (heroId) onQuickMatch(heroId);
        }}
        isDisabled={!canConfirm}
        title={
          canConfirm
            ? "Join whoever has waited longest — or open a room and wait"
            : "Pick a fighter first"
        }
        h="auto"
        py={quickTwoLine(testId) ? "7px" : "9px"}
        px={quickTwoLine(testId) ? "12px" : "16px"}
        borderRadius="6px"
        fontFamily="LeagueGothic"
        fontSize="15px"
        letterSpacing="0.08em"
        textTransform="uppercase"
        bg={quickTwoLine(testId) && quickArmed ? "rgba(224,168,46,0.08)" : "transparent"}
        color="brand.accent"
        border="1px solid"
        borderColor={quickArmed ? "brand.accent" : "whiteAlpha.400"}
        boxShadow={quickArmed ? "0 0 14px rgba(224,168,46,0.45)" : undefined}
        _hover={{ bg: "whiteAlpha.200" }}
        _active={{ bg: "whiteAlpha.300" }}
        _disabled={{ opacity: 0.4, cursor: "not-allowed" }}
      >
        {quickTwoLine(testId) ? (
          <QuickMatchLabel subline={quickMatchSubline ?? ""} bonusLabel={quickMatchBonusLabel} />
        ) : (
          "⚡ Quick Match"
        )}
      </Button>
    );

  // Matched mode (#1556): Go needs a REAL fighter — a Random pick isn't rolled
  // for a pair, same guard as Quick Match's "Pick a fighter first".
  const pairActions = (compact: boolean) =>
    pairMode ? (
      <PairActions
        partnerName={pairMode.partner.name}
        canGo={status === "open" && !!effective && !randomPicked}
        waiting={pairMode.waiting}
        partnerReady={pairMode.partner.ready}
        bonusLabel={pairMode.bonusLabel}
        onGo={() => {
          if (effective && !randomPicked) pairMode.onGo(effective);
        }}
        onCancel={pairMode.onCancel}
        compact={compact}
      />
    ) : null;

  // Player plates for the current format. Duel opponent + multiplayer seats share
  // the same Human/AI chips (SeatPlate); they just write to different parent
  // state (`opponent` vs `botSlotPlan`), preserving the existing create-time wire.
  // The duel AI's deck. Since #768 this folds into the P2 plate instead of
  // sitting in its own centred row below the fold — same Menu, same wire (a
  // `null` pick means the server rolls the bot's deck).
  const aiHeroPicker = (
    <Menu placement="bottom-start">
      <MenuButton
        as={Button}
        {...BTN}
        mt="0.3rem"
        h="1.5rem"
        px="0.45rem"
        w="100%"
        fontSize="0.62rem"
        fontFamily="SpaceGrotesk"
        fontWeight="normal"
        textAlign="left"
        rightIcon={<TbChevronDown />}
        isDisabled={heroes === null}
        title={
          aiHeroId
            ? "the bot plays this hero — the game starts instantly"
            : "the server picks the bot's deck at random — the game starts instantly"
        }
      >
        Bot hero: {aiHeroId ? heroNameOf(heroes, aiHeroId) : "Random"}
      </MenuButton>
      <MenuList bg="brand.surface" borderColor="whiteAlpha.300" maxH="16rem" overflowY="auto">
        <MenuItem onClick={() => onSelectAiHero(null)} bg="transparent" _hover={{ bg: "whiteAlpha.100" }}>
          Random
        </MenuItem>
        {[...(heroes ?? [])].sort(byName).map((h) => (
          <MenuItem key={h.heroId} onClick={() => onSelectAiHero(h.heroId)} bg="transparent" _hover={{ bg: "whiteAlpha.100" }}>
            {h.name}
          </MenuItem>
        ))}
      </MenuList>
    </Menu>
  );

  const renderPlates = () => {
    if (pairMode) {
      const { partner } = pairMode;
      return (
        <>
          <SeatPlate tag="P1" role="You" you heroName={lockedName} />
          <VsBadge />
          <SeatPlate
            tag="P2"
            role={partner.name}
            status={{ role: partner.name, title: partner.heroName ?? "Picking…", found: partner.ready }}
          />
        </>
      );
    }
    if (fixedSetup) {
      return <SeatPlate tag="P1" role="You" you heroName={lockedName} />;
    }
    if (selectedFormat === "duel") {
      return (
        <>
          <SeatPlate tag="P1" role="You" you heroName={p1HeroName ?? lockedName} />
          <VsBadge />
          {p2Status ? (
            <SeatPlate tag="P2" role={p2Status.role} status={p2Status} />
          ) : (
            <SeatPlate
              tag="P2"
              role="Opponent"
              occupant={opponent}
              onChange={onSelectOpponent}
              chips={seatChipStrip}
              footer={opponent !== "human" ? aiHeroPicker : undefined}
            />
          )}
        </>
      );
    }
    const comp = teamComposition(selectedFormat, catalogEntry(selectedMapId)?.map);
    if (comp) {
      const myTeam = comp.find((t) => t.seats.includes("p1"));
      const ordered = myTeam ? [myTeam, ...comp.filter((t) => t !== myTeam)] : comp;
      return ordered.map((t, i) => {
        const mine = t === myTeam;
        return (
          <Flex key={t.team} align="center" gap="0.5rem">
            {i > 0 && <VsBadge />}
            <Flex
              direction="column"
              gap="0.4rem"
              p="0.4rem 0.5rem"
              borderRadius="0.7rem"
              bg={mine ? "rgba(224,168,46,0.06)" : "rgba(122,80,180,0.10)"}
            >
              <Text
                fontFamily="SpaceGrotesk"
                fontSize="0.58rem"
                letterSpacing="0.16em"
                opacity={0.75}
                color={mine ? ALLY_ACCENT : "brand.parchment"}
              >
                TEAM {t.team}
                {mine ? " · YOU + ALLY" : " · OPPONENTS"}
              </Text>
              <Flex gap="0.4rem" flexWrap="wrap">
                {t.seats.map((seat) => {
                  const you = seat === "p1";
                  return (
                    <SeatPlate
                      key={seat}
                      tag={seat.toUpperCase()}
                      role={you ? "You" : mine ? "Ally" : "Foe"}
                      you={you}
                      heroName={you ? lockedName : undefined}
                      teamAccent={mine}
                      occupant={you ? undefined : botSlotPlan[seat] ?? "human"}
                      onChange={you ? undefined : (v) => onChangeBotSlot(seat, v)}
                      chips={seatChipStrip}
                    />
                  );
                })}
              </Flex>
            </Flex>
          </Flex>
        );
      });
    }
    // ffa-3: independent seats (P1 you + the assignable others)
    return (
      <>
        <SeatPlate tag="P1" role="You" you heroName={lockedName} />
        <VsBadge />
        {assignableSeats(selectedFormat).map((seat) => (
          <SeatPlate
            key={seat}
            tag={seat.toUpperCase()}
            occupant={botSlotPlan[seat] ?? "human"}
            onChange={(v) => onChangeBotSlot(seat, v)}
            chips={seatChipStrip}
          />
        ))}
      </>
    );
  };

  return (
    // pt leaves the fixed account chip (top-right, rendered by the page) a lane
    // of its own: the rules strip below wraps and its first row can run all the
    // way to the right edge, so overlaying the chip on it would collide.
    <Box maxW="78rem" mx="auto" px={{ base: "0.75rem", md: "1.25rem" }} pt="2.75rem" pb={{ base: "6rem", lg: "0.75rem" }}>
      {/* ---------------- rules strip ---------------- */}
      <Flex
        align="center"
        gap={{ base: "0.6rem", md: "1.1rem" }}
        flexWrap="wrap"
        p="0.6rem 1rem"
        mb="1.1rem"
        borderRadius="0.75rem"
        bg="rgba(0,0,0,0.28)"
        border="1px solid"
        borderColor="whiteAlpha.200"
      >
        {pairMode ? (
          <PartnerCard partner={pairMode.partner} />
        ) : (
          <Text fontFamily="LeagueGothic" fontSize="1.35rem" letterSpacing="0.08em">
            {tournament ? `TOURNAMENT · ${tournament.label}` : room ? `JOIN ROOM ${room}` : "CREATE A ROOM"}
          </Text>
        )}
        {!fixedSetup && (
          <>
            <Flex align="center" gap="0.5rem">
              <Text {...STRIP_LBL}>FORMAT</Text>
              <Segmented
                ariaLabel="Format"
                value={selectedFormat}
                onChange={onSelectFormat}
                options={PRO_FORMATS.map((f) => ({ value: f.id, label: f.label }))}
              />
            </Flex>
            <Flex align="center" gap="0.5rem">
              <Text {...STRIP_LBL}>⏱ TIMER</Text>
              <Flex gap="0.3rem" role="group" aria-label="Move timer" align="center">
                {TIMER_CHIPS.map((c) => {
                  const active = timerActive(c.v);
                  return (
                    <Button
                      key={c.v}
                      type="button"
                      size="xs"
                      aria-pressed={active}
                      onClick={() => onTimerChip(c.v)}
                      fontFamily="SpaceGrotesk"
                      fontWeight={active ? "bold" : "normal"}
                      bg={active ? "brand.accent" : "rgba(0,0,0,0.25)"}
                      color={active ? "brand.surfaceDim" : "brand.parchment"}
                      border="1px solid"
                      borderColor={active ? "brand.accent" : "whiteAlpha.200"}
                      _hover={{ bg: active ? "brand.accentDeep" : "whiteAlpha.100", borderColor: active ? "brand.accentDeep" : "whiteAlpha.400" }}
                      sx={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {c.label}
                    </Button>
                  );
                })}
                {customTimerOpen && (
                  <NumberInput
                    size="xs"
                    maxW="5rem"
                    min={TURN_TIMER_MIN}
                    max={TURN_TIMER_MAX}
                    step={5}
                    value={turnTimerSeconds}
                    keepWithinRange
                    clampValueOnBlur
                    onChange={(_str, num) => {
                      if (Number.isFinite(num)) onSelectTurnTimer(num);
                    }}
                    aria-label="Custom move timer seconds"
                  >
                    <NumberInputField bg="rgba(0,0,0,0.3)" borderColor="whiteAlpha.300" _focus={{ borderColor: "brand.accent" }} px="0.4rem" />
                    <NumberInputStepper>
                      <NumberIncrementStepper />
                      <NumberDecrementStepper />
                    </NumberInputStepper>
                  </NumberInput>
                )}
              </Flex>
            </Flex>
            {/* Opening-hand mulligan (engine #395, issue #631). ON is the
                engine default, so "Off" is the only choice that reaches the
                wire — see createRoom in lib/pro/useProSocket.ts. */}
            <Flex align="center" gap="0.5rem">
              <Text {...STRIP_LBL}>🃏 MULLIGAN</Text>
              <Segmented
                ariaLabel="Opening-hand mulligan"
                value={mulligan ? "on" : "off"}
                onChange={(v) => onSelectMulligan(v === "on")}
                options={[
                  { value: "on", label: "On" },
                  { value: "off", label: "Off" },
                ]}
              />
            </Flex>
            {/* Battlefield items (engine #519, issue #725). Rendered ONLY when
                the chosen board carries items — every catalog board today is
                item-less, so the strip reads exactly as before until the first
                item board ships; hidden also means the opt-out never reaches
                the wire (the create handler gates on the same predicate). */}
            {boardHasItems && (
              <Flex align="center" gap="0.5rem">
                <Text {...STRIP_LBL}>🎁 ITEMS</Text>
                <Segmented
                  ariaLabel="Battlefield items"
                  value={itemsEnabled ? "on" : "off"}
                  onChange={(v) => onSelectItemsEnabled(v === "on")}
                  options={[
                    { value: "on", label: "On" },
                    { value: "off", label: "Off" },
                  ]}
                />
              </Flex>
            )}
          </>
        )}
        <Box flex="1" minW="0" />
        {!fixedSetup && recentRooms.length > 0 && (
          <Flex align="center" gap="0.4rem" fontSize="0.75rem" color="whiteAlpha.600">
            <Text {...STRIP_LBL}>REJOIN</Text>
            {recentRooms.slice(0, 3).map((r, i) => (
              <Button
                key={r.roomId}
                type="button"
                size="xs"
                variant="outline"
                borderRadius="999px"
                onClick={() => onResumeRoom(r.roomId)}
                borderColor="whiteAlpha.300"
                color="brand.parchment"
                fontFamily="SpaceGrotesk"
                title={`room ${r.roomId} · ${agoLabel(r.ts)}`}
                _hover={{ borderColor: "brand.accent", color: "brand.accent" }}
              >
                {i === 0 && (
                  <Box as="span" color={ALLY_ACCENT} mr="0.3rem">
                    ●
                  </Box>
                )}
                {r.roomId}
              </Button>
            ))}
          </Flex>
        )}
        {/* #1542: who else is on this page, right before the connection dot. */}
        {!fixedSetup && presencePill}
        {/* Connection state rides the rules strip since #768 — the rail below is
            all setup, and this is the one thing on the screen that is about the
            server rather than the room being built. */}
        <Flex align="center" gap="0.3rem" fontSize="0.7rem" color="whiteAlpha.600" fontFamily="SpaceGrotesk">
          <Box as="span" color={status === "open" ? ALLY_ACCENT : "whiteAlpha.500"} fontSize="0.6rem">
            ●
          </Box>
          {status === "open" ? "connected" : status}
        </Flex>
      </Flex>

      {/* ---------------- setup rail + roster ---------------- */}
      {/* Desktop (#768): two columns that together fill what is left of the
          viewport. The rail owns the whole setup — splash, stage, seats, Create
          — so the primary action never leaves the fold no matter how big the
          catalog grows; only the roster on the right scrolls. Below `lg` the
          height cap and the scroll region both drop away and everything is back
          in flow under the fixed create bar. */}
      {/* Named areas, not nested columns, because the two layouts want DIFFERENT
          orders: the rail reads splash → stage → seats top-to-bottom, while a
          phone wants the roster right under the splash and the seats after it
          (the fixed create bar is the phone's primary action). The `gap` row is
          what pins the seats block to the rail's foot. */}
      <Grid
        templateAreas={{
          base: `"splash" "stage" "roster" "seats"`,
          lg: `"splash roster" "stage roster" "gap roster" "seats roster"`,
        }}
        templateColumns={{ base: "1fr", lg: "20rem 1fr" }}
        templateRows={{ lg: "auto auto 1fr auto" }}
        columnGap={{ lg: "1.4rem" }}
        rowGap="1rem"
        alignItems="stretch"
        h={{ lg: "calc(100vh - 8.5rem)" }}
        onMouseLeave={clearStagePreview}
      >
        {/* ---------------- setup rail ---------------- */}
        <Box ref={splashRef} gridArea="splash" minW="0" minH="0" display="flex" flexDirection="column">
          <SplashPanel
            hero={splashHero}
            locked={splashLocked}
            onViewDeck={() => splashHero && setPreviewHero(splashHero)}
            stage={stageHover}
            onViewBoard={() =>
              stageHover?.kind === "board" ? setPreviewMap(stageHover.entry) : undefined
            }
            viewBoardRef={viewBoardRef}
          />
        </Box>

        {/* ---------------- stage row ---------------- */}
        <Box gridArea="stage" minW="0">
          {pairMode?.role === "guest" && (
            <Box data-testid="pair-board-note">
              <Text {...STRIP_LBL}>STAGE</Text>
              <Text fontFamily="SpaceGrotesk" fontSize="0.75rem" color="whiteAlpha.700" mt="0.35rem">
                {`${pairMode.partner.name} picks the board — you’ll see it when the table opens.`}
              </Text>
            </Box>
          )}
          {showStage && (
            <Box ref={stageRowRef}>
              <Flex align="center" justify="space-between" gap="0.5rem" mb="0.35rem">
                <Text {...STRIP_LBL}>STAGE</Text>
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => setStagePickerOpen((open) => !open)}
                  aria-expanded={stagePickerOpen}
                  rightIcon={<TbChevronDown />}
                  color="brand.accent"
                  fontSize="11px"
                  fontFamily="SpaceGrotesk"
                  fontWeight="normal"
                  _hover={{ color: "brand.accentDeep" }}
                >
                  {stagePickerOpen ? "Show fewer" : `All ${eligibleBoards.length} boards`}
                </Button>
              </Flex>
              {/* Four tiles wide, which is the whole rail. Every OTHER board is
                  one click away in the popover — #685's "no board is unreachable
                  without a horizontal scroll" is kept there, by a wrapped grid. */}
              <Grid
                templateColumns="repeat(4, minmax(0, 1fr))"
                gap="6px"
                onKeyDown={handoffTabToViewBoard}
              >
                <StageTile
                  ariaLabel="Random board — rolled when the room is created"
                  title="Random"
                  glyph="🎲"
                  dashed
                  selected={selectedMapId === RANDOM_MAP_ID}
                  onSelect={() => onSelectMap(RANDOM_MAP_ID)}
                  onHover={() => setStageHover(randomStage)}
                  onBlurAway={onStageTileBlur}
                />
                {railBoards.map((entry) => (
                  <StageTile
                    key={entry.id}
                    ariaLabel={entry.title}
                    title={entry.title}
                    thumbnailUrl={entry.thumbnailUrl}
                      selected={selectedMapId === entry.id}
                    onSelect={() => onSelectMap(entry.id)}
                    onHover={() => setStageHover({ kind: "board", entry })}
                    onBlurAway={onStageTileBlur}
                  />
                ))}
                {/* A chosen Custom… board keeps a home in the rail; clicking it
                    reopens the popover, which is where its JSON now lives. */}
                {selectedMapId === CUSTOM_MAP_ID && (
                  <StageTile
                    ariaLabel="Edit custom board JSON"
                    title="Custom…"
                    glyph="+"
                    dashed
                      selected
                    onSelect={() => setStagePickerOpen(true)}
                  />
                )}
              </Grid>
              <Text mt="0.35rem" fontSize="0.6rem" color="whiteAlpha.500" fontFamily="SpaceGrotesk">
                Random rolls from the {format.label.toLowerCase()} pool · hover any board to
                preview it above
              </Text>
            </Box>
          )}
        </Box>

        {/* ---------------- seats + create ---------------- */}
        <Flex
          gridArea="seats"
          data-testid="pro-create-dock"
          minW="0"
          direction="column"
          gap="8px"
          onMouseEnter={clearStagePreview}
        >
          <Flex gap="8px" align="stretch" minW="0">
            {renderPlates()}
          </Flex>
          {/* #1542: a running / landed Quick Match replaces ONLY these buttons. */}
          {dockPanel ? (
            <Box display={{ base: "none", lg: "block" }}>{dockPanel}</Box>
          ) : pairMode ? (
            <Box display={{ base: "none", lg: "block" }}>{pairActions(false)}</Box>
          ) : (
            <Flex direction="column" gap="0.4rem" display={{ base: "none", lg: "flex" }}>
              {createButton}
              {quickMatchButton("quick-match")}
              <Text textAlign="center" fontSize="0.72rem" color="whiteAlpha.600" fontFamily="SpaceGrotesk">
                {summary}
                {(!fixedSetup || pairMode) && (
                  <Box as="span" display="block" data-testid="quick-play-rules">
                    {`${pairMode ? "Quick Play duel" : "Quick Match"}: ⏱ ${QUICK_PLAY_TIMER_SECONDS}s timer${pairMode ? "" : " · random board"}`}
                  </Box>
                )}
                {bonusSummary && !fixedSetup && (
                  <Box as="span" display="block" data-testid="bonus-summary">
                    <Box as="span" color="brand.accent">
                      Quick Match pays {bonusSummary} XP
                    </Box>
                    {" · Create room is 1×"}
                  </Box>
                )}
              </Text>
            </Flex>
          )}
          {!fixedSetup && multiplayer && (
            <Text fontSize="0.66rem" opacity={0.6} textAlign="center" fontFamily="SpaceGrotesk">
              Bot seats are filled by the server · human seats join with the room link.
            </Text>
          )}
        </Flex>

        {/* ---------------- roster ---------------- */}
        {/* Entering the roster is the #781 revert: the pointer has left the
            board preview for the fighters, so the splash goes back to the
            locked pick. The board popover lives inside this region and is the
            one exception — its own tiles re-arm the preview on the way in. */}
        <Flex
          gridArea="roster"
          direction="column"
          gap="0.7rem"
          minW="0"
          minH="0"
          position="relative"
          onMouseEnter={clearStagePreview}
        >
          <Flex align="center" justify="space-between" gap="0.75rem" flexWrap="wrap" flex="none">
            <Flex align="baseline" gap="0.5rem">
              <Text fontFamily="LeagueGothic" fontSize="1.25rem" letterSpacing="0.1em" color="brand.accent">
                SELECT YOUR HERO
              </Text>
              {heroes !== null && (
                <Text fontSize="0.72rem" color="whiteAlpha.600" fontFamily="SpaceGrotesk">
                  {visibleHeroes.length} fighter{visibleHeroes.length === 1 ? "" : "s"}
                </Text>
              )}
            </Flex>
            <Flex gap="0.4rem" align="center" flexWrap="wrap">
              <InputGroup size="sm" w="150px">
                <InputLeftElement pointerEvents="none" color="whiteAlpha.500">
                  <TbSearch size="14px" />
                </InputLeftElement>
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search…"
                  aria-label="Search fighters"
                  borderRadius="6px"
                  bg="rgba(0,0,0,0.25)"
                  borderColor="whiteAlpha.200"
                  _hover={{ borderColor: "whiteAlpha.300" }}
                  _focus={{ borderColor: "brand.accent" }}
                />
              </InputGroup>
              {REACH_FILTERS.map((f) => {
                const active = reachFilter === f.v;
                return (
                  <Button
                    key={f.v}
                    type="button"
                    size="sm"
                    aria-pressed={active}
                    aria-label={`${f.label} fighters`}
                    onClick={() => setReachFilter(f.v)}
                    borderRadius="999px"
                    fontFamily="SpaceGrotesk"
                    bg={active ? "brand.accent" : "transparent"}
                    color={active ? "brand.surfaceDim" : "brand.parchment"}
                    border="1px solid"
                    borderColor={active ? "brand.accent" : "whiteAlpha.200"}
                    _hover={{ borderColor: active ? "brand.accentDeep" : "whiteAlpha.400" }}
                  >
                    {f.Icon ? <f.Icon size="14px" aria-hidden /> : f.label}
                  </Button>
                );
              })}
              {/* LAB chip (#768) — the playtest tier as a filter, not just a
                  badge: "show me only the decks that are still moving". */}
              <Button
                type="button"
                size="sm"
                aria-pressed={labOnly}
                aria-label="Lab decks only"
                onClick={() => setLabOnly((v) => !v)}
                borderRadius="999px"
                fontFamily="SpaceGrotesk"
                letterSpacing="0.08em"
                bg={labOnly ? "brand.accent" : "transparent"}
                color={labOnly ? "brand.surfaceDim" : "brand.parchment"}
                border="1px solid"
                borderColor={labOnly ? "brand.accent" : "whiteAlpha.200"}
                _hover={{ borderColor: labOnly ? "brand.accentDeep" : "whiteAlpha.400" }}
                rightIcon={
                  <Box as="span" fontSize="0.6rem" color={labOnly ? "brand.surfaceDim" : "brand.accent"}>
                    ●
                  </Box>
                }
              >
                LAB
              </Button>
              <Menu placement="bottom-end">
                <MenuButton
                  as={Button}
                  type="button"
                  size="sm"
                  aria-label="Sort fighters"
                  leftIcon={<TbArrowsSort size="14px" />}
                  rightIcon={<TbChevronDown />}
                  borderRadius="999px"
                  fontFamily="SpaceGrotesk"
                  fontWeight="normal"
                  bg="transparent"
                  color="brand.parchment"
                  border="1px solid"
                  borderColor="whiteAlpha.200"
                  _hover={{ borderColor: "whiteAlpha.400" }}
                  _active={{ borderColor: "whiteAlpha.400" }}
                >
                  {ROSTER_SORTS.find((o) => o.v === rosterSort)?.label}
                </MenuButton>
                <MenuList bg="brand.surface" borderColor="whiteAlpha.300" minW="10rem">
                  {ROSTER_SORTS.map((o) => (
                    <MenuItem
                      key={o.v}
                      onClick={() => setRosterSort(o.v)}
                      bg="transparent"
                      fontSize="0.85rem"
                      _hover={{ bg: "whiteAlpha.100" }}
                    >
                      {o.label}
                    </MenuItem>
                  ))}
                </MenuList>
              </Menu>
            </Flex>
          </Flex>

          {/* #1542: the "Here now" ribbon — one row, the roster gives up its height. */}
          {/* …kept while paired (#1556); the page disables its Join / 👋. */}
          {(!fixedSetup || pairMode) && ribbon}

          {/* The roster is its own scroll region on desktop — the page behind it
              stays put, so Create/seats/stage never move. The fade at the foot
              is the only hint that there is more below. */}
          <Box position="relative" flex="1" minH="0">
            <Box
              ref={rosterRef}
              data-testid="pro-roster-scroll"
              h="100%"
              overflowY={{ base: "visible", lg: "auto" }}
              pr={{ lg: "0.4rem" }}
              pb={{ lg: "1.5rem" }}
              onMouseLeave={() => setHoverHero(undefined)}
              sx={{
                "&::-webkit-scrollbar": { width: "5px" },
                "&::-webkit-scrollbar-thumb": {
                  background: "rgba(255,255,255,0.28)",
                  borderRadius: "3px",
                },
                "&::-webkit-scrollbar-track": { background: "transparent" },
              }}
            >
              {heroes === null ? (
                <Grid templateColumns={ROSTER_GRID_COLUMNS} gap="0.5rem">
                  {heroParam ? (
                    <Box
                      position="relative"
                      w="100%"
                      sx={{ aspectRatio: "1" }}
                      borderRadius="0.5rem"
                      border="1px solid"
                      borderColor="brand.accent"
                      bg="brand.surface"
                      display="flex"
                      alignItems="center"
                      justifyContent="center"
                      p="0.4rem"
                    >
                      <Text fontFamily="BebasNeueRegular" fontSize="0.72rem" textAlign="center" noOfLines={2}>
                        {prettyHeroId(heroParam)}
                      </Text>
                    </Box>
                  ) : (
                    <>
                      <SkeletonTile />
                      <SkeletonTile />
                      <SkeletonTile />
                      <SkeletonTile />
                      <SkeletonTile />
                      <SkeletonTile />
                    </>
                  )}
                </Grid>
              ) : heroes.length === 0 ? (
                <Text textAlign="center" opacity={0.7}>
                  no heroes available — try again shortly
                </Text>
              ) : (
                <Flex direction="column" gap="0.6rem">
                  {visibleHeroes.length === 0 && (
                    <Text textAlign="center" opacity={0.6} fontSize="0.85rem" py="1rem">
                      No fighters match — clear the search or filter.
                    </Text>
                  )}

                  {/* Recently played (#768) — this browser's own history, so the
                      row is simply absent until you have finished configuring a
                      room once. Filtered like every other section. */}
                  {recentHeroes.length > 0 && (
                    <Box data-testid="roster-section-recent">
                      <RosterSectionHeading label="Recently played" />
                      <Grid templateColumns={ROSTER_GRID_COLUMNS} gap="0.5rem">
                        {recentHeroes.map((h, i) => (
                          <RosterTile
                            key={`recent-${h.heroId}`}
                            hero={h}
                            pip={heroPips?.get(h.heroId)}
                            partnerPick={pairMode?.partner.heroId === h.heroId ? { ready: pairMode.partner.ready } : null}
                            last={i === 0 && h.heroId === recentHeroIds[0]}
                            selected={effective === h.heroId}
                            onSelect={() => onSelectHero(h.heroId)}
                            onHover={() => setHoverHero(h)}
                          />
                        ))}
                      </Grid>
                    </Box>
                  )}

                  {/* Balanced decks. The Random tile leads it, mirroring the
                      stage row (#685) — and it survives an empty filter result
                      (disabled) rather than blinking out of the layout, because
                      it is a roster control, not a fighter (#697). */}
                  {(balancedHeroes.length > 0 || labHeroes.length === 0) && (
                    <Box data-testid="roster-section-balanced">
                      <RosterSectionHeading label="Balanced decks" count={balancedHeroes.length} />
                      <Grid templateColumns={ROSTER_GRID_COLUMNS} gap="0.5rem">
                        <RandomRosterTile
                          selected={effective === RANDOM_HERO_ID}
                          disabled={visibleHeroes.length === 0}
                          poolSize={visibleHeroes.length}
                          onSelect={() => onSelectHero(RANDOM_HERO_ID)}
                          onHover={() => setHoverHero(undefined)}
                        />
                        {balancedHeroes.map((h) => (
                          <RosterTile
                            key={h.heroId}
                            hero={h}
                            pip={heroPips?.get(h.heroId)}
                            partnerPick={pairMode?.partner.heroId === h.heroId ? { ready: pairMode.partner.ready } : null}
                            selected={effective === h.heroId}
                            onSelect={() => onSelectHero(h.heroId)}
                            onHover={() => setHoverHero(h)}
                          />
                        ))}
                      </Grid>
                    </Box>
                  )}

                  {labHeroes.length > 0 && (
                    <Box data-testid="roster-section-lab">
                      <RosterSectionHeading
                        label="In the lab"
                        count={labHeroes.length}
                        note="playtest tier, balance may change"
                      />
                      <Grid templateColumns={ROSTER_GRID_COLUMNS} gap="0.5rem">
                        {/* With the LAB chip on there is no balanced section to
                            host it, so Random leads here instead. */}
                        {balancedHeroes.length === 0 && (
                          <RandomRosterTile
                            selected={effective === RANDOM_HERO_ID}
                            disabled={visibleHeroes.length === 0}
                            poolSize={visibleHeroes.length}
                            onSelect={() => onSelectHero(RANDOM_HERO_ID)}
                            onHover={() => setHoverHero(undefined)}
                          />
                        )}
                        {labHeroes.map((h) => (
                          <RosterTile
                            key={h.heroId}
                            hero={h}
                            pip={heroPips?.get(h.heroId)}
                            partnerPick={pairMode?.partner.heroId === h.heroId ? { ready: pairMode.partner.ready } : null}
                            selected={effective === h.heroId}
                            onSelect={() => onSelectHero(h.heroId)}
                            onHover={() => setHoverHero(h)}
                          />
                        ))}
                      </Grid>
                    </Box>
                  )}

                </Flex>
              )}
            </Box>
            {rosterScrolls && (
              <Box
                position="absolute"
                left="0"
                right="0"
                bottom="0"
                h="70px"
                pointerEvents="none"
                display={{ base: "none", lg: "block" }}
                bgGradient="linear(to-t, rgba(58,33,64,0.95), rgba(58,33,64,0))"
              />
            )}
            {/* ---------------- board popover ---------------- */}
            {/* Over the roster, not below the rail: the full catalog needs room to
                wrap, and the rail is 20rem wide. Scrim closes; so does Escape and
                picking a board. Custom… is the one choice that leaves it open —
                its JSON box lives inside. */}
            {showStage && stagePickerOpen && (
              <Box ref={boardPickerRef} position="absolute" inset="0" zIndex={20}>
                {/* Scrim: the roster behind reads as parked, and a click anywhere
                    off the panel closes — the popover has no OK/Cancel. */}
                <Box
                  position="absolute"
                  inset="0"
                  bg="rgba(20,9,24,0.66)"
                  onClick={() => {
                    setStagePickerOpen(false);
                    setStageHover(undefined);
                  }}
                />
                <Flex
                  role="dialog"
                  aria-label="Choose a board"
                  aria-modal={false}
                  direction="column"
                  position="relative"
                  maxH="100%"
                  overflowY="auto"
                  borderRadius="12px"
                  border="1px solid"
                  borderColor="rgba(255,255,255,0.18)"
                  bg="brand.surfaceDim"
                  boxShadow="0 20px 50px rgba(0,0,0,0.6)"
                  p="14px"
                  gap="10px"
                >
                  <Flex align="center" gap="10px" flexWrap="wrap">
                    <Text fontFamily="LeagueGothic" fontSize="18px" letterSpacing="0.08em" color="brand.accent">
                      CHOOSE A BOARD
                    </Text>
                    <Text fontSize="11px" color="whiteAlpha.500" fontFamily="SpaceGrotesk">
                      {format.label.toLowerCase()} · {eligibleBoards.length} boards + random
                    </Text>
                    <Box flex="1" minW="0" />
                    {/* A pair room is a plain Quick Match duel: catalog boards or Random only. */}
                    {!pairMode && (
                    <Button
                      type="button"
                      size="xs"
                      aria-pressed={selectedMapId === CUSTOM_MAP_ID}
                      aria-label="Custom board — paste map JSON"
                      onClick={() => onSelectMap(CUSTOM_MAP_ID)}
                      borderRadius="6px"
                      fontSize="12px"
                      fontWeight={600}
                      px="11px"
                      py="5px"
                      h="auto"
                      fontFamily="SpaceGrotesk"
                      bg={selectedMapId === CUSTOM_MAP_ID ? "brand.accent" : "transparent"}
                      color={selectedMapId === CUSTOM_MAP_ID ? "brand.surfaceDim" : "brand.parchment"}
                      border="1px solid"
                      borderColor={selectedMapId === CUSTOM_MAP_ID ? "brand.accent" : "rgba(255,255,255,0.2)"}
                      _hover={{ borderColor: "brand.accent" }}
                    >
                      Custom JSON…
                    </Button>
                    )}
                    <Box
                      as="button"
                      type="button"
                      aria-label="Close board picker"
                      onClick={() => {
                        setStagePickerOpen(false);
                        setStageHover(undefined);
                      }}
                      px="6px"
                      borderRadius="4px"
                      color="whiteAlpha.500"
                      _hover={{ color: "brand.accent", bg: "whiteAlpha.100" }}
                    >
                      <TbX size="16px" />
                    </Box>
                  </Flex>

                  <Grid templateColumns={{ base: "repeat(4, minmax(0, 1fr))", md: "repeat(8, minmax(0, 1fr))" }} gap="8px">
                    <StageTile
                      ariaLabel="Random board — rolled when the room is created"
                      title="Random"
                      glyph="🎲"
                      dashed
                      selected={selectedMapId === RANDOM_MAP_ID}
                      onSelect={() => {
                        onSelectMap(RANDOM_MAP_ID);
                        setStagePickerOpen(false);
                        setStageHover(undefined);
                      }}
                      onHover={() => setStageHover(randomStage)}
                      onBlurAway={onStageTileBlur}
                    />
                    {eligibleBoards.map((entry) => (
                      <StageTile
                        key={entry.id}
                        ariaLabel={entry.title}
                        title={entry.title}
                        thumbnailUrl={entry.thumbnailUrl}
                        selected={selectedMapId === entry.id}
                        onSelect={() => {
                          onSelectMap(entry.id);
                          setStagePickerOpen(false);
                          setStageHover(undefined);
                        }}
                        onHover={() => setStageHover({ kind: "board", entry })}
                        onBlurAway={onStageTileBlur}
                      />
                    ))}
                  </Grid>

                  {/* Custom board: the paste-JSON textarea, revealed only when the
                      Custom… chip is selected. Behavior (validation, BAD_MAP
                      bounce) unchanged — only its address moved. */}
                  {selectedMapId === CUSTOM_MAP_ID && (
                    <Flex direction="column" gap="0.4rem" maxW="32rem">
                      <Textarea
                        value={customMapJson}
                        onChange={(e) => onCustomMapJsonChange(e.target.value)}
                        placeholder="paste map JSON exported from /dev/map-editor — leave blank for the default board"
                        rows={4}
                        fontFamily="monospace"
                        fontSize="0.65rem"
                        bg="rgba(0,0,0,0.3)"
                        borderColor="whiteAlpha.200"
                        _hover={{ borderColor: "whiteAlpha.300" }}
                        _focus={{ borderColor: "brand.accent" }}
                        color="brand.parchment"
                      />
                      {mapError ? (
                        <Text color="#E06A5E" fontSize="0.65rem" fontFamily="SpaceGrotesk">
                          {mapError}
                        </Text>
                      ) : (
                        <Text fontSize="0.6rem" opacity={0.4} fontFamily="SpaceGrotesk">
                          only you set this up · other players just join the room link
                        </Text>
                      )}
                    </Flex>
                  )}
                </Flex>
              </Box>
            )}
          </Box>
        </Flex>
      </Grid>

      <HeroPreviewModal
        isOpen={!!previewHero}
        onClose={() => setPreviewHero(undefined)}
        deckId={previewHero ? HERO_DECK_IDS[previewHero.heroId] ?? null : null}
        heroName={previewHero?.name ?? ""}
        heroId={previewHero?.heroId}
        quickStats={
          previewHero
            ? { hp: previewHero.hp, move: previewHero.move, reach: previewHero.reach }
            : undefined
        }
      />

      <MapPreviewModal
        isOpen={!!previewMap}
        onClose={() => setPreviewMap(null)}
        entry={previewMap}
      />

      {/* ---------------- mobile fixed create bar ---------------- */}
      <Flex
        display={{ base: "flex", lg: "none" }}
        data-testid="pro-mobile-create-bar"
        position="fixed"
        left="0"
        right="0"
        bottom="0"
        zIndex={5}
        align="center"
        gap="0.75rem"
        px="1rem"
        py="0.65rem"
        bg="rgba(20,9,24,0.94)"
        borderTop="1px solid"
        borderColor="whiteAlpha.200"
        sx={{ backdropFilter: "blur(8px)" }}
      >
        {dockPanel ? (
          <Box flex="1" minW="0">
            {dockPanel}
          </Box>
        ) : pairMode ? (
          pairActions(true)
        ) : (
          <>
            <Text flex="1" fontSize="0.72rem" color="whiteAlpha.700" fontFamily="SpaceGrotesk" noOfLines={2}>
              {summary}
            </Text>
            {quickMatchButton("quick-match-mobile")}
            {createButton}
          </>
        )}
      </Flex>
    </Box>
  );
};

// ---------------------------------------------------------------------------
// LIVE mode
// ---------------------------------------------------------------------------

const LiveGame = ({
  room,
  heroParam,
  vsBot,
  debug,
  quickParam,
  rematch,
  tournamentRoom,
}: {
  room: string | null;
  heroParam: string | null;
  vsBot: BotDifficulty | null;
  debug: boolean;
  quickParam: boolean;
  /** parsed `?rematch=1` payload (lib/pro/rematch.ts), or null on any normal load */
  rematch: ParsedRematch | null;
  /** a tournament game, from TournamentGate; absent for every casual game */
  tournamentRoom?: GateTournament;
}) => {
  // Slow mode (issue #703) — read before the socket, because it is what the socket
  // paces STATE batches with. Persisted per browser; OFF leaves the socket's queue
  // layer completely inert.
  const [slowMode, toggleSlowMode] = useSlowMode();
  // Combat pace (player feedback: combat reads too fast to follow) — a per-device
  // multiplier applied to the VISUAL combat sequence (reveal, damage arc, damage
  // beat, settle dwell, math-beat chips). Deliberately separate from slow mode:
  // slow mode paces how fast SERVER batches apply (queuing), pace scales how long
  // the client's own animations take once a batch has already landed — see the
  // gotcha note in lib/pro/useProSocket.ts's drainApplyQueue.
  const [pace, cyclePace] = usePace();
  const paceScale = paceFactor(pace);
  // Turn reminder (player request: "I play matches alongside other things and
  // forget it's my move") — the per-device setting, default ON. The hook that
  // actually times the wait and fires the nudge is wired up below, once `view`
  // and `soundOn` (useGameFx) exist.
  const [turnReminderOn, toggleTurnReminder] = useTurnReminderSetting();
  const socket = useProSocket(WS_URL, debug, slowMode, isTournamentRoom);
  const { cosmeticHeroes, cosmeticConstants, cosmeticsStatus, status, roomId, roomInfo, snapshot, opponentConnected, seatPresence, turnTimer, ownTimerExpired, acknowledgeOwnTimerExpired, error, heroes, lobbies, roomPublic, replayBundle, createRoom, joinRoom, sendAction, respondToPrompt, requestUndo, respondToUndo, incomingUndo, undoPending, undoRejected, acknowledgeUndoRejected, undoUnavailable, acknowledgeUndoUnavailable, serverError, acknowledgeServerError, rateLimited, acknowledgeRateLimited, illegalAction, acknowledgeIllegalAction, resyncing, requestLobbies, setVisibility, trackHeroPicked, serverRestarting, gameLost, rematchNegotiable, rematchOffer, offerRematch, cancelRematch, respondToRematch, slowModeHeld, slowModePending, advanceSlowMode, skipSlowMode, revealState } = socket;
  // Read through refs inside the log effect: adding either to that effect's deps
  // would re-run it without a new snapshot and append the last batch's lines
  // twice. `slowModeHeldRef` is what pins the spotlight to the batch the player
  // is actually reading — see the capture below.
  const slowModeRef = useRef(slowMode);
  slowModeRef.current = slowMode;
  const slowModeHeldRef = useRef(slowModeHeld);
  slowModeHeldRef.current = slowModeHeld;
  // No extra request: the `/me` probe is a shared module-level store that
  // `useProSocket` has already kicked off. Only the forfeit dialog reads it —
  // cosmetic points exist for signed-in players, so only they are told what
  // conceding costs (#636).
  const accountState = useAccount();
  const { status: accountStatus } = accountState;
  // The jevx3 unlock gate (#933) reads the record vs Expert. A guest makes no
  // request (useAccountStats waits for "signed-in"); every non-ready state locks.
  // A signed-in player on the build-time allowlist is unlocked outright.
  const { status: statsStatus, stats: accountStats } = useAccountStats();
  const tierUnlock = tierUnlockProgress(
    statsStatus,
    accountStats,
    isAllowlisted(accountState, JEVX3_ALLOWLIST),
  );
  const [joined, setJoined] = useState(false);
  // The board brings its own pinch-zoom; a pinch that lands beside it must not
  // scale the whole page with the cards and the dock in it (player feedback).
  // Only while a match board is actually on screen (#893): the lobby, hero
  // picker and waiting room keep the browser's zoom, an accessibility tool.
  usePageZoomGuard(matchBoardOnScreen({ joined, snapshot, gameLost, error }));
  // `selectedHeroId` holds a real hero id — or RANDOM_HERO_ID (#697), which is
  // resolved to one at the create/join click and written back here, so every
  // downstream reader (lobby label, bot tiers, "play a bot instead") only ever
  // sees a concrete fighter.
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  // Whether that fighter came out of the Random tile, so the waiting screen can
  // say so (🎲) instead of pretending it was hand-picked.
  const [rolledHero, setRolledHero] = useState(false);
  // Duel opponent seat. `chooseOpponent` is the player clicking a chip and locks
  // the seat against the post-hydration `?vs=` preset (#460/#593); `reviseOpponent`
  // is for machine-driven narrowing that isn't a choice. See lib/pro/opponentSeat.ts.
  const { opponent, chooseOpponent, reviseOpponent } = useOpponentSeat(vsBot);
  const [selectedFormat, setSelectedFormat] = useState<ProFormatId>("duel");
  // Quick Match (#687 ↔ engine #391): the search in flight — the hero we
  // committed plus how far down the polled lobby list we have walked. Null the
  // rest of the time, and null is what every "are we matchmaking?" branch below
  // keys off. The stepping itself lives in lib/pro/quickMatch.ts.
  const [quickSearch, setQuickSearch] = useState<QuickMatchSearch | null>(null);
  const [botSlotPlan, setBotSlotPlan] = useState<BotSlotPlan>({});
  // Chosen board in the create flow: a MAP_CATALOG id, CUSTOM_MAP_ID, or
  // RANDOM_MAP_ID. Starts on Random (#685) — it's eligible in every format, so
  // it survives format switches; a hand-picked board that the new format can't
  // host still falls back to `defaultMapIdForFormat`.
  const [selectedMapId, setSelectedMapId] = useState<string>(RANDOM_MAP_ID);
  // The board Random actually rolled at create time, so the lobby can name the
  // real board instead of "Random". Null whenever the pick isn't a rolled one.
  const [rolledMapId, setRolledMapId] = useState<string | null>(null);
  const [aiHeroId, setAiHeroId] = useState<string | null>(null);
  // A tier can stop being offered while it is armed — switch to a fighter the
  // server doesn't serve Expert for and the already-picked Expert seat would be
  // sent anyway, only to be refused (BAD_MESSAGE) after the create click. Prune
  // the moment the offer changes, dropping to the strongest tier still offered.
  // Joined to a string so the effect re-runs on a CHANGE of offer, not on every
  // render's fresh array identity.
  // A tier the player hasn't unlocked yet (#933) is pruned the same way.
  const lockedTierSet = lockedTiers(tierUnlock);
  const armedTierKey = availableBotTiers(heroes, [
    selectedHeroId,
    selectedFormat === "duel" ? aiHeroId : null,
  ])
    .filter((t) => !lockedTierSet.includes(t))
    .join(",");
  useEffect(() => {
    const offered = armedTierKey.split(",") as BotDifficulty[];
    reviseOpponent((prev) => (prev === "human" ? prev : coerceBotTier(prev, offered)));
    setBotSlotPlan((prev) => {
      let changed = false;
      const next = Object.fromEntries(
        Object.entries(prev).map(([player, occupant]) => {
          if (occupant === "human" || occupant === undefined) return [player, occupant];
          const coerced = coerceBotTier(occupant, offered);
          if (coerced !== occupant) changed = true;
          return [player, coerced];
        }),
      ) as BotSlotPlan;
      return changed ? next : prev;
    });
    // `reviseOpponent` is a stable setState — listed only to satisfy the lint rule,
    // which can't see that through the hook boundary.
  }, [armedTierKey, reviseOpponent]);
  // Per-decision move timer (issue #223), create flow only: seconds each seat has
  // to act. 0 = off (the default) → CREATE_ROOM omits turnTimerSeconds and the
  // room behaves exactly as today. The toggle flips between 0 and a default preset.
  const [turnTimerSeconds, setTurnTimerSeconds] = useState(0);
  // Opening-hand mulligan (engine #395, issue #631), create flow only. The
  // engine defaults it ON for new games, so true is the default here too and
  // only an explicit opt-out puts `mulligan: false` on CREATE_ROOM.
  const [mulligan, setMulligan] = useState(true);
  // Battlefield items (engine #519, issue #725), create flow only. Items are
  // printed on the map, so ON is the default; the choice is only offered (and
  // the opt-out only sent) when the chosen board actually carries items.
  const [itemsEnabled, setItemsEnabled] = useState(true);
  const [selectedFighter, setSelectedFighter] = useState<FighterId | null>(null);
  // Dock-armed relocation (engine #535; review of #748): the board never
  // relocates on a bare click — the dock's "Start maneuver elsewhere" row arms
  // the mode, and only an armed click may send RELOCATE_FIGHTER. The armed state
  // is the FIGHTER whose origins are showing (#764), so a seat with two
  // relocating fighters gets one row each and the dashed picks always belong to
  // a named fighter. Auto-disarm whenever that fighter's offers end (commit,
  // phase change, the once-per-maneuver ledger) so the mode never outlives its
  // dock row — note it no longer watches `selectedFighter`: arming is what
  // selects, not the other way round. This hook lives with the others ON
  // PURPOSE: the page's snapshot guard returns early below, and hooks must run
  // on every render.
  const [relocateArmed, setRelocateArmed] = useState<FighterId | null>(null);
  useEffect(() => {
    const stillOffered =
      relocateArmed != null &&
      snapshot?.view?.turnPhase === "MANEUVER_MOVE" &&
      snapshot.legalActions.some(
        (a) => a.type === "RELOCATE_FIGHTER" && a.fighter === relocateArmed
      );
    if (!stillOffered) setRelocateArmed(null);
  }, [snapshot, relocateArmed]);
  // Incremental-maneuver stepping (issue #285): the LOCAL hop-by-hop preview for
  // the selected fighter, scoped to that fighter so it never leaks across a
  // re-selection. null = no preview in flight (fresh). Nothing is sent until the
  // move commits — the whole accumulated path lands as one MOVE_FIGHTER.
  const [step, setStep] = useState<{ fighter: FighterId; state: StepState } | null>(null);
  // Incremental EFFECT movement (issue #654): the local walk of a CHOOSE_SPACE move
  // prompt, keyed by promptId so a new prompt (or an answered one) always starts
  // fresh. Nothing here has been sent — the route only reaches the server on commit.
  const [promptStep, setPromptStep] = useState<{ promptId: string; state: StepState } | null>(null);
  // First space tapped in a two-tap LARGE-fighter move pick (issue #132), scoped
  // to the prompt it belongs to so a stale anchor never leaks into the next one.
  const [poseAnchor, setPoseAnchor] = useState<{ promptId: string; space: SpaceId } | null>(null);
  // Snake-step disambiguation (issue #658). Walking a LARGE body is a single-choice
  // gesture everywhere except one spot: a space BOTH ends of the body could lead
  // into (or a far destination offered under several final poses). `space` is that
  // click, `key` scopes it to the walk it belongs to (fighter id for a maneuver,
  // promptId for an effect move) so it can never leak into the next one. The
  // candidates themselves are recomputed from the graph, never cached.
  const [poseChoice, setPoseChoice] = useState<{ key: string; space: SpaceId } | null>(null);
  // "Who would move here" cues (issue #320 follow-up). `hoveredSpace`/`hoveredFighter`
  // are pointer-only (touch never sets them). `moveChoice` is the touch-safe
  // ambiguity resolver: a move space reachable by >1 of your fighters anchors here
  // instead of silently moving the first one, and the next fighter click commits.
  const [hoveredSpace, setHoveredSpace] = useState<SpaceId | null>(null);
  const [hoveredFighter, setHoveredFighter] = useState<FighterId | null>(null);
  const [moveChoice, setMoveChoice] = useState<{ space: SpaceId; candidates: FighterId[] } | null>(null);
  const [reportBugOpen, setReportBugOpen] = useState(false);
  const [forfeitOpen, setForfeitOpen] = useState(false);
  // Opening-hand mulligan (issue #622 ↔ engine #395): the answer this seat has
  // already sent, latched by promptId so the buttons can't be fired twice while
  // the answering STATE is in flight and so the waiting line can say which way
  // you went. Cleared whenever no mulligan window is open, so a reopened window
  // (rewind/resume) always starts undecided.
  const [mulliganAnswer, setMulliganAnswer] = useState<{ promptId: string; choice: MulliganChoice | null } | null>(null);
  const mulliganWindowOpen = isMulliganPrompt(snapshot?.prompt);
  useEffect(() => {
    if (!mulliganWindowOpen) setMulliganAnswer(null);
  }, [mulliganWindowOpen]);
  // Client-side memory that YOU chose to forfeit (vs. being swept by combat), so
  // the continuing-game spectator panel can say "You forfeited — spectating"
  // instead of the generic elimination copy. Resets on refresh — the panel then
  // degrades to the neutral "eliminated" wording, which stays accurate either way.
  const [iForfeited, setIForfeited] = useState(false);
  // Spacebar performs the sole available dock action (issue #353). The single
  // window listener is registered once and reads the current eligible action
  // through a ref, so it needn't re-bind on every snapshot. Kept in sync each
  // render below (see `soleActionRef.current = …` after `listActions`).
  const soleActionRef = useRef<Action | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return; // holding space must not spam the action
      if (e.code !== "Space" && e.key !== " ") return;
      const action = soleActionRef.current;
      if (!action) return; // 0 or 2+ options, prompt open, or not your turn
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || el?.isContentEditable) return;
      // A modal/dialog (ForfeitDialog, etc.) owns the keyboard while open — never
      // fire the shortcut underneath one. Chakra portals mark them aria-modal, and
      // so does slow mode's action spotlight (#703): while the player is reading a
      // held batch, no action may fire under it.
      if (typeof document !== "undefined" && document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault(); // stop page scroll and a native re-fire if the button has focus
      sendAction(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sendAction]);
  // Number hotkeys 1–9 fire the dock's rows (issue #514) — the multi-option
  // counterpart to the spacebar above, and built the same way: one window
  // listener reading a ref, so it never re-binds per snapshot. The ref holds the
  // rows in RENDERED (post-sort) order, so a digit always fires the row wearing
  // that chip. Only dock rows are ever in the ref — Undo, Forfeit, and prompt
  // options are unreachable by digit on purpose.
  const hotkeyActionsRef = useRef<Action[]>([]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      // Leave browser/OS chords (⌘1 tab switching, alt-digit) alone.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!/^[1-9]$/.test(e.key)) return;
      const action = hotkeyActionsRef.current[Number(e.key) - 1];
      if (!action) return; // fewer rows than that, prompt open, or not your turn
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || el?.isContentEditable) return;
      // A modal/dialog — or the action spotlight (#703) — owns the keyboard while
      // open. Same guard as the spacebar above.
      if (typeof document !== "undefined" && document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      sendAction(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sendAction]);
  // Issue #80: a just-committed MOVE_FIGHTER tweens through its whole path
  // instead of snapping — held here so the board keeps rendering it while
  // the authoritative STATE (which may already show the fighter arrived)
  // comes back over the wire.
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  usePendingMoveTimeout(pendingMove, () => setPendingMove(null));
  // An OPPONENT's move arrives only as an authoritative STATE view — nothing set
  // a pendingMove, so the enemy token used to teleport (issue #149). Derive one
  // by diffing snapshots; your own moves stay on the optimistic path above.
  const { incomingMove, clearIncoming } = useIncomingMoveTween(snapshot);

  // Atomic position swaps (protocol v31 ↔ engine #445). A separate channel from
  // the move tween on purpose: a swap has NO route, so it must not glide, and
  // the tween above deliberately ignores the fighters named here. Both seats'
  // figures play it — a swap is never a move the viewer committed.
  const positionSwaps = usePositionSwaps(snapshot);
  // Defender substitution (protocol v34 ↔ engine #494 — Ripley's *GET BEHIND
  // ME*). The view already re-points `combat.target` on its own, so this channel
  // exists to SAY SO: without it the attack arrow silently jumps to a fighter
  // nobody attacked and the damage lands on the wrong-looking figure. Held for
  // as long as the view agrees the substitution stands, not on a timer.
  const defenderSwap = useDefenderSwap(snapshot);
  const attackerSwap = useAttackerSwap(snapshot);
  // The DECLARED target of the live attack action (issue #694). The hook above only
  // sees substitutions INSIDE a combat; this one is what catches an attack that
  // opened somewhere else entirely — Grievous's Multi-Arm Barrage picks Combat 2's
  // target at commit time, so the second combat arrives against a fighter the
  // player never declared against and no v34 event is emitted at all.
  const combatTargeting = useCombatTargeting(snapshot);
  // Custom-map playtest (create flow): raw JSON persists across a BAD_MAP bounce
  // so a power user can fix the board and retry without re-pasting.
  const [customMapJson, setCustomMapJson] = useState("");
  const [mapError, setMapError] = useState<string | null>(null);
  // The board behind the "submit this map" link — only when THIS player created
  // the room with a (server-accepted) custom board. null otherwise. The JSON is
  // re-serialized from the normalized map so what lands on the clipboard is the
  // same engine-native shape the editor's export box produces (#756).
  const mapSubmit = useMemo(() => {
    const t = customMapJson.trim();
    if (!t) return null;
    try {
      const map = normalizeMap(JSON.parse(t));
      return { map, json: JSON.stringify(map, null, 2) };
    } catch {
      return null;
    }
  }, [customMapJson]);
  const [submitMapOpen, setSubmitMapOpen] = useState(false);
  // Art fetch (unbrewed-api, matched by title against the server catalog) —
  // must run unconditionally; no-ops until the first STATE arrives.
  // Equipped cosmetics, decoded once per snapshot from each seat's opaque
  // `cosmetics` blob (issue #615). PURELY DECORATIVE and total: an unparseable
  // blob, an unknown hash and a seat that published nothing all resolve to base
  // art. `hideCosmetics` is the player's own "hide opponent cosmetics" setting;
  // it drops OTHER seats' loadouts and never their own.
  const [hideCosmetics, toggleHideCosmetics] = useHideOpponentCosmetics();
  const cosmetics = useMemo(
    () => seatCosmetics(snapshot?.view.players, { hideOthers: hideCosmetics }),
    [snapshot, hideCosmetics]
  );
  const { resolveCard, resolveHero, resolveRuleCards, resolveFighterToken } = useProCardArt(
    snapshot ? heroIdsForArt(snapshot.view) : [],
    snapshot?.view.catalog ?? {},
    cosmetics
  );

  // owner seat -> heroId, so the board can resolve a fighter's token art by hero
  // (ViewFighter carries owner + kind, not heroId). Rebuilt per snapshot; empty
  // until the first STATE arrives (board then draws initials-only tokens).
  const ownerHeroIds = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of snapshot?.view.players ?? []) m[p.id] = p.heroId;
    return m;
  }, [snapshot]);
  // owner seat -> { badge, heroArtUrl }: one map feeding BOTH the token badge and
  // the flag-driven portrait swap (Thetis tide), resolved from the same
  // HERO_STATE_FLAGS entry. Rebuilt per snapshot so mid-game flag flips re-render.
  const ownerTokenState = useMemo(
    () => fighterTokenStateByOwner(snapshot?.view.players ?? []),
    [snapshot]
  );
  // v38 secret marks (issue #1453): the board's fighters with THIS viewer's visible
  // marks folded onto their bearers, so the Marked badge rides the status pipeline on
  // the flat board and the table alike. The same array when no seat has a mark.
  const boardFighters = useMemo(
    () => (snapshot ? withSecretMarkStatuses(snapshot.view.fighters, visibleSecretMarks(snapshot.view), snapshot.view.you) : []),
    [snapshot]
  );

  // Registry of fighter-token DOM elements, populated by ProBoard's tokens, read at
  // arc-launch time to measure the defender's viewport rect (#382). A Map ref rather
  // than state so registration never re-renders.
  const fighterElsRef = useRef<Map<string, HTMLElement>>(new Map());
  // The combat panel's clash point (seam between the cards) — the arc's launch origin.
  const clashRef = useRef<HTMLDivElement | null>(null);

  // Sounds + transient board visuals, derived by diffing snapshots (useGameFx). The
  // refs let the damage-arc (#382) measure its endpoints at launch. `paceScale`
  // stretches the arc's launch/flight and how long a board overlay stays legible.
  const { boardFx, arcs, hurtKey, soundOn, visualOn, toggleSound, toggleVisual } = useGameFx(
    snapshot,
    { fighterEls: fighterElsRef, clashRef },
    paceScale
  );

  // Lobby "match found" cue (issue #689): the waiting host tabbed away, so the
  // moment the room fills and the game begins we chime and shout it from the tab
  // title. The decision (who is waiting, when it fires, exactly once) is
  // lobbyCue.ts; `soundOn` is the SAME setting the HUD's speaker chip flips, so
  // a mute made in a match still holds in the next lobby.
  const lobbyHasBot =
    vsBot !== null ||
    opponent !== "human" ||
    Object.values(botSlotPlan).some((seat) => seat && seat !== "human") ||
    !!roomInfo?.roster?.some((seat) => seat.bot);
  useLobbyMatchCue({
    roomId,
    seated: !!roomInfo,
    seatsFilled: roomInfo?.seats.length ?? 0,
    requiredPlayers: roomInfo?.requiredPlayers ?? 0,
    started: !!snapshot,
    hasBot: lobbyHasBot,
    soundOn,
  });

  // Turn reminder (player request: "I play matches alongside other things and
  // forget it's my move") — nudges this seat once its turn, or a combat
  // defense it owes, has sat untouched for a while. `soundOn` is the SAME
  // setting the HUD's speaker chip flips; `turnReminderOn` is its own
  // per-device toggle (default ON, surfaced in the HUD as a bell chip).
  // `snapshot?.view ?? null` rather than destructuring — this hook has to run
  // unconditionally, before the pre-game early return below ever narrows
  // `snapshot`.
  const { pulse: turnReminderPulse } = useTurnReminder({
    view: snapshot?.view ?? null,
    legalActionCount: snapshot?.legalActions.length ?? 0,
    enabled: turnReminderOn,
    soundOn,
  });

  // Combat callouts (issue #162): full-screen turn/defend/reveal flourishes.
  // Decorative-only; a separate hook so the board-FX loop above stays
  // byte-identical. `paceScale` stretches the reveal stagger + each callout's
  // on-screen life.
  const combatCallouts = useCombatCallouts(snapshot, paceScale, (s) => {
    // The batch that opens The Funny One!'s hand picker (issue #1706): the picker
    // IS the revealed hand, so its card callouts are never queued. Same test the
    // prompt panel uses to decide whether to show the picker.
    const p = s.prompt;
    return (
      !!p &&
      p.player === s.view.you &&
      !!revealedHandPick(p, s.events, (id) => s.view.players.find((x) => x.id === id)?.handCount)
    );
  });

  // The strike beat (issue #381): after the flip settles, the attack card slams
  // the defense card and it reacts by outcome. `lingeringCombat` freezes a combat
  // that resolves+ends in one batch so the panel survives long enough to play it.
  // `paceScale` stretches the strike's life and the panel's linger/hold together —
  // the #517 invariant holds at every pace (see scaledCombatTiming).
  const { strike, lingeringCombat, lingerHold } = useCombatStrike(snapshot, paceScale);
  // The same beat for the tabletop's 3D minis (#962): who lunges at whom, and
  // when, on the panel's own (paced) clock — the minis lunge and recoil with
  // the cards. Presentation only.
  const liveCombat = snapshot?.view.combat ?? null;
  const tableStrike = useMemo((): TableStrike | null => {
    // Only the combat the strike itself resolved — never a chained next one.
    const pair = strike ? combatForStrike(strike, lingeringCombat, liveCombat) : null;
    if (!strike || !pair) return null;
    const t = scaledCombatAnimTiming(paceScale);
    return {
      key: strike.key,
      attacker: pair.attacker,
      target: pair.target,
      variant: strike.variant,
      damage: strike.damage,
      lungeDelayMs: t.strikeDelay * 1000,
      lungeMs: t.strikeLungeDur * 1000,
      contactMs: t.strikeContactDelay * 1000,
      reactMs: t.strikeReactDur * 1000,
    };
  }, [strike, lingeringCombat, liveCombat, paceScale]);

  // The math beat (issue #382): value modifiers fly in as chips onto the value
  // pill, which ticks toward the effective value; paced through the shared battle
  // timeline. Purely decorative — gated off (raw values shown) when visual-fx is
  // off OR reduced motion is requested (the count-up is motion too), exactly like
  // the strike. `paceScale` stretches the chip run and count-up cadence too.
  const combatValueFx = useCombatValueFx(snapshot, paceScale);
  const reducedMotion = !!useReducedMotion();

  // Lively tokens (issue #320): per-fighter recoil/lunge/brace/topple gestures,
  // diffed off the same snapshots. Opt-in behind the `tokenLife` beta flag; the
  // hook always advances its prevViewRef but emits nothing while off, so toggling
  // it on mid-game diffs cleanly. Passing null to ProBoard when off keeps the
  // token DOM byte-identical.
  const [tokenLifeOn] = useFlag("tokenLife");
  const tokenGestures = useTokenLife(snapshot, tokenLifeOn);

  // A new authoritative snapshot invalidates the transient move-choice anchor and
  // any lingering hover cue (the legal-action set may have changed under it).
  useEffect(() => {
    setMoveChoice(null);
    setHoveredSpace(null);
    setHoveredFighter(null);
  }, [snapshot]);

  // GAME_OVER pushes a self-contained bundle to both seats (protocol v7). Save it
  // to the local Replays store so the match is scrubbable later (issue #122). Runs
  // once per bundle; saveReplay is idempotent by content, so a refresh won't dup it.
  const savedBundleRef = useRef<ReplayBundle | null>(null);
  useEffect(() => {
    if (!replayBundle || savedBundleRef.current === replayBundle) return;
    savedBundleRef.current = replayBundle;
    toastReplaySaveResult(saveReplay(replayBundle));
  }, [replayBundle]);

  // "Copy share link" on the win screen (#698). The replay link the dock hands
  // out is a localStorage deep-link — honest for the player, useless to anyone
  // they paste it to — so signed-in players get the shareable one right there:
  // upload the bundle, copy the public /share/replay/<uuid> URL.
  const [sharingReplay, setSharingReplay] = useState(false);
  const copyReplayShareLink = useCallback(async () => {
    if (!replayBundle) return;
    setSharingReplay(true);
    const res = await shareReplayLink(replayBundle);
    setSharingReplay(false);
    if (res.ok) toast.success(`Share link copied — ${res.url}`, { duration: 7000 });
    else toast.error(`${res.title} — ${res.description}`, { duration: 7000 });
  }, [replayBundle]);

  // One-tap rematch (issue #TBD): the winner screen's Rematch button target —
  // a /pro/game?rematch=1&... link encoding this SAME game's setup (see
  // lib/pro/rematch.ts for exactly what carries over). Built from the replay
  // bundle every seat receives at GAME_OVER plus the room's recorded bot seats
  // — NOT the ROOM_STATUS roster, which a bot room and a mid-game reload never
  // get (#876) — so whoever presses it, winner or loser, vs AI or not, gets an
  // equally faithful rematch. Null until the bundle lands, which the dock
  // treats as "not ready yet" rather than rendering a broken link.
  const finishedSetup = useMemo(() => {
    if (!replayBundle || !roomInfo?.you) return null;
    const { config } = replayBundle;
    return buildFinishedGameSetup({
      players: config.players,
      bots: roomInfo.bots ?? {},
      you: roomInfo.you,
      formatId: config.formatId ?? roomInfo.formatId,
      turnTimerSeconds: roomInfo.turnTimerSeconds,
      mulliganWasOn: config.options?.mulligan === true,
      itemsWereOff: config.options?.itemsDisabled === true,
      mapId: config.mapId ?? null,
    });
  }, [replayBundle, roomInfo]);
  const rematchHref = useMemo(
    () => (finishedSetup ? `/pro/game?${new URLSearchParams(rematchQuery(finishedSetup)).toString()}` : null),
    [finishedSetup]
  );

  // Rematch offer/confirm (p2p #880): with another HUMAN at the table and an
  // engine that serves the negotiation (bound at v35 — see lib/pro/wireVersion),
  // Rematch asks them instead of creating a room of our own; two separate
  // one-tap rooms is what split players apart before. Vs AI there is nobody to
  // ask, and a v34 engine can't carry the question, so both keep the link.
  // Built from the view + the room's recorded bot seats, NOT the replay bundle:
  // the server rebuilds the setup itself, and a reload into a finished room
  // gets no second bundle — the requester who refreshes mid-offer must still
  // see "Waiting…". Bot seats unknown (never recorded here) → the link.
  const rematchView = snapshot?.view ?? null;
  const rematchNegotiation = useMemo<RematchNegotiation | null>(() => {
    const bots = roomInfo?.bots;
    if (!rematchNegotiable || !rematchView?.winner || !bots) return null;
    const humans = rematchView.players.filter((p) => p.id !== rematchView.you && !bots[p.id]);
    if (humans.length === 0) return null;
    const nameOf = (player: PlayerId) =>
      seatNameplate(
        { ...rematchView.players.find((p) => p.id === player), id: player, you: player === rematchView.you },
        rematchView.players.length
      );
    return {
      state: rematchOffer,
      nameOf,
      waitingFor: humans.length === 1 ? nameOf(humans[0].id) : "the other players",
      onOffer: offerRematch,
      onCancel: cancelRematch,
      onRespond: respondToRematch,
    };
  }, [rematchNegotiable, roomInfo, rematchView, rematchOffer, offerRematch, cancelRematch, respondToRematch]);

  // Everyone agreed: the server built the room and seated us (its token is
  // stored). A full page load onto it RECONNECTs like any refresh does —
  // nothing of this finished game's socket state follows us in.
  const rematchReadyRoom = rematchOffer.phase === "ready" ? rematchOffer.roomId : null;
  useEffect(() => {
    if (!rematchReadyRoom) return;
    const query = new URLSearchParams({ room: rematchReadyRoom });
    if (debug) query.set("debug", "");
    window.location.href = `/pro/game?${query.toString()}`;
  }, [rematchReadyRoom, debug]);

  // Pinch/scroll zoom + drag pan on the board (issue #120), now the default
  // interaction: the board fills the whole stage and the fixed HUD/hand/dock
  // float over it (issue #450). Turning the flag off falls back to the old
  // boxed, padded board — no transform, no gestures.
  const [zoomMapOn] = useFlag("zoomMap");
  // Board presentation (tabletop board view phase 1): flat (default) or
  // tabletop, per device — same game, same socket, same handlers; only which
  // board component renders below changes.
  const [preferredBoardView, toggleBoardView] = useBoardView();
  // Which arrangement this viewport gets (issue #708). Desktop (>= 62em) is the
  // floating-overlay layout below, untouched; anything narrower mounts the
  // mobile arrangement of the same components. Read via matchMedia rather than
  // Chakra's useBreakpointValue, which touches `window` during the static
  // prerender of this page and fails the export — see lib/pro/useProLayout.
  const { mobile, rail, mode } = useProLayout();
  // A portrait phone always draws the flat board (#870): the tabletop has no
  // counter-rotation for the 90°-turned portrait frame. The stored preference
  // is untouched, so turning back to landscape returns to the tabletop. A map
  // with a region (Baba Yaga's Hut) no longer forces the flat board (#922):
  // TableBoard renders its main spaces in 3D and floats the region as its own
  // 2D inset panel.
  const wantedBoardView = resolveBoardView(preferredBoardView, mode);
  // The tabletop's code is its own chunk (#893): fetched the first time the
  // tabletop is wanted — at mount for a device that stored it, which is still
  // in the lobby — and the flat board stays up until it has arrived, so the
  // switch never shows an empty stage.
  const TableBoard = useLazyTableBoard(wantedBoardView === "table");
  const boardView = wantedBoardView === "table" && !TableBoard ? "flat" : wantedBoardView;
  // Pre-rendered miniatures for the tabletop view (lib/pro/figures): the
  // owner's private set (git-ignored, absent on every deploy) and the
  // committed open-licence set (#903). A hero without a figure keeps its
  // token standee. Fetched only once the tabletop is shown: the flat board
  // draws no figures (#877).
  const { private: privateFigures, open: openFigures } = useFigureManifests(boardView === "table");
  const figureManifests = useMemo(() => ({ private: privateFigures, open: openFigures }), [privateFigures, openFigures]);
  // 3D minis (#945/#953): null — no "3D minis" option — until the tabletop is
  // shown, and for good where WebGL is unavailable or the renderer failed.
  // The manifest is fetched only then, so the first page load is unchanged.
  const minis3dSource = useMinis3dSource(boardView === "table");
  // The viewer's figure style (#903, #953): 3D minis, a sprite set, or
  // tokens, picked from one dropdown. Offered only as the choices that change
  // something on THIS board — none at all when every hero here would be a
  // token anyway. Each hero then stands at its best available level under
  // the style: 3D mini → sprite mini → token.
  const [preferredFigureStyle, chooseFigureStyle] = useFigureStyle();
  const figureStyles = useMemo(
    () =>
      figureStyleOptions(
        figureManifests,
        Object.entries(ownerHeroIds).map(([seat, heroId]) => ({ heroId, seat })),
        minis3dSource
      ),
    [figureManifests, ownerHeroIds, minis3dSource]
  );
  const figureStyle = effectiveFigureStyle(preferredFigureStyle, figureStyles);
  const heroPiece = (seat: string) =>
    pieceForStyle(figureManifests, minis3dSource, figureStyle, ownerHeroIds[seat], seat);
  // The viewer's zone-disc preference for the tabletop (#1395): off by
  // default — the art carries the zones — and opaque discs when on.
  const [zoneDiscs, toggleZoneDiscs] = useZoneDiscs();
  // The tabletop HUD (lib/pro/tableHud): a landscape phone looking at the
  // tabletop board gets plates, a banner, a fanned hand and a hexagon instead
  // of the decision rail. The flat board keeps its rail, untouched.
  const hud = rail && boardView === "table";
  // The HUD's fit is arithmetic, so it needs the notch's width as a number.
  const safeArea = useSafeAreaInsets(hud);
  // The PERSISTENT mobile chrome is measured, not assumed — the HP-chip row
  // grows a timer bar, the bottom controls grow with the fan-peek. The decision
  // sheet, hand drawer and log sheet are deliberately NOT measured: they are
  // overlays over a full-bleed board, and re-fitting the map under each one
  // would make the board jump every time a prompt opened.
  // Held as elements (callback refs into state), not ref objects: the controls
  // mount after this hook first runs and the sheet swaps nodes with the slim pick
  // bar, and the measurement has to follow whichever node is mounted (#1738).
  const [mobileChipsEl, mobileChipsRef] = useState<HTMLDivElement | null>(null);
  const [mobileControlsEl, mobileControlsRef] = useState<HTMLDivElement | null>(null);
  const [mobileSheetEl, mobileSheetRef] = useState<HTMLDivElement | null>(null);
  const [mobileSheetShown, setMobileSheetShown] = useState(false);
  const mobileChipsH = useElementHeight(mobileChipsEl, mobile);
  // The desktop HUD's measured bottom: the Keen Hearing panel sits below it, however
  // many sidekick rows have grown the plates.
  const [hudOverlayEl, setHudOverlayEl] = useState<HTMLDivElement | null>(null);
  const hudBottom = useElementBottom(mobile ? null : hudOverlayEl);
  const mobileControlsH = useElementHeight(mobileControlsEl, mobile && !rail);
  // The decision sheet IS counted (unlike the hand drawer and the log): it is
  // force-open for whole stretches of a game, and a board centred behind it
  // sits half off-screen under a screenful of empty table.
  const mobileSheetH = useElementHeight(mobileSheetEl, mobile && !rail && mobileSheetShown);
  // px of the stage hidden behind that chrome, so the initial fit centers the
  // board in the part of the screen nothing is standing on. Mirrors the padding
  // the non-zoom fallback below still uses.
  const boardFitInset = useMemo(
    () =>
      hud
        ? tableHudFitInset({ sheetShown: mobileSheetShown, safe: safeArea })
        : boardFitInsetFor({
            mode,
            chipsH: mobileChipsH,
            controlsH: mobileControlsH,
            sheetH: mobileSheetH,
          }),
    [hud, mode, mobileChipsH, mobileControlsH, mobileSheetH, mobileSheetShown, safeArea]
  );
  // The activity log floats permanently on desktop; on mobile it is a sheet the
  // Log button opens. The hand is a drawer on mobile portrait (direction B) —
  // closed at rest, so the board keeps the whole screen.
  const [logOpen, setLogOpen] = useState(false);
  // "Which cards are gone?" is asked all game and decides whether an attack is
  // safe. Both piles are public; on a phone they used to sit two taps deep in a
  // seat sheet, so they get their own button next to the log (player feedback).
  const [discardsOpen, setDiscardsOpen] = useState(false);
  const [handOpen, setHandOpen] = useState(false);

  // Choose-a-player card faces (issue #861 — The Narrator's Foreshadowing): the
  // CARD_REVEALEDs from the SAME STATE batch that opened the current prompt,
  // keyed by promptId so an older batch's reveal can never attach to a later
  // prompt and a mid-prompt reconnect (no events replayed) simply finds none.
  // `events` is that whole batch, for the look-at-their-hand picker (#1691), which
  // also needs to know WHERE in the batch the reveals sit.
  const [promptReveals, setPromptReveals] = useState<{ promptId: string; reveals: RevealedCard[]; events: GameEvent[] } | null>(null);
  useEffect(() => {
    const p = snapshot?.prompt;
    const mine = p && p.player === snapshot?.view.you ? p : null;
    const events = snapshot?.events ?? [];
    const reveals: RevealedCard[] = events.flatMap((e) =>
      e.type === "CARD_REVEALED" ? [{ player: e.player, card: e.card }] : [],
    );
    setPromptReveals((prev) => {
      if (!mine) return null;
      if (prev?.promptId === mine.promptId) return reveals.length ? { promptId: mine.promptId, reveals, events } : prev;
      return reveals.length ? { promptId: mine.promptId, reveals, events } : null;
    });
  }, [snapshot]);

  // Pick-the-returned-cards queue (issue #1691 — POMNI's *The Funny One!*): the
  // multi-pick view answers the count prompt and leaves the chosen cards here;
  // each following CHOOSE_TARGET is answered from it as it arrives. The ref is
  // what the effects read (a STATE can land before the state copy re-renders);
  // the state copy only drives the "returning…" line. See lib/pro/multiPickQueue.
  const pickQueueRef = useRef<PickQueue | null>(null);
  const [pickQueue, setPickQueueState] = useState<PickQueue | null>(null);
  const setPickQueue = useCallback((q: PickQueue | null) => {
    pickQueueRef.current = q;
    setPickQueueState(q);
  }, []);
  // The count prompt the picker answered, so that reveal's fallback panel stays away.
  const [pickedPromptId, setPickedPromptId] = useState<string | null>(null);
  useEffect(() => {
    if (!pickQueueRef.current) return;
    const p = snapshot?.prompt;
    const step = stepPickQueue(pickQueueRef.current, p && p.player === snapshot?.view.you ? p : null);
    // A send that did not go out leaves the prompt for the player to answer.
    const sent = !step.answer || respondToPrompt(step.answer.promptId, step.answer.optionId);
    setPickQueue(sent ? step.queue : null);
  }, [snapshot, respondToPrompt, setPickQueue]);
  // Anything that says the answers did not land as planned — a rejected action,
  // a server error, a rate limit, an expired move timer, a resync or a dropped
  // socket — drops the queue: whatever prompt is up is then answered by hand.
  useEffect(() => {
    if (illegalAction || serverError || rateLimited || ownTimerExpired || resyncing || status !== "open") {
      setPickQueue(null);
    }
  }, [illegalAction, serverError, rateLimited, ownTimerExpired, resyncing, status, setPickQueue]);
  // …and so does silence: an answer that gets neither a new prompt nor an error
  // (nothing times out in an untimed room) must not leave "Returning…" up for
  // good. Each answer restarts the clock; a late STATE is then answered by hand.
  const pickQueueWaitingOn = pickQueue?.answered ?? null;
  useEffect(() => {
    if (pickQueueWaitingOn === null) return;
    const t = setTimeout(() => setPickQueue(null), PICK_QUEUE_STALL_MS);
    return () => clearTimeout(t);
  }, [pickQueueWaitingOn, setPickQueue]);

  // Activity feed: diff each view against the previous one (see gameLog.ts).
  const [logEntries, setLogEntries] = useState<ProLogEntry[]>([]);
  // Slow mode (#703): the batch the action spotlight is describing, tagged with
  // the snapshot it was computed from so the panel never renders stale text.
  const [spotlight, setSpotlight] = useState<{
    for: unknown;
    batch: ActionSpotlightBatch;
  } | null>(null);
  // The end reason (p2p #1397): GAME_ENDED rides in the final STATE's events
  // and nowhere else — it is not on the view, and the server omits events on
  // a reconnect — so it is captured the moment it arrives and kept for the
  // post-game panel. Null after a reload into a finished room: the panel
  // then omits the line rather than guess.
  const [gameEndReason, setGameEndReason] = useState<GameEndReason | null>(null);
  useEffect(() => {
    setGameEndReason(null);
  }, [roomId]);
  useEffect(() => {
    const reason = snapshot ? gameEndReasonOf(snapshot.events) : null;
    if (reason) setGameEndReason(reason);
  }, [snapshot]);
  // What you earned (p2p #1399): nothing is granted at game end, so the card
  // is a client-side delta — the pre-game `/me/stats` + cosmetics + badge
  // case this page already holds, against a bounded post-game refetch. The
  // badge case is the shared store `useProSocket` already probed (no second
  // request); the cosmetics are the socket's own copy for the same reason.
  const badgeCase = useBadges();
  const endedView = snapshot?.view ?? null;
  const gameOver = !!endedView && isGameOver(endedView);
  const earnedKind = useMemo(
    () =>
      endedView && gameOver
        ? earnedKindOf(endedView, roomInfo?.bots ?? null, gameResultOf(endedView) ?? "no-winner", gameEndReason, iForfeited)
        : null,
    [endedView, gameOver, roomInfo?.bots, gameEndReason, iForfeited],
  );
  const earned = useGameEarned({
    roomId,
    gameOver,
    signedIn: accountStatus === "signed-in",
    kind: earnedKind,
    heroId: endedView?.self.heroId ?? null,
    stats: accountStats,
    cosmeticHeroes,
    cosmeticsKnown: cosmeticsStatus === "ready",
    cosmeticConstants: cosmeticConstants ?? null,
    badges: badgeCase.badges,
  });

  // "How it went" (p2p #1398). Two routes to the same damage numbers:
  //  1. `liveStats` folds every STATE's events as they arrive — instant on the
  //     panel's first paint, but it only knows what this page saw (a reload
  //     starts it empty, and the join STATE carries no events).
  //  2. `expansionStats` is read off the replay expansion once the bundle has
  //     landed at game end: complete and reload-safe, fetched once per bundle,
  //     and it silently replaces the live numbers. A failed or diverged fetch
  //     leaves the live numbers in place.
  // Neither → the panel renders no card.
  const [liveStats, setLiveStats] = useState(EMPTY_GAME_STATS_ACCUMULATOR);
  const [expansionStats, setExpansionStats] = useState<GameStats | null>(null);
  useEffect(() => {
    setLiveStats(EMPTY_GAME_STATS_ACCUMULATOR);
    setExpansionStats(null);
  }, [roomId]);
  useEffect(() => {
    if (!snapshot) return;
    setLiveStats((acc) => reduceGameStats(acc, snapshot.events, snapshot.view));
  }, [snapshot]);
  useEffect(() => {
    if (!replayBundle) return;
    let live = true;
    void fetchReplayExpansion(replayBundle).then((res) => {
      if (!live || !res.ok) return;
      const stats = statsFromExpansion(res.expansion);
      if (stats) setExpansionStats(stats);
    });
    return () => {
      live = false;
    };
  }, [replayBundle]);
  const gameStats = expansionStats ?? (liveStats.observed ? liveStats.stats : null);
  const firstPlayer = expansionStats?.firstPlayer ?? liveStats.stats.firstPlayer ?? firstActorOf(replayBundle);

  // The game clock, CLIENT-OBSERVED: stamped when this page first receives a
  // STATE for the room (kept in sessionStorage so a reload resumes it), read
  // against the bundle's `endedAt`, else the moment this page saw GAME_OVER.
  // Not the engine's duration — it includes the creator's wait for a seat.
  const [clockStart, setClockStart] = useState<number | null>(null);
  const [clockEnd, setClockEnd] = useState<number | null>(null);
  useEffect(() => {
    setClockStart(null);
    setClockEnd(null);
  }, [roomId]);
  useEffect(() => {
    if (!snapshot || !roomId) return;
    setClockStart((prev) => prev ?? readOrMarkClockStart(roomId));
    if (isGameOver(snapshot.view)) setClockEnd((prev) => prev ?? Date.now());
  }, [snapshot, roomId]);
  const clockEndedAt = replayBundle?.meta.endedAt ?? clockEnd;
  const clockMs = clockStart !== null && clockEndedAt !== null ? Math.max(0, clockEndedAt - clockStart) : null;

  const prevViewRef = useRef<PlayerView | null>(null);
  // Live sub-attack chain (issue #596): the ref is the running value the next batch
  // advances from; the state copy is what the combat panel renders.
  const chainRef = useRef<SubAttackChainState>(EMPTY_SUB_ATTACK_CHAIN);
  // The parent of the sub-attack on the panel, kept across the result linger (the chain
  // state itself resets the moment the live combat is gone) — #1731.
  const lastSubParentRef = useRef<string | null>(null);
  const [chain, setChain] = useState<SubAttackChainState>(EMPTY_SUB_ATTACK_CHAIN);
  // Last Keen Hearing reveal, kept for its panel (U3); folded per STATE batch in
  // useProSocket (lib/pro/revealedHand.ts), not from `snapshot`.
  const revealedHand = revealState.panel;
  const logSeqRef = useRef(0);
  // One monotonic id per appended STATE batch (issue #298) — every line of a
  // batch shares it, so the log panel groups a single player action together.
  const logBatchRef = useRef(0);
  useEffect(() => {
    if (!snapshot) return;
    const next = snapshot.view;
    // Same stable squad numbers the board badges carry (issue #560), so a feed
    // line about one of six identical clones names the exact token ("Clone
    // Trooper 3 takes 2 damage"). Off-board scope: the clone this batch just
    // defeated still has to be nameable in its own death line.
    const logBadges = squadBadges(next.fighters, { includeOffBoard: true });
    const diff = diffViews(
      prevViewRef.current,
      next,
      (c) => cardLabel(next.catalog, c),
      snapshot.events,
      (f) => badgedFighterName(next.fighters, logBadges, f.id)
    );
    // Sub-attack CHAIN bookkeeping (issue #596 ↔ engine #359). Runs here because
    // this is the one effect that already sees BOTH views of a batch, and the
    // parent card of a chain is only readable in the pre-batch one. `before` is the
    // count entering the batch, so the n-th followup this batch dispatches is hit
    // `before + n + 1`.
    const before = chainRef.current;
    const after = advanceSubAttackChain(before, prevViewRef.current, next, snapshot.events);
    chainRef.current = after;
    setChain(after);
    const chainTitle = parentCardTitle(next.catalog, after.parent);
    // Decoratively enrich with the engine's structured events for THIS batch —
    // tags discards with their reason and logs scheduled/delayed effects, value
    // changes, and gained actions. No events → same as diffViews. See enrichLines.
    const enriched =
      snapshot.events.length
        ? enrichLines(diff, snapshot.events, {
            label: (source) => resolveEventSource(next, source),
            you: next.you,
            seat: (player) => seatLabel(next, player),
            fighter: (id) => badgedFighterName(next.fighters, logBadges, id),
            heroOf: (player) => next.players.find((p) => p.id === player)?.heroId,
            combatCards: combatCardsOf(prevViewRef.current),
            chain: (ordinal) =>
              subAttackChainProgress(chainTitle, before.hits + ordinal + 1)?.text ?? null,
          })
        : diff;
    // A batch that spent an action but produced nothing visible (an empty-deck
    // draw that moves no one — issue #509) would otherwise drop out entirely,
    // leaving a spent action with zero trace in the feed. Fall back to a
    // minimal line so the action still renders as its own labeled group.
    const fallback =
      enriched.length === 0
        ? actionFallbackLine(snapshot.events, next.you, (player) => seatLabel(next, player))
        : undefined;
    const lines = fallback ? [fallback] : enriched;
    // Tag against the PRE-batch view, so a broadcast whose turn number went
    // BACKWARDS (undo rewind, resume/correction) files under the turn it
    // interrupted instead of minting an out-of-place TURN section (issue #522).
    const { turn, turnActor } = batchTurnTag(prevViewRef.current, next);
    prevViewRef.current = next;
    const phase = batchPhase(snapshot.events);
    // Slow mode (issue #703): the action spotlight is rendered from THESE lines —
    // the feed's own text for this batch — so the two can never diverge. Captured
    // only while the toggle is on, so an ordinary session does no extra render
    // work at all.
    //
    // ONLY for the batch the socket is actually holding. Every other applied
    // snapshot — a flush's trailing batches, and above all the cap overflow that
    // keeps the board moving behind the panel — must leave the description the
    // player is mid-read alone. Getting this wrong is what made the spotlight
    // appear to advance on its own after a busy bot turn.
    if (slowModeRef.current && slowModeHeldRef.current === snapshot) {
      const actor = batchActor(snapshot.events);
      setSpotlight({
        for: snapshot,
        batch: {
          lines,
          events: snapshot.events,
          phase,
          actor: actor ? seatLabel(next, actor) : null,
        },
      });
    }
    if (lines.length === 0) return;
    const ts = Date.now();
    const batchId = logBatchRef.current++;
    // Prepend the batch whole (newest group on top) but keep the batch's lines
    // in emission order so a single action reads chronologically top-down —
    // attack → reveal → outcome → damage → discards (issue #402). diffViews
    // emits the combat lifecycle before damage; enrichLines' additions trail
    // the batch, which is correct once the batch is no longer reversed.
    setLogEntries((cur) =>
      [
        ...lines.map((l) => ({ ...l, key: `log-${logSeqRef.current++}`, ts, turn, turnActor, batchId, phase })),
        ...cur,
      ].slice(0, 120)
    );
  }, [snapshot]);

  // Returning player: a saved reconnect token for this room means we skip the
  // hero picker entirely and RECONNECT straight into the same seat (joinRoom
  // replays the token when one exists). Runs once when a `?room=` has a token.
  const reconnectedRef = useRef(false);
  const tournament = useTournamentGame(tournamentRoom, { socket, room, joined, setJoined, reconnectedRef, setSelectedHeroId, setSelectedMapId, setSelectedFormat, setRolledHero });
  // "Next up" (p2p #1657): the same held data, for the strip under the earned
  // card. Memoised so the strip only re-ranks when one of its sources moves.
  const nextUpHeroId = endedView?.self.heroId ?? null;
  const inTournament = !!tournament.at;
  const nextUp = useMemo(
    () => ({
      heroId: nextUpHeroId,
      cosmeticHeroes,
      cosmeticConstants: cosmeticConstants ?? null,
      stats: accountStats,
      badges: badgeCase.badges,
      // What to play next (p2p #1659): the Rematch link's own setup for the
      // bot ladder, the roster for a hero never piloted. A tournament game
      // never rematches, so it gets no ladder either.
      setup: inTournament ? null : finishedSetup,
      roster: heroes,
      hiddenBotUnlocked: tierUnlock.unlocked,
    }),
    [nextUpHeroId, cosmeticHeroes, cosmeticConstants, accountStats, badgeCase.badges, inTournament, finishedSetup, heroes, tierUnlock.unlocked],
  );
  useEffect(() => {
    if (joined || !room || tournament.ownsSeat || reconnectedRef.current || typeof window === "undefined") return;
    // Only THIS TAB's own seat auto-reconnects (refresh). A fresh tab with a
    // ?room= link goes to the picker and JOINs — even if another tab of this
    // browser is the host — or resumes explicitly via the recent-rooms strip.
    // A tournament room is the exception: a JOIN_ROOM into it needs a ticket,
    // and both of its seats are never this browser's, so any token it holds for
    // the room is the player's own seat — resume it. A ticket launch decides for itself.
    if (getTabToken(room) || (tournament.resumesAnyToken && getToken(room))) {
      reconnectedRef.current = true;
      joinRoom(room, ""); // heroId ignored on the RECONNECT path
      setJoined(true);
    }
  }, [joined, room, joinRoom, tournament.ownsSeat, tournament.resumesAnyToken]);

  // Keep the room id in the URL: the joiner arrives with ?room= but the HOST's
  // URL never had it, so a refresh dumped them to the lobby with no way back
  // (playtest feedback). With the id in the URL + the localStorage token, a
  // refresh reconnects either seat.
  // A rematch link's own keys are dropped on the way (#876): left beside
  // `room=`, a refresh would read them as a fresh rematch and CREATE_ROOM again.
  const router = useRouter();
  useEffect(() => {
    if (!roomId || router.query.room === roomId) return;
    router.replace(
      { pathname: router.pathname, query: { ...withoutTicketQuery(withoutRematchQuery(router.query)), room: roomId } },
      undefined,
      { shallow: true }
    );
  }, [roomId, router]);

  // Recent matches this browser was seated in (client-only; loaded after mount
  // so the static export hydrates cleanly). Also offered when a ?room= link is
  // open — a returning host in a brand-new tab resumes from here instead of
  // hitting ROOM_FULL by re-joining.
  const [recentRooms, setRecentRooms] = useState<RecentRoom[]>([]);
  useEffect(() => {
    if (!joined) setRecentRooms(listRecentRooms());
  }, [joined, room]);

  // ---- Quick Play lobby (#1542) ---------------------------------------------
  // The presence socket (lib/pro/useLobbySocket.ts, engine #1034) is open only
  // while this player sits on the CREATE picker — `joined` flips the moment a
  // CREATE_ROOM / JOIN_ROOM / RECONNECT / RESUME_ROOM goes out, which closes it,
  // and a bounce back to the picker reopens it. A Quick Match search is the one
  // exception: it holds a seat while it walks the lobbies, but the dock still
  // shows who is here, so the socket stays up (as `searching`) until the game's
  // first STATE lands. It waits for the game socket so an engine that is down
  // costs one failed connect, not two.
  // #1556: our 👋s awaiting an answer. Each greys its chip ("waiting…") until the
  // target declines, the server refuses it, or the 60 s invitation runs out.
  const [waved, setWaved] = useState<ReadonlySet<string>>(() => new Set());
  const waveTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const unwave = useCallback((id: string) => {
    const timer = waveTimersRef.current.get(id);
    if (timer) clearTimeout(timer);
    waveTimersRef.current.delete(id);
    setWaved((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);
  useEffect(() => {
    const timers = waveTimersRef.current;
    return () => timers.forEach((t) => clearTimeout(t));
  }, []);
  // Matched mode (#1556): a 👋 was accepted and the two pickers are paired. The
  // transitions live in lib/pro/lobbyPair.ts; `stepPair` (below) runs them. The
  // ref is what the lobby callbacks read, so two frames in one tick see each other.
  const [pair, setPair] = useState<LobbyPair | null>(null);
  // "Show me in the lobby" (default on): off keeps the presence socket closed.
  const [lobbyVisible, setLobbyVisible] = useLobbyVisible();
  const pairRef = useRef<LobbyPair | null>(null);
  // The fighter our Go committed (the host's create / the guest's join fall back to it).
  const pairGoHeroRef = useRef<string | null>(null);
  // Who 👋'd us, by presence id — the NUDGE_REPLY_RESULT toast names them.
  const nudgerNamesRef = useRef(new Map<string, string>());
  // Not before the router is ready: the static export's first render has no
  // query yet, and a `?room=` link would open (and at once close) the socket.
  const routerReady = useRouter().isReady;
  const lobbySocket = useLobbySocket({
    wsUrl: WS_URL,
    // #1556: a pair keeps it up past the seat too, like a search — the host's
    // private room waits on it, and the first game STATE closes it.
    enabled:
      routerReady &&
      lobbyVisible === true &&
      status === "open" &&
      !tournamentRoom &&
      ((!joined && !room) || (quickSearch !== null && !snapshot) || (pair !== null && !snapshot)),
    // A pair's Go reads `searching` too: that is how the partner sees we're in.
    state: quickSearch !== null || pair?.ready ? "searching" : "picking",
    heroId: selectedHeroId && selectedHeroId !== RANDOM_HERO_ID ? selectedHeroId : null,
    onNudged: (from: PresenceEntry) => {
      // The server never nudges a paired watcher; if one slips through, ignore it.
      // A searcher is off the ribbon (no 👋 to aim at it), so the same goes there.
      if (pairRef.current || quickSearch !== null) return;
      const name = from.displayName?.trim() || "Someone";
      nudgerNamesRef.current.set(from.id, name);
      const btn = { marginLeft: 6, padding: "4px 10px", borderRadius: 5, fontWeight: 600, minHeight: 32 } as const;
      toast(
        (t) => (
          <span data-testid="lobby-nudged-toast">
            <b>{name}</b> wants to play{" "}
            <button
              type="button"
              data-testid="lobby-nudge-accept"
              style={{ ...btn, background: "#E0A82E", color: "#2C1831" }}
              onClick={() => {
                toast.dismiss(t.id);
                lobbySocket.reply(from.id, true);
              }}
            >
              Accept
            </button>
            <button
              type="button"
              data-testid="lobby-nudge-decline"
              style={{ ...btn, background: "transparent", color: "inherit", border: "1px solid rgba(255,255,255,0.3)" }}
              onClick={() => {
                toast.dismiss(t.id);
                lobbySocket.reply(from.id, false);
              }}
            >
              Decline
            </button>
          </span>
        ),
        { id: `lobby-nudged-${from.id}`, icon: "👋", duration: NUDGE_TOAST_MS },
      );
    },
    onNudgeResult: (result) => {
      if (result.ok) return;
      unwave(result.to);
      if (result.reason === "rate_limited") toast("Easy on the waves — try again in a moment.", { id: "lobby-nudge-limit", icon: "👋" });
      if (result.reason === "busy") toast(`${presenceNameOf(result.to)} is already matched`, { id: `lobby-nudge-busy-${result.to}`, icon: "👋" });
    },
    onNudgeReplyResult: (result) => {
      if (result.ok) return;
      const name = nudgerNamesRef.current.get(result.to) ?? presenceNameOf(result.to);
      toast(nudgeReplyFailMessage(result.reason, name), { id: `lobby-nudge-reply-${result.to}`, icon: "👋" });
    },
    onNudgeDeclined: (from) => {
      unwave(from.id);
      toast(`${pairPartnerName(from)} can't play right now`, { id: `lobby-nudge-declined-${from.id}`, icon: "👋" });
    },
    onPaired: ({ pairId, role, with: partner }) => {
      toast.dismiss(`lobby-nudged-${partner.id}`);
      toast.dismiss(`lobby-nudge-declined-${partner.id}`);
      unwave(partner.id);
      stepPair({ type: "paired", pairId, role, with: partner });
      // The pair room is a duel: the host's STAGE rail lists duel boards, and a
      // board that isn't one (or Custom…) goes back to Random.
      setSelectedFormat("duel");
      setSelectedMapId((prev) => {
        if (prev === RANDOM_MAP_ID) return prev;
        const entry = catalogEntry(prev);
        return entry && mapEligibleForFormat(entry.map, "duel") ? prev : RANDOM_MAP_ID;
      });
    },
    onPairRoom: ({ pairId, roomId: pairRoomId }) => {
      stepPair({ type: "room", pairId, roomId: pairRoomId, seated: joined });
    },
    onPairEnded: ({ pairId, reason }) => {
      const current = pairRef.current;
      if (!current || current.pairId !== pairId) return;
      stepPair({ type: "ended", pairId, seated: joined }, pairEndedMessage(reason, pairPartnerName(current.with)));
    },
  });
  const lobbySnapshot = lobbySocket.snapshot;
  // The bonus advert outlives the lobby socket: a search closes it (the player
  // took a seat), and the searching panel still says "2× XP".
  const [knownBonus, setKnownBonus] = useState<QuickPlayBonus | null>(null);
  useEffect(() => {
    if (lobbySnapshot) setKnownBonus(lobbySnapshot.bonus ?? null);
  }, [lobbySnapshot]);
  const bonus = activeBonus(knownBonus, Date.now());
  const bonusLabel = bonus ? multiplierLabel(bonus.multiplier) : null;
  // SNAPSHOT.lobbies replaces the LIST_LOBBIES poll while the lobby socket is up.
  const shownLobbies = effectiveLobbies(lobbySnapshot?.lobbies, lobbies);
  const lobbyLive = !!lobbySnapshot;

  // Public-lobby browser: poll while sitting in the pre-join picker (cheap —
  // one tiny message every 5s against the already-open socket). Quick Match
  // (#687) keeps the same poll running past the picker: the waiting screen shows
  // a live count of who else is searching, and it is the list a re-try would
  // walk. A boolean (not the search object) so an advance doesn't restart the
  // interval.
  const quickSearching = quickSearch !== null;
  // #1542: the lobby socket's pushed list stands in for the poll while it is up.
  useEffect(() => {
    if (status !== "open") return;
    if (!quickSearching && (joined || room)) return;
    if (!quickSearching && lobbyLive) return;
    requestLobbies();
    const timer = setInterval(requestLobbies, 5_000);
    return () => clearInterval(timer);
  }, [joined, room, status, requestLobbies, quickSearching, lobbyLive]);

  // Quick Match, step 1 of 2 — DRIVE the search. Each index either joins the
  // longest-waiting lobby we haven't tried yet or, once the list is spent, opens
  // our own room with `quickMatch: true`. The ref makes each index fire exactly
  // once (the effect also re-runs on unrelated re-renders).
  const quickStepRef = useRef(-1);
  // The room id we held when a Quick Match CREATE_ROOM went out — `undefined`
  // when nothing is armed. See the auto-publish effect below.
  const quickCreatedFromRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!quickSearch) {
      quickStepRef.current = -1;
      return;
    }
    if (quickStepRef.current === quickSearch.index) return;
    quickStepRef.current = quickSearch.index;
    const step = quickMatchStep(quickSearch);
    if (step.type === "join") {
      joinRoom(step.roomId, quickSearch.heroId, undefined, true);
    } else {
      // A matchmade room is a standard duel: it ignores the picker's format and
      // timer deliberately, so the room the next searcher joins is always the
      // same thing — a duel on the Quick Play timer (QUICK_PLAY_TIMER_SECONDS). The BOARD is rolled, not fixed — #685 made Random the
      // default precisely so every lobby stops opening on The Mended Drum, and a
      // Quick Match room is the one nobody hand-picks a board for. Same
      // `rollRandomMap` + `customMapForEntry` pair the Create path uses, so the
      // server-default board still sends no `customMap`.
      const rolledEntry = rollRandomMap("duel");
      setRolledMapId(rolledEntry.id); // …so the waiting screen names it (🎲)
      createRoom(
        quickSearch.heroId,
        undefined,
        customMapForEntry(rolledEntry),
        "duel",
        [],
        QUICK_PLAY_TIMER_SECONDS,
        mulligan,
        true,
      );
      // Arm the auto-publish below. We can't send SET_VISIBILITY yet: it needs
      // the room id, which only arrives with ROOM_CREATED — so we remember the
      // id we had (null, or the last lobby that raced away) and fire when it
      // changes to our own.
      quickCreatedFromRef.current = roomId;
    }
    setJoined(true);
  }, [quickSearch, joinRoom, createRoom, mulligan, roomId]);

  // A Quick Match room has to be findable by the NEXT searcher or matchmaking
  // only ever pairs the second player with the first. Public-by-default is the
  // engine ticket's half (#391); this is what makes the feature work against the
  // engine as deployed today, and it is a harmless no-op once that lands.
  useEffect(() => {
    const armedFrom = quickCreatedFromRef.current;
    if (armedFrom === undefined || !roomId || roomId === armedFrom) return;
    quickCreatedFromRef.current = undefined; // one-shot per created room
    setVisibility(true);
  }, [roomId, setVisibility]);

  // Quick Match, step 2 of 2 — ABSORB the race. A lobby that filled or vanished
  // between the poll and our join answers ROOM_FULL / ROOM_NOT_FOUND; that is an
  // ordinary matchmaking outcome, not something to show anyone, so we walk to the
  // next candidate (and eventually to create). The ref consumes each error object
  // exactly once — without it this effect would re-fire on the re-render its own
  // advance causes and skip a candidate.
  const quickErrorRef = useRef<typeof error>(null);
  useEffect(() => {
    if (!error) {
      quickErrorRef.current = null;
      return;
    }
    if (!quickSearch || quickErrorRef.current === error) return;
    if (!isQuickMatchRetryable(error.code)) return;
    quickErrorRef.current = error;
    setQuickSearch(advanceQuickMatch(quickSearch));
  }, [error, quickSearch]);

  // "Play a bot instead" (#687). DROP-AND-CREATE: there is no engine message for
  // adding a bot to a room that already exists, so we leave. A full navigation
  // (not a router push) closes the socket, which the server reads as the host
  // walking away, and the URL re-enters the ordinary `?vs=ai-*` create flow with
  // our fighter already picked. Medium unless the server doesn't serve it for
  // this hero — the tier list is server data, never a client constant (#458).
  const playBotInstead = () => {
    const heroId = selectedHeroId;
    if (!heroId || typeof window === "undefined") return;
    const tier = coerceBotTier("medium", availableBotTiers(heroes, [heroId]));
    window.location.href = botFallbackHref(heroId, tier, { debug });
  };

  // ---- Quick Match on the picker (#1542) -------------------------------------
  // A search no longer swaps the page for a waiting room: the picker stays up and
  // only the dock's two buttons turn into "Finding a match", then "Match found"
  // for QUICK_FOUND_MS, then the table. Roster and ribbon stay live throughout.
  const [quickStartedAt, setQuickStartedAt] = useState<number | null>(null);
  const [quickFoundAt, setQuickFoundAt] = useState<number | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const beginQuickMatch = (heroId: string) => {
    setSelectedHeroId(heroId);
    setRolledHero(heroId !== (selectedHeroId ?? (heroes === null ? heroParam : null)));
    setSelectedFormat("duel"); // v1 matches duels only
    tournament.seatedUntagged();
    rememberHero(heroId); // "Recently played" row (#768)
    setQuickSearch(startQuickMatch(heroId, shownLobbies));
    setQuickStartedAt(Date.now());
    setQuickFoundAt(null);
    setInviteCopied(false);
    // One `hero_picked` per search, however many lobbies it walks (#1512).
    trackHeroPicked(heroId, "quickmatch");
  };
  const quickOpponent = quickSearch ? foundOpponent(roomInfo?.roster, roomInfo?.you) : null;
  const quickLanded = !!quickSearch && (!!snapshot || !!quickOpponent);
  useEffect(() => {
    if (quickLanded && quickFoundAt === null) setQuickFoundAt(Date.now());
  }, [quickLanded, quickFoundAt]);
  const [quickNow, setQuickNow] = useState(() => Date.now());
  // The table opens once the countdown is spent AND the first STATE is in.
  const quickFoundDone = quickFoundAt !== null && quickNow - quickFoundAt >= QUICK_FOUND_MS && !!snapshot;
  const quickTicking = !!quickSearch && !quickFoundDone;
  useEffect(() => {
    if (!quickTicking) return;
    setQuickNow(Date.now());
    const timer = setInterval(() => setQuickNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [quickTicking]);
  // A real (non-race) error, or a lost game, takes the screen as it always has.
  const showQuickDock =
    !!quickSearch && !quickFoundDone && !gameLost && !(error && !isQuickMatchRetryable(error.code));
  // Cancel and Join-while-searching LEAVE the room the search may already hold.
  // There is no leave message (see playBotInstead), so both are a full navigation:
  // the socket closes, the server drops the seat, and the URL lands back on the
  // picker with the fighter still locked (`?hero=`), or in the chosen room.
  const pickedHero = selectedHeroId && selectedHeroId !== RANDOM_HERO_ID ? selectedHeroId : null;
  // `flash` (#1556) is a toast for the page we land on: the navigation would
  // otherwise swallow "Sam cancelled" before anyone could read it.
  const leaveToPicker = (heroId: string | null, flash?: string) => {
    // Leaving a waiting room we listed (a cancelled Quick Match): unlist it first,
    // so nobody joins an empty table while the page reloads. The engine also hides
    // a host whose socket dropped; this makes the leave explicit, not inferred.
    if (roomId && roomPublic && !snapshot) setVisibility(false);
    if (flash) {
      try {
        window.sessionStorage.setItem(PRO_FLASH_KEY, flash);
      } catch {
        /* private mode: the toast is lost, the navigation is not */
      }
    }
    const params = new URLSearchParams();
    if (heroId) params.set("hero", heroId);
    if (debug) params.set("debug", "1");
    const qs = params.toString();
    window.location.href = `/pro/game${qs ? `?${qs}` : ""}`;
  };
  const cancelQuickMatch = () => leaveToPicker(pickedHero ?? quickSearch?.heroId ?? null);
  const joinFromRibbon = (lobbyRoomId: string) => {
    if (quickSearch) {
      const params = new URLSearchParams({ room: lobbyRoomId });
      if (pickedHero) params.set("hero", pickedHero);
      if (debug) params.set("debug", "1");
      window.location.href = `/pro/game?${params.toString()}`;
      return;
    }
    // Today's lobby-row click: through `?room=` and the hero picker, with the
    // current pick carried so it stays selected (and survives a refresh).
    router.replace(
      { pathname: router.pathname, query: { ...router.query, room: lobbyRoomId, ...(pickedHero ? { hero: pickedHero } : {}) } },
      undefined,
      { shallow: true }
    );
  };
  const onNudge = (presenceId: string) => {
    if (pairRef.current) return;
    setWaved((prev) => new Set(prev).add(presenceId));
    const timers = waveTimersRef.current;
    const prior = timers.get(presenceId);
    if (prior) clearTimeout(prior);
    // No answer inside the server's invitation window: the chip re-enables.
    timers.set(presenceId, setTimeout(() => unwave(presenceId), NUDGE_REPLY_WINDOW_MS));
    lobbySocket.nudge(presenceId);
  };

  // ---- Matched mode (#1556) --------------------------------------------------
  // The name a presence id goes by in the latest SNAPSHOT, for toasts.
  function presenceNameOf(id: string): string {
    const entry = lobbySocket.snapshot?.players.find((p) => p.id === id);
    return (entry && presenceName(entry)) ?? "That player";
  }
  // Host: the room id we held when the pair's CREATE_ROOM went out (`undefined`
  // = nothing armed), so ROOM_CREATED for OUR room is what triggers PAIR_ROOM.
  const pairCreatedFromRef = useRef<string | null | undefined>(undefined);
  // Guest: the pair room we sent JOIN_ROOM for, so its ROOM_NOT_FOUND/ROOM_FULL
  // reads as "their table closed" rather than a bad link.
  const pairJoinRef = useRef<string | null>(null);
  const runPairEffect = (effect: PairEffect, flash?: string) => {
    switch (effect.type) {
      case "create": {
        // The Quick Match create step's call shape: a standard duel on a rolled
        // board, `quickMatch: true` so it pays the bonus. Deliberately NOT armed
        // for the auto-publish (`quickCreatedFromRef`): a pair room stays private.
        const heroId = pairGoHeroRef.current;
        if (!heroId) return;
        // The host's STAGE pick (catalog boards only, duel-eligible); Random — the
        // default — or anything else rolls from the duel pool like Quick Match.
        const picked = catalogEntry(selectedMapId);
        const chosen = picked && mapEligibleForFormat(picked.map, "duel") ? picked : null;
        const boardEntry = chosen ?? rollRandomMap("duel");
        setRolledMapId(chosen ? null : boardEntry.id);
        setSelectedFormat("duel");
        tournament.seatedUntagged();
        pairCreatedFromRef.current = roomId;
        createRoom(heroId, undefined, customMapForEntry(boardEntry), "duel", [], QUICK_PLAY_TIMER_SECONDS, mulligan, true);
        trackHeroPicked(heroId, "quickmatch");
        setJoined(true);
        return;
      }
      case "join": {
        // The latest pick wins: a guest may change fighter while it waits.
        const heroId = pickedHero ?? pairGoHeroRef.current;
        if (!heroId) return;
        pairJoinRef.current = effect.roomId;
        setSelectedHeroId(heroId);
        setSelectedFormat("duel");
        tournament.seatedUntagged();
        joinRoom(effect.roomId, heroId, undefined, true);
        trackHeroPicked(heroId, "quickmatch");
        setJoined(true);
        return;
      }
      case "pairRoom":
        lobbySocket.pairRoom(effect.pairId, effect.roomId);
        return;
      case "cancelPair":
        lobbySocket.cancelPair(effect.pairId);
        return;
      case "leave":
        leaveToPicker(pickedHero ?? pairGoHeroRef.current, flash);
        return;
    }
  };
  /** Advance the pair; `flash` is the toast to show (carried across a "leave"). */
  function stepPair(event: PairEvent, flash?: string) {
    const { pair: next, effects } = reducePair(pairRef.current, event);
    pairRef.current = next;
    setPair(next);
    for (const effect of effects) runPairEffect(effect, flash);
    if (flash && !effects.some((e) => e.type === "leave")) toast(flash, { id: "lobby-pair-notice", icon: "👋" });
  }
  const pairGo = (heroId: string) => {
    pairGoHeroRef.current = heroId;
    setSelectedHeroId(heroId);
    setRolledHero(false);
    rememberHero(heroId); // "Recently played" row (#768)
    stepPair({ type: "go" });
  };
  const cancelPair = () => stepPair({ type: "cancel", seated: joined });
  // The partner pressed Go and we haven't: say so once per pair (toast), and in the
  // tab title while the tab is hidden, so the nudge to confirm is hard to miss.
  const partnerIsReady = pair ? partnerReady(pair, livePartner(pair, lobbySnapshot?.players)) : false;
  const weAreReady = !!pair?.ready;
  const readyToastedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pair || !partnerIsReady || weAreReady) return;
    if (readyToastedRef.current !== pair.pairId) {
      readyToastedRef.current = pair.pairId;
      toast(`${pairPartnerName(pair.with)} is ready — pick your fighter and Go!`, { id: `pair-ready-${pair.pairId}`, icon: "⚔️", duration: 6_000 });
    }
    if (typeof document === "undefined") return;
    const prev = document.title;
    const flash = () => {
      document.title = document.visibilityState === "hidden" ? `⚔️ ${pairPartnerName(pair.with)} is ready!` : prev;
    };
    flash();
    document.addEventListener("visibilitychange", flash);
    return () => {
      document.removeEventListener("visibilitychange", flash);
      document.title = prev;
    };
  }, [pair, partnerIsReady, weAreReady]);
  // Host: ROOM_CREATED for the pair's room ⇒ relay it to the guest.
  useEffect(() => {
    const armedFrom = pairCreatedFromRef.current;
    if (armedFrom === undefined || !roomId || roomId === armedFrom) return;
    pairCreatedFromRef.current = undefined;
    stepPair({ type: "created", roomId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);
  // The game's first STATE: the pair is handed off (both seats taken). Forget it.
  useEffect(() => {
    if (!snapshot || !pairRef.current) return;
    pairRef.current = null;
    setPair(null);
  }, [snapshot]);
  // The lobby socket dropped while paired: a reconnect is a new socket id, so the
  // server has already ended the pair. Once the room has been relayed the pair is
  // handed off and survives a drop (the server forgets it silently too).
  const lobbyWasLiveRef = useRef(false);
  useEffect(() => {
    const was = lobbyWasLiveRef.current;
    lobbyWasLiveRef.current = lobbyLive;
    const current = pairRef.current;
    if (!was || lobbyLive || !current || current.roomId !== null || snapshot) return;
    stepPair({ type: "clear", seated: joined }, "Lost the lobby connection — wave again");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lobbyLive]);
  // Game-side answers to the pair's own frames.
  useEffect(() => {
    const current = pairRef.current;
    if (!current || !error) return;
    // Guest: the host's table is gone (or already full) — back to the picker.
    if (pairJoinRef.current && (error.code === "ROOM_NOT_FOUND" || error.code === "ROOM_FULL")) {
      pairJoinRef.current = null;
      stepPair({ type: "cancel", seated: true }, `${pairPartnerName(current.with)}'s table closed`);
      return;
    }
    // Host: the create bounced back to the picker (ROOM_LIMIT and friends; see the
    // error effect below) — let Go try again.
    if (current.role === "host" && current.ready && current.roomId === null) {
      pairCreatedFromRef.current = undefined;
      stepPair({ type: "unready" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);
  // A toast a full navigation carried over (see leaveToPicker).
  useEffect(() => {
    try {
      const flash = window.sessionStorage.getItem(PRO_FLASH_KEY);
      if (!flash) return;
      window.sessionStorage.removeItem(PRO_FLASH_KEY);
      toast(flash, { id: "pro-flash", icon: "👋" });
    } catch {
      /* no storage */
    }
  }, []);

  // Preselect a hero once the server roster arrives: honor a valid `?hero=`
  // (invalid ids are ignored → manual pick), and auto-select when only one
  // hero ships so the picker reads as a confirmation.
  useEffect(() => {
    if (selectedHeroId || !heroes) return;
    if (heroParam && heroes.some((h) => h.heroId === heroParam)) {
      setSelectedHeroId(heroParam);
    } else if (heroes.length === 1) {
      setSelectedHeroId(heroes[0].heroId);
    }
  }, [heroes, heroParam, selectedHeroId]);

  // One-tap rematch (issue #TBD): fire the CREATE_ROOM a rematch link encoded,
  // exactly once, the moment this page mounts with one. Mirrors what the
  // create-lobby's own submit does alongside `createRoom` — `setSelectedHeroId`
  // + `setJoined(true)` — so every `joined`-gated effect below (and the
  // waiting room's own "playing on <board>" line) behaves as if the player
  // had picked all of this by hand, and the picker never flashes on screen.
  // `customMap` is resolved from `rematch.mapId` here (not in lib/pro/rematch,
  // which stays protocol-only) via the same catalog helpers onConfirm uses; a
  // pasted-custom board has no mapId and rematches onto the format's default.
  // The link's params come straight off the URL the moment it fires (#876):
  // the page's own `room=` takes over from there, so a refresh or a copied URL
  // RECONNECTs to this room instead of minting another empty one. What the
  // waiting room still needs from the link (`joinHero`) is kept in state.
  const rematchFiredRef = useRef(false);
  const [firedRematch, setFiredRematch] = useState<ParsedRematch | null>(null);
  useEffect(() => {
    if (!rematch || rematchFiredRef.current) return;
    rematchFiredRef.current = true;
    tournament.seatedUntagged();
    setFiredRematch(rematch);
    router.replace(
      { pathname: router.pathname, query: withoutRematchQuery(router.query) },
      undefined,
      { shallow: true }
    );
    const args = rematchCreateRoomArgs(rematch);
    const mapEntry = rematch.mapId ? catalogEntry(rematch.mapId) : undefined;
    createRoom(
      args.heroId,
      args.bot,
      mapEntry ? customMapForEntry(mapEntry) : undefined,
      args.formatId,
      args.botSeats,
      args.turnTimerSeconds,
      args.mulligan,
      undefined,
      args.itemsEnabled,
    );
    setSelectedHeroId(args.heroId);
    setSelectedFormat(rematch.formatId as ProFormatId);
    if (rematch.mapId) setSelectedMapId(rematch.mapId);
    if (args.itemsEnabled === false) setItemsEnabled(false);
    setJoined(true);
    // `tournament` is a fresh object every render; this fires once per rematch link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rematch, createRoom, router]);

  // UNKNOWN_HERO shouldn't happen when picking from the server list, but if the
  // server rejects the hero, drop back to the picker instead of a dead end.
  // BAD_MAP similarly bounces back to the lobby (hero kept) with the server's
  // validation message shown against the still-populated map box.
  useEffect(() => {
    // A bounce back to the picker also ends a Quick Match (#1542): the dock would
    // otherwise keep "Finding a match" up for a search that has stopped.
    if (error?.code === "UNKNOWN_HERO" || error?.code === "BAD_MAP" || error?.code === "ROOM_LIMIT") setQuickSearch(null);
    if (error?.code === "UNKNOWN_HERO") {
      setJoined(false);
      setSelectedHeroId(null);
      setRolledHero(false);
    }
    if (error?.code === "BAD_MAP") {
      setJoined(false);
      // Only a pasted custom board realistically fails validation; select the
      // Custom… option so its textarea (where the error renders) is visible.
      setSelectedMapId(CUSTOM_MAP_ID);
      setRolledMapId(null);
      setMapError(error.message);
    }
    // ROOM_LIMIT (PR #103): the server is at its global room cap on create/join.
    // Non-fatal — bounce back to the landing picker (keep the hero/format/board
    // selections intact) and toast the friendly retry copy; the player just tries
    // again in a minute. Never the raw error screen or loss path.
    if (error?.code === "ROOM_LIMIT") {
      setJoined(false);
      toast(proErrorMessage("ROOM_LIMIT"), { id: "pro-room-limit", icon: "⏳" });
    }
  }, [error]);

  // Deploy-safe games (protocol v7): while the server is redeploying it sends
  // SERVER_RESTARTING; show a persistent "reconnecting" toast until the next
  // STATE clears `serverRestarting` (the game resumed on the new instance via
  // the RESUME_ROOM path in useProSocket). If there's no valid resume token the
  // reconnect just lands on the normal error screen instead — graceful either way.
  useEffect(() => {
    const id = "pro-server-restarting";
    if (serverRestarting) {
      toast.loading("Server updating — reconnecting…", { id });
    } else {
      toast.dismiss(id);
    }
    return () => toast.dismiss(id);
  }, [serverRestarting]);

  // Undo (issue #154). While our own request awaits the opponent's verdict, hold
  // a persistent "waiting" toast; it clears when the request resolves (accept
  // rewinds the board — undoPending flips false on the next STATE; reject latches
  // undoRejected below). Mirrors the reconnecting-toast pattern above.
  useEffect(() => {
    const id = "pro-undo-pending";
    if (undoPending) toast.loading("Undo requested — waiting for opponent…", { id });
    else toast.dismiss(id);
    return () => toast.dismiss(id);
  }, [undoPending]);

  // A declined undo is a one-shot notice: show it, then acknowledge so it can't
  // re-fire on the next render.
  useEffect(() => {
    if (!undoRejected) return;
    toast.error("Your opponent declined the undo.");
    acknowledgeUndoRejected();
  }, [undoRejected, acknowledgeUndoRejected]);

  // The server couldn't honor the undo (nothing to undo, or one already pending)
  // — a benign race despite canUndo-gating. Light one-shot notice, not an error.
  useEffect(() => {
    if (!undoUnavailable) return;
    toast("Nothing to undo.", { icon: "↩️" });
    acknowledgeUndoUnavailable();
  }, [undoUnavailable, acknowledgeUndoUnavailable]);

  // Non-fatal engine error (issue #178): the server couldn't process our action
  // but the game is intact and the socket is still open. One-shot notice, then
  // acknowledge — the board stays live and the player can try something else.
  // Deliberately NOT the "We lost your game" screen (that's socket-close only).
  useEffect(() => {
    if (!serverError) return;
    // Stable id so retrying a broken action coalesces instead of stacking toasts.
    toast.error("The server couldn't process that action — try again or take a different action.", {
      id: "pro-server-error",
    });
    acknowledgeServerError();
  }, [serverError, acknowledgeServerError]);

  // Rate limited (issue #209 / engine PR #103): we're sending too fast. Gentle
  // one-shot toast, then acknowledge — the socket stays open and the board stays
  // live. A stable id coalesces a burst of breaches into a single toast. If the
  // server ultimately closes the socket for a repeated breach, the jittered
  // reconnect/backoff in useProSocket handles resumption; this is NOT a loss.
  useEffect(() => {
    if (!rateLimited) return;
    toast(proErrorMessage("RATE_LIMITED"), { id: "pro-rate-limited", icon: "🐢" });
    acknowledgeRateLimited();
  }, [rateLimited, acknowledgeRateLimited]);

  // Illegal action (p2p #840): the reducer rejected our last action — a stale
  // view, or a double-tap's second send. The socket is open and the board is
  // exactly as it was, so this is a one-shot notice like SERVER_ERROR, never
  // the "We lost your game" screen. Stable id: a tap burst makes one toast.
  useEffect(() => {
    if (!illegalAction) return;
    toast.error(proErrorMessage("ILLEGAL_ACTION"), { id: "pro-illegal-action" });
    acknowledgeIllegalAction();
  }, [illegalAction, acknowledgeIllegalAction]);

  // Stale-view resync (p2p #848): repeated rejections with no STATE in between
  // made useProSocket ask the server for a fresh view (a RECONNECT on the live
  // socket). Hold a "refreshing" toast until that STATE lands, then flip the
  // same toast to a one-line all-clear so the player knows why the board moved.
  // Mirrors the reconnecting-toast pattern above; never the loss screen.
  const wasResyncingRef = useRef(false);
  useEffect(() => {
    const id = "pro-resync";
    if (resyncing) {
      toast.dismiss("pro-illegal-action"); // superseded — the resync IS the answer
      toast.loading("Board out of date — refreshing from the server…", { id });
      wasResyncingRef.current = true;
    } else if (wasResyncingRef.current) {
      wasResyncingRef.current = false;
      toast.success("Board refreshed.", { id });
    }
    return () => toast.dismiss(id);
  }, [resyncing]);

  // Move timer (issue #223): the viewer's OWN clock ran out and the server played
  // a move for them. The move itself renders through the ordinary STATE flow (the
  // draining bar just advances to the next actor) — this one-shot toast keeps the
  // "a move was made for you" legible. An opponent's expiry needs no toast: their
  // move just advances the board like any other.
  useEffect(() => {
    if (!ownTimerExpired) return;
    toast("Time's up — a move was made for you.", { id: "pro-own-timer", icon: "⏱️" });
    acknowledgeOwnTimerExpired();
  }, [ownTimerExpired, acknowledgeOwnTimerExpired]);

  if (tournament.preJoinScreen) return tournament.preJoinScreen;

  // #1542: a Quick Match search keeps the picker up (the dock shows its state).
  if (!joined || showQuickDock) {
    const effectiveHeroId = selectedHeroId ?? (heroes === null ? heroParam : null);
    // ---- Quick Play lobby surface (#1542) ----
    const hereCount = lobbySnapshot ? presentCount(lobbySnapshot) : null;
    const presenceModel = presencePillModel({
      connected: status === "open" || lobbyLive,
      here: hereCount,
      lobbies: shownLobbies,
      players: lobbySnapshot?.players,
      you: lobbySnapshot?.you,
      ownRoomId: roomId,
      youLooking: quickSearch !== null,
    });
    const ribbonChips = ribbonItems({
      lobbies: shownLobbies,
      players: lobbySnapshot?.players,
      you: lobbySnapshot?.you,
      ownRoomId: roomId,
      tablesInPlay: lobbySnapshot?.tablesInPlay,
    });
    const ribbonShown = (status === "open" || lobbyLive) && (ribbonChips.length > 0 || !!bonus);
    const ribbon = ribbonShown ? (
      <LobbyRibbon
        items={ribbonChips}
        here={hereCount}
        bonus={bonus && bonusLabel ? { label: bonusLabel } : null}
        onJoin={joinFromRibbon}
        onNudge={lobbyLive ? onNudge : undefined}
        waved={waved}
        disabled={pair !== null}
      />
    ) : null;
    // Matched mode (#1556): the partner as the latest SNAPSHOT shows them.
    let pairMode: ComponentProps<typeof HeroSelectLobby>["pairMode"] = null;
    if (pair) {
      const partner = livePartner(pair, lobbySnapshot?.players);
      pairMode = {
        partner: {
          avatar: presenceAvatar(partner),
          name: pairPartnerName(partner),
          badge: partner.badges?.[0] ?? partner.badge ?? null,
          heroId: partner.heroId ?? null,
          heroName: partner.heroName ?? (partner.heroId ? heroNameOf(heroes, partner.heroId) : null),
          ready: partnerReady(pair, partner),
        },
        role: pair.role,
        waiting: pair.role === "guest" && pair.ready,
        bonusLabel,
        onGo: pairGo,
        onCancel: cancelPair,
      };
    }
    const quickHeroName = quickSearch ? heroNameOf(heroes, quickSearch.heroId) : null;
    const opponentName = quickOpponent?.displayName?.trim() || "Anonymous";
    const opponentHero = quickOpponent ? heroNameOf(heroes, quickOpponent.heroId) : null;
    let dockPanel: ReactNode = null;
    if (showQuickDock && quickSearch && quickFoundAt !== null) {
      const timerRule = roomInfo?.turnTimerSeconds ? `${roomInfo.turnTimerSeconds}s timer` : "untimed";
      dockPanel = (
        <FoundPanel
          name={opponentName}
          badge={quickOpponent?.badges?.[0] ?? quickOpponent?.badge ?? null}
          heroName={opponentHero}
          board={(rolledMapId ? catalogEntry(rolledMapId)?.title : snapshot?.view.map?.meta?.title) ?? null}
          rules={rolledMapId ? `${timerRule}, ${mulligan ? "mulligan on" : "no mulligan"}` : timerRule}
          multiplierLabel={roomInfo?.xpMultiplier && roomInfo.xpMultiplier > 1 ? multiplierLabel(roomInfo.xpMultiplier) : null}
          secondsLeft={Math.ceil((QUICK_FOUND_MS - Math.max(0, quickNow - quickFoundAt)) / 1000)}
        />
      );
    } else if (showQuickDock && quickSearch) {
      const inviteUrl = roomId && typeof window !== "undefined" ? `${window.location.origin}/pro/game?room=${roomId}` : null;
      dockPanel = (
        <SearchingPanel
          bonusLabel={bonusLabel}
          progress={searchProgressLine({
            candidates: quickSearch.candidates,
            index: quickSearch.index,
            waiting: isQuickMatchWaiting(quickSearch),
            seated: !!roomInfo,
            lobbies: shownLobbies,
            ownRoomId: roomInfo ? roomId : null,
          })}
          elapsed={elapsedLabel(quickStartedAt === null ? 0 : quickNow - quickStartedAt)}
          onInvite={
            inviteUrl && roomInfo
              ? () =>
                  void navigator.clipboard
                    ?.writeText(inviteUrl)
                    .then(() => {
                      setInviteCopied(true);
                      trackInviteCopied("pro");
                    })
                    .catch(() => {})
              : undefined
          }
          inviteCopied={inviteCopied}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onBot={selectedHeroId ? playBotInstead : undefined}
          onCancel={cancelQuickMatch}
        />
      );
    }
    // Recent rooms now surface as "rejoin" chips inside the lobby's rules strip.
    const resumeRoom = (roomId: string) => {
      joinRoom(roomId, ""); // token path — heroId ignored
      setJoined(true);
    };
    return (
      <>
        {/* The lobby has no ProHud, so without this the account chip is
            invisible until you're actually in a game. InGameAccountChip, not
            the page AccountChip: the socket is already live here and its
            same-tab OAuth hop would tear it down. */}
        <ChipCluster>
          <InGameAccountChip />
        </ChipCluster>
        <HeroSelectLobby
          // Once the search holds a seat the URL carries `?room=` (for refresh);
          // that is still the Quick Match picker, not a join-this-room one.
          room={showQuickDock ? null : room}
          tournament={tournament.lobby}
          status={status}
          heroes={heroes}
          heroParam={heroParam}
          recentRooms={recentRooms}
          tierUnlock={tierUnlock}
          onResumeRoom={resumeRoom}
          selectedHeroId={selectedHeroId}
          opponent={opponent}
          selectedFormat={selectedFormat}
          onSelectFormat={(format) => {
            setSelectedFormat(format);
            if (format !== "duel") reviseOpponent("human");
            setBotSlotPlan((prev) => {
              const allowed = new Set(assignableSeats(format));
              return Object.fromEntries(Object.entries(prev).filter(([player]) => allowed.has(player as PlayerId))) as BotSlotPlan;
            });
            // Keep a still-eligible board (and a "Custom…" choice) selected;
            // otherwise fall back to the new format's default board.
            setSelectedMapId((prev) => {
              if (prev === CUSTOM_MAP_ID || prev === RANDOM_MAP_ID) return prev;
              const entry = catalogEntry(prev);
              if (entry && mapEligibleForFormat(entry.map, format)) return prev;
              return defaultMapIdForFormat(format);
            });
          }}
          onSelectOpponent={chooseOpponent}
          onSelectHero={(id) => {
            setSelectedHeroId(id);
            setRolledHero(false); // a fresh pick isn't a roll until one happens
          }}
          aiHeroId={aiHeroId}
          onSelectAiHero={setAiHeroId}
          botSlotPlan={botSlotPlan}
          onChangeBotSlot={(player, occupant) =>
            setBotSlotPlan((prev) => ({ ...prev, [player]: occupant }))
          }
          turnTimerSeconds={turnTimerSeconds}
          onSelectTurnTimer={setTurnTimerSeconds}
          mulligan={mulligan}
          onSelectMulligan={setMulligan}
          itemsEnabled={itemsEnabled}
          onSelectItemsEnabled={setItemsEnabled}
          customMapJson={customMapJson}
          onCustomMapJsonChange={(json) => {
            setCustomMapJson(json);
            if (mapError) setMapError(null); // clear stale error as they edit
          }}
          selectedMapId={selectedMapId}
          onSelectMap={(id) => {
            setSelectedMapId(id);
            setRolledMapId(null);
            if (mapError) setMapError(null);
          }}
          mapError={mapError}
          quickMatchArmed={quickParam}
          presencePill={
            presenceModel ? (
              <Flex align="center" gap="0.4rem">
                <PresencePill model={presenceModel} />
                {lobbyVisible !== null && <LobbyVisibilityToggle visible={lobbyVisible} onChange={setLobbyVisible} />}
              </Flex>
            ) : null
          }
          ribbon={ribbon}
          quickMatchSubline={quickMatchSublineFor(lookingCount(shownLobbies, roomId))}
          quickMatchBonusLabel={bonusLabel}
          bonusSummary={bonusLabel}
          heroPips={lobbyHeroPips(shownLobbies, roomId)}
          dockPanel={dockPanel}
          pairMode={pairMode}
          p1HeroName={showQuickDock ? quickHeroName : undefined}
          p2Status={
            !showQuickDock
              ? null
              : quickFoundAt !== null
                ? { role: opponentName, title: opponentHero ?? "Opponent", found: true }
                : { role: "Opponent", title: "Searching…", found: false }
          }
          // Quick Match (#687): one button that finds you a game — join whoever
          // has waited longest, else open a public room and wait. It is not a
          // queue: every frame it sends is a JOIN_ROOM or a CREATE_ROOM this
          // picker could also make by hand. `?quick=1` (the landing CTA) only
          // highlights it — we never auto-fire, because the fighter pick is the
          // one choice nobody can make for the player.
          onQuickMatch={
            room && !showQuickDock ? undefined : beginQuickMatch
          }
          onConfirm={(heroId) => {
            // `heroId` is always CONCRETE: the lobby has already resolved a
            // Random pick (#697) against its filtered roster, so the sentinel
            // never reaches CREATE_ROOM/JOIN_ROOM. It differing from what was
            // selected is exactly the signal that a roll happened, which the
            // waiting screen uses to mark the fighter with a 🎲.
            const wasRolled = heroId !== effectiveHeroId;
            // Feed the lobby's "Recently played" row (#768). Browser-local and
            // purely cosmetic — nothing here touches the frame we're about to
            // send, and the id is already concrete (a Random pick is resolved).
            rememberHero(heroId);
            // A tournament game: the ticket decides room, board, format.
            if (tournament.pick(heroId, wasRolled)) return;
            if (room) {
              joinRoom(room, heroId);
              setSelectedHeroId(heroId);
              setRolledHero(wasRolled);
              setJoined(true);
              return;
            }
            // Create flow: resolve the chosen board. A catalog board sends its
            // ProMapDef (or nothing, for the server-default duel board); the
            // Custom… option parses the pasted JSON just-in-time. Local errors
            // stay in the lobby; the server re-validates and answers BAD_MAP.
            let customMap: ProMapDef | undefined;
            let rolled: string | null = null;
            if (selectedMapId === RANDOM_MAP_ID) {
              // Deferred resolution (#685): roll now, then behave exactly as if
              // that board's tile had been clicked — Mended Drum still sends no
              // customMap, every other board sends its full ProMapDef. The pool
              // is the format's (`randomMapPool`), not the whole catalog.
              const entry = rollRandomMap(selectedFormat);
              rolled = entry.id;
              customMap = customMapForEntry(entry);
            } else if (selectedMapId === CUSTOM_MAP_ID) {
              const trimmed = customMapJson.trim();
              if (trimmed) {
                try {
                  customMap = normalizeMap(JSON.parse(trimmed));
                } catch (e) {
                  setMapError(e instanceof Error ? e.message : "invalid JSON");
                  return;
                }
              } else {
                // blank Custom… → fall back to the format's default board
                const def = catalogEntry(defaultMapIdForFormat(selectedFormat));
                customMap = def ? customMapForEntry(def) : undefined;
              }
            } else {
              const entry =
                catalogEntry(selectedMapId) ??
                catalogEntry(defaultMapIdForFormat(selectedFormat))!;
              customMap = customMapForEntry(entry);
            }
            setMapError(null);
            setRolledMapId(rolled);
            const bot =
              selectedFormat !== "duel" || opponent === "human"
                ? undefined
                : { difficulty: opponent, ...(aiHeroId ? { heroId: aiHeroId } : {}) };
            const botSeats: BotSeatFill[] =
              selectedFormat === "duel"
                ? []
                : Object.entries(botSlotPlan)
                    .filter((entry): entry is [string, Exclude<SlotOccupant, "human">] => entry[1] !== "human")
                    .map(([player, difficulty]) => ({ player: player as PlayerId, difficulty }));
            // Clamp to the engine's 10–300 bound at the wire (a mid-edit custom
            // value could sit outside it); 0 = off stays off.
            const timerSeconds = turnTimerSeconds > 0 ? clampTurnTimer(turnTimerSeconds) : 0;
            // 🎁 items (#725): the opt-out rides only when the chosen board
            // actually carries items (same predicate as the chip) — a hidden
            // chip must never put the field on the wire, so item-less creates,
            // the Random roll, and a blank Custom paste all stay byte-identical.
            const itemsOptOut = mapHasItems(selectedMapId, customMapJson) && itemsEnabled === false;
            createRoom(
              heroId,
              bot,
              customMap,
              selectedFormat,
              botSeats,
              timerSeconds,
              mulligan,
              undefined,
              itemsOptOut ? false : undefined,
            );
            setSelectedHeroId(heroId); // lock it for the lobby label
            setRolledHero(wasRolled);
            setJoined(true);
          }}
        />
        {/* The old "Open lobbies" strip under the picker is the ribbon now (#1542). */}
      </>
    );
  }

  if (tournament.seatScreen) return tournament.seatScreen;
  if (tournament.closedScreen) return tournament.closedScreen;

  // Terminal resume failure (issue #133): a live game we couldn't restore after
  // a server update. Takes priority over the raw error/waiting screens — those
  // dead-ended on a freeze; this apologizes, shows the activity log, and offers a
  // way to complain. `gameLost` is set ONLY on genuine loss (never a slow-but-ok
  // resume), so the happy path never reaches here (useProSocket).
  if (gameLost) {
    return (
      <GameLostScreen
        entries={logEntries}
        view={snapshot?.view ?? null}
        roomId={roomId}
        resolveCard={resolveCard}
        labelFor={snapshot ? (c) => cardLabel(snapshot.view.catalog, c) : undefined}
        aside={tournament.lostGameAside}
      />
    );
  }

  // A tournament game refused: the ticket card, never "create a new room".
  if (tournament.errorScreen) return tournament.errorScreen;

  // Room-level errors surface on a friendly screen with a create-new fallback.
  // (ROOM_LIMIT is handled earlier as a non-fatal bounce back to the landing
  // picker, so it never reaches this terminal screen.)
  // (…unless Quick Match is mid-search: a full/vanished lobby is its normal
  // fodder and the effect above is already walking to the next candidate.)
  if (!quickSearch && error && (error.code === "ROOM_NOT_FOUND" || error.code === "ROOM_FULL")) {
    const msg = proErrorMessage(error.code);
    return (
      <Flex direction="column" alignItems="center" gap="1rem" pt="4rem" px="1rem" textAlign="center">
        <Text fontFamily="LeagueGothic" fontSize="2rem" letterSpacing="0.05em" color="red.300">
          {msg}
        </Text>
        <Button {...BTN_GOLD} onClick={() => (window.location.href = "/pro/game")}>
          Create a new room instead
        </Button>
      </Flex>
    );
  }

  if (error)
    return (
      <Text color="red.300" pt="4rem" textAlign="center">
        {error.code}: {error.message}
      </Text>
    );
  // The server sends the first STATE only once BOTH seats are filled — a
  // created room sits here (correctly) until the opponent joins. (Any room
  // with no state yet shows this; the room id is also in the URL now, so
  // don't gate on its absence.)
  if (!snapshot) {
    // Quick Match (#687) never reaches this screen since #1542: its search and
    // its own open table both live in the picker's dock (see showQuickDock).
    if (roomId) {
      // A rematch link's `joinHero` (lib/pro/rematch.ts) pre-fills the invite
      // we're about to hand the previous game's other seat, so joining this
      // rematch is a hero-picker-free tap for them too — the same courtesy
      // `?hero=` already does for any other invite link.
      const joinUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}/pro/game?room=${roomId}${
              firedRematch?.joinHeroId ? `&hero=${encodeURIComponent(firedRematch.joinHeroId)}` : ""
            }`
          : "";
      // After a refresh / "Back to your room" this page load never picked a hero
      // or board (E7, #1236): the room's own roster still names our seat's hero,
      // and the board is unknown — say nothing rather than the default's name.
      const myWaitingHeroName =
        heroNameOf(heroes, selectedHeroId ?? roomInfo?.roster?.find((r) => r.player === roomInfo.you)?.heroId ?? null);
      const boardUnknown = (reconnectedRef.current || tournament.boardUnknown) && !rolledMapId;
      return (
        <Flex direction="column" alignItems="center" gap="1rem" pt="4rem" px="1rem">
          <Text fontFamily="LeagueGothic" fontSize="2.5rem" letterSpacing="0.05em" data-testid="waiting-title">
            {pair ? `Waiting for ${pairPartnerName(pair.with)}…` : tournament.at ? "YOUR MATCH ROOM" : `ROOM ${roomId}`}
          </Text>
          {myWaitingHeroName && (
            <Text fontFamily="BebasNeueRegular" fontSize="1.3rem" letterSpacing="0.05em" color="brand.accent">
              {`You are ${myWaitingHeroName}${rolledHero ? " 🎲" : ""}`}
            </Text>
          )}
          <Text opacity={0.8} textAlign="center">
            {(() => {
              const required = roomInfo?.requiredPlayers ?? formatChoice(selectedFormat).requiredPlayers;
              const seated = roomInfo?.seats.length ?? 1;
              // A Random pick is already resolved by the time we get here, so
              // the lobby names the board that was actually rolled (#685).
              const boardTitle = rolledMapId
                ? `${catalogEntry(rolledMapId)?.title ?? "the default board"} 🎲`
                : selectedMapId === CUSTOM_MAP_ID
                  ? "a custom board"
                  : catalogEntry(selectedMapId)?.title ?? "the default board";
              const waiting =
                required <= 2
                  ? "Waiting for an opponent — the game starts the moment they join."
                  : `Waiting for players — ${seated}/${required} seats joined. Share the same link with everyone.`;
              return boardUnknown ? waiting : `${waiting} · playing on ${boardTitle}.`;
            })()}
          </Text>

          {/* Move timer setting (issue #223): echoed by the server on
              ROOM_CREATED/JOINED/ROOM_STATUS, so joiners know the room's rule
              before the game starts. Absent = untimed room → nothing shown. */}
          {roomInfo?.turnTimerSeconds ? (
            <Tag
              px="0.75rem"
              py="0.4rem"
              fontFamily="SpaceGrotesk"
              letterSpacing="0.04em"
              bg="brand.accent"
              color="brand.surfaceDim"
            >
              ⏱ Move timer: {roomInfo.turnTimerSeconds}s per decision
            </Tag>
          ) : null}

          {/* team preview (issue #195): in a team format the seat→team mapping is
              fixed, so show who is with whom before the game even starts. The
              viewer's team is listed first and accented. Live ROOM_STATUS roster
              (issue #222) fills each seat with the real hero as it joins — an
              un-filled seat shows "?" ("You + ? vs GINGERBREAD + ?"). */}
          {(() => {
            const comp = teamComposition(
              roomInfo?.formatId ?? selectedFormat,
              catalogEntry(rolledMapId ?? selectedMapId)?.map,
            );
            if (!comp) return null;
            const youSeat = roomInfo?.you;
            const rosterSeat = (id: string) => roomInfo?.roster?.find((s) => s.player === id);
            const fmtSeat = (id: string) => {
              if (id === youSeat) return "You";
              const seat = rosterSeat(id);
              if (!seat) return "?"; // seat not yet filled
              const name = heroNameOf(heroes, seat.heroId) ?? id.toUpperCase();
              return seat.bot ? `${name} (bot)` : name;
            };
            const myTeam = youSeat ? comp.find((t) => t.seats.includes(youSeat)) : undefined;
            const ordered = myTeam ? [myTeam, ...comp.filter((t) => t !== myTeam)] : comp;
            return (
              <Flex gap="0.6rem" alignItems="center" flexWrap="wrap" justifyContent="center">
                {ordered.map((t, i) => (
                  <Flex key={t.team} gap="0.6rem" alignItems="center">
                    {i > 0 && (
                      <Text fontFamily="BebasNeueRegular" opacity={0.6} fontSize="0.9rem">
                        vs
                      </Text>
                    )}
                    <Tag
                      px="0.75rem"
                      py="0.4rem"
                      fontFamily="SpaceGrotesk"
                      letterSpacing="0.04em"
                      bg={t === myTeam ? "#39B7A8" : "brand.surfaceDim"}
                      color={t === myTeam ? "brand.surfaceDim" : "brand.parchment"}
                    >
                      {t.seats.map(fmtSeat).join(" + ")}
                    </Tag>
                  </Flex>
                ))}
              </Flex>
            );
          })()}

          {/* joined-heroes roster for NON-team multiplayer (ffa-3): the team
              preview above already names heroes per side, so this fills the gap
              for formats with no fixed team mapping — a live chip per seated
              hero as ROOM_STATUS arrives (issue #222). */}
          {(() => {
            const roster = roomInfo?.roster;
            const isTeam = !!teamComposition(roomInfo?.formatId ?? selectedFormat, catalogEntry(rolledMapId ?? selectedMapId)?.map);
            const required = roomInfo?.requiredPlayers ?? formatChoice(selectedFormat).requiredPlayers;
            if (!roster || isTeam || required <= 2) return null;
            const youSeat = roomInfo?.you;
            return (
              <Flex gap="0.5rem" alignItems="center" flexWrap="wrap" justifyContent="center">
                {roster.map((s) => {
                  const isYou = s.player === youSeat;
                  const name = isYou ? "You" : heroNameOf(heroes, s.heroId) ?? s.player.toUpperCase();
                  return (
                    <Tag
                      key={s.player}
                      px="0.75rem"
                      py="0.4rem"
                      fontFamily="SpaceGrotesk"
                      letterSpacing="0.04em"
                      bg={isYou ? "#39B7A8" : "brand.surfaceDim"}
                      color={isYou ? "brand.surfaceDim" : "brand.parchment"}
                      opacity={s.connected ? 1 : 0.5}
                    >
                      {`${name}${s.bot ? " (bot)" : ""}${s.connected ? "" : " — reconnecting…"}`}
                    </Tag>
                  );
                })}
              </Flex>
            );
          })()}

          {tournament.at && <TournamentWaiting at={tournament.at} roomId={roomId} boardUnknown={boardUnknown} onNotice={tournament.onNotice} />}
          {/* #1556: a pair's room is theirs alone — no invite, no publish; just a way out. */}
          {pair && (
            <Button {...BTN} data-testid="pair-cancel" onClick={cancelPair}>
              Cancel
            </Button>
          )}
          {/* discoverability: invite privately or list publicly */}
          {!tournament.at && !pair && (
            <Flex gap="0.5rem" alignItems="center" flexWrap="wrap" justifyContent="center">
              <Tag fontFamily="mono" px="0.75rem" py="0.4rem">
                {joinUrl}
              </Tag>
              <Button
                {...BTN_GOLD}
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(joinUrl)
                    .then(() => trackInviteCopied("pro"))
                    .catch(() => {})
                }
              >
                copy link
              </Button>
            </Flex>
          )}
          <Flex gap="0.5rem" alignItems="center" flexWrap="wrap" justifyContent="center">
            {!tournament.at && !pair && (
              <Button
                {...(roomPublic ? BTN_GOLD : BTN)}
                onClick={() => setVisibility(!roomPublic)}
              >
                {roomPublic ? "✓ public — listed in the lobby browser" : "make lobby public"}
              </Button>
            )}
            {/* Match-found chime (#689). Same `pro-sound-fx` setting the in-match
                HUD chip flips — this is just where you reach for it, since this
                is the screen you leave before tabbing away. Muting silences the
                chime only; the tab title still shouts. */}
            <Button
              {...(soundOn ? BTN_GOLD : BTN)}
              onClick={toggleSound}
              data-testid="lobby-sound-toggle"
              aria-label={soundOn ? "Mute the match-found chime" : "Unmute the match-found chime"}
            >
              {soundOn ? "🔊 chime on" : "🔇 chime muted"}
            </Button>
          </Flex>
          <Text fontSize="0.8rem" opacity={0.6} textAlign="center">
            Go do something else — this tab chimes and renames itself the moment the game starts.
          </Text>
          <Text fontSize="0.8rem" opacity={0.5} display={tournament.at || pair ? "none" : undefined}>
            {(roomInfo?.requiredPlayers ?? formatChoice(selectedFormat).requiredPlayers) > 2 ? "(testing solo? open that link in more browser tabs)" : "(testing solo? open that link in a second browser tab)"}
          </Text>
          {mapSubmit && (
            <Link
              as="button"
              onClick={() => setSubmitMapOpen(true)}
              bg="transparent"
              fontFamily="SpaceGrotesk"
              fontSize="0.75rem"
              letterSpacing="0.06em"
              opacity={0.55}
              _hover={{ opacity: 1, color: "brand.accent" }}
              display="inline-flex"
              alignItems="center"
              gap="0.3rem"
            >
              happy with this board? submit it to unbrewed <TbExternalLink size="0.8rem" />
            </Link>
          )}
          {mapSubmit && (
            <SubmitMapDialog
              isOpen={submitMapOpen}
              onClose={() => setSubmitMapOpen(false)}
              map={mapSubmit.map}
              json={mapSubmit.json}
            />
          )}
        </Flex>
      );
    }
    return (
      <Text pt="4rem" textAlign="center" opacity={0.7}>
        {/* Same "Connected"/"Reconnecting…" vocabulary as the in-match HUD chip
            (issue #133 follow-up): a phone returning from the background before
            ever seeing a STATE — e.g. a reconnect still climbing back onto the
            room — reads the same status words here as it does in a live game,
            instead of the raw internal status string. */}
        {`waiting for game state… (${(STATUS_DISPLAY[status] ?? STATUS_DISPLAY.connecting).label}${
          roomId ? `, room ${roomId}` : ""
        })`}
      </Text>
    );
  }

  const { view, legalActions, prompt } = snapshot;
  // Sub-attack chain progress for the combat ON THE TABLE (issue #596 ↔ engine
  // #359). Non-null only while that combat is a SYNTHETIC followup — an ordinary
  // combat never wears a chain tag — and only when there is something worth naming
  // (a lone Grievous droid shot stays unlabeled; see subAttackChainProgress).
  // Reads the lingering combat too, so the tag survives the linger snapshot the
  // strike beat renders after a combat resolves.
  // While a HOLD is active (#602) the frozen combat keeps the panel even though a
  // new one is live, so a chained attack's commit can't yank the previous combat's
  // faces out from under its still-flying damage arc. Outside a hold this is exactly
  // `view.combat ?? lingeringCombat` as before. Presentation only — nothing else in
  // the page (legal actions, prompts, the defender's decision buttons) reads it.
  const panelCombat = panelCombatFor(view.combat, lingeringCombat, lingerHold);
  const chainCombat = panelCombat;
  const combatChain =
    chainCombat?.attackerCard && isSubAttackInstance(chainCombat.attackerCard.instance)
      ? subAttackChainProgress(parentCardTitle(view.catalog, chain.parent), chain.hits)
      : null;
  // Printed name of the synthetic card on the table (#1731): the parent card's
  // sub-attack name, never another deck's.
  const panelSynthetic =
    !!chainCombat?.attackerCard && isSubAttackInstance(chainCombat.attackerCard.instance);
  if (!chainCombat || (chainCombat.attackerCard && !panelSynthetic)) lastSubParentRef.current = null;
  else if (panelSynthetic && chain.parent) lastSubParentRef.current = chain.parent;
  const combatSubAttackName =
    chainCombat?.attackerCard && panelSynthetic
      ? subAttackDisplayName(
          parentCardTitle(view.catalog, chain.parent ?? lastSubParentRef.current),
          view.fighters.find((f) => f.id === chainCombat.attacker)?.name ?? null
        )
      : undefined;
  // Effect-initiated attack tag (#671 ↔ engine #463, protocol v32). Gated off the
  // attack card's instance id, exactly as the chain tag is — a linked printed card
  // is `<cardDefId>#linked` — so it needs no cross-batch bookkeeping and it follows
  // the lingering combat through the strike beat for free.
  const combatEffectAttack = effectAttackTagFor(view.catalog, panelCombat?.attackerCard?.instance);
  const myTurn = view.activePlayer === view.you;
  const multiplayerView = view.players.length > 2;
  // Forfeit is offered ONLY through the legal-action surface (unbrewed-engine
  // #117): the engine enumerates FORFEIT in the seat's legalActions exactly while
  // it may forfeit — on its own clock, live, not yet eliminated. Gating the dock
  // button on this (rather than re-deriving duel-vs-multiplayer rules client-side)
  // means it renders in every format the engine allows and vanishes the instant
  // the seat is out of turn order, with no seat-count/seat-id special-casing.
  const canForfeit = legalActions.some((a) => a.type === "FORFEIT");
  // Eliminated-and-spectating: a continuing game (no winner) where every fighter
  // this seat owns is swept. True after your own forfeit in team/ffa play and
  // after a team-game combat death — either way you watch the board play on.
  const myFighters = view.fighters.filter((f) => f.owner === view.you);
  const iAmSpectating = !view.winner && myFighters.length > 0 && myFighters.every((f) => f.defeated);
  // Team affiliation (issue #195): the viewer's team (self + ally) for the board's
  // shared ring. Empty in duel/ffa/older-server views → the board draws no ring.
  const friendlyOwners = deriveTeams(view.players, view.you).friendlyOwners;
  const activeTurnLabel = myTurn ? "YOUR TURN" : `${playerLabel(view, view.activePlayer).toUpperCase()} TURN`;
  // At-a-glance dock banner for dropped players (issue #222). In multiplayer the
  // seat-identified presence map is authoritative (multiple seats can drop
  // independently); duel keeps the coarse boolean untouched. The per-seat card
  // badge + countdown live in ProHud — this is just the banner copy.
  const droppedSeats = Object.keys(seatPresence).length;
  const disconnectedLabel = multiplayerView
    ? droppedSeats > 1
      ? `${droppedSeats} players disconnected`
      : droppedSeats === 1
      ? "player disconnected"
      : null
    : opponentConnected
    ? null
    : "opponent disconnected";
  // RESPOND_PROMPT renders through the PromptPanel; MOVE_FIGHTER,
  // RELOCATE_FIGHTER (engine #535 — the server offers ONE PER candidate origin
  // space) and PLACE_SIDEKICK render as clickable board spaces — listing one
  // button per destination just floods the sidebar (and card actions live on
  // the hand). FORFEIT: engine #32 enumerates it in legalActions during PLAY
  // (its isMember gate needs it there), but we render it ONLY through the
  // confirm-gated dock button — a raw one-click sidebar entry would be the
  // exact misfire we guard. One shared list (lib/pro/actionDock) so this filter
  // and `soleAction` can never disagree on what a dock action is.
  const listActions = legalActions.filter((a) => !NON_DOCK_ACTION_TYPES.includes(a.type));
  // The one dock action a spacebar press may fire (issue #353): eligible only
  // when, ignoring FORFEIT, exactly one legal action remains and it's a dock
  // action with no prompt open. Synced into the ref the keydown listener reads.
  const sole = soleAction(legalActions, prompt);
  soleActionRef.current = sole;
  // Grouped + numbered dock rows (issue #514). Combat-first ordering with
  // dividers; hotkeys assigned after the sort. A live prompt owns the keyboard,
  // so the digits go inert while one is open — the rows themselves still render.
  const dockActionRows = dockRows(listActions);
  hotkeyActionsRef.current = prompt
    ? []
    : dockActionRows.filter((r) => r.hotkey != null).map((r) => r.action);

  // Board affordances derive ONLY from what the server offered. Each
  // highlighted space maps back to the exact server-offered action so a click
  // sends it verbatim (incl. the enumerated MOVE_FIGHTER path).
  const spaceActions = new Map<SpaceId, Action[]>();
  for (const a of legalActions) {
    const dest =
      a.type === "PLACE_SIDEKICK" ? a.space : a.type === "MOVE_FIGHTER" ? a.path[a.path.length - 1] : null;
    if (dest) spaceActions.set(dest, [...(spaceActions.get(dest) ?? []), a]);
  }
  const attackActions = new Map<FighterId, Action>();
  for (const a of legalActions) if (a.type === "DECLARE_ATTACK") attackActions.set(a.target, a);
  const movableFighters = new Set(
    legalActions.flatMap((a) => (a.type === "MOVE_FIGHTER" ? [a.fighter] : []))
  );

  // Issue #161: when several same-named sidekicks can each declare an attack,
  // the sidebar offers "Attack <target> with <name>" once per attacker but the
  // board gives no clue which token is which — so the player guesses and picks
  // the wrong one. Badge the matching token with a number and append it to the
  // button label, so "with Raptor 2" visibly points at the #2 token.
  const nameOf = (id: FighterId) => fighterName(view.fighters, id);
  //
  // Issue #560 makes that numbering PERSISTENT and STABLE. #161 (and its v28
  // move-chooser extension) numbered by first-seen order among the open prompt's
  // candidates, so the badges vanished with the prompt and "Clone Trooper 2" could
  // be a different token next turn — with a six-clone squad that's the whole
  // problem, since the summon lands in the ATTACKER's zone and "Same heart, same
  // blood" cares which clone sits at 1 HP. squadBadges numbers off the engine id
  // instead and derives the set from the roster, so every same-named board-mate is
  // badged at all times and the numbers never reshuffle. See lib/pro/squadNumbers.
  const attackerBadge = squadBadges(view.fighters);
  /** A fighter's name with its stable squad number, when it has one ("Larry 2"). */
  const badgedName = (id: FighterId) => badgedFighterName(view.fighters, attackerBadge, id);

  // Large-fighter reach helper (issue #235): PRESENTATION ONLY. A melee attacker
  // two spaces from a LARGE fighter is offered the attack (engine rule, docs §4.2b)
  // and it reads as a bug with nothing on screen to explain it. Flag the exact
  // DECLARE_ATTACK options that are legal only via the two-space extension so the
  // sidebar row and the pulsing target can carry a "Large fighter — melee reach 2"
  // hint. We EXPLAIN what the server already offered; we never re-check legality.
  const spaceReachById = new Map<SpaceId, SpaceReach>(
    view.map.spaces.map((s) => [s.id, { adjacentTo: s.adjacentTo, zones: s.zones }])
  );
  const fighterById = new Map<FighterId, ViewFighter>(view.fighters.map((f) => [f.id, f]));
  // Maneuver-ORIGIN relocation (engine #535 ↔ protocol 34): while maneuvering, the
  // server offers one RELOCATE_FIGHTER per space the selected fighter may START its
  // maneuver from. A free teleport, not a step — and Dean's ruling keeps the
  // server's offers the single source of truth, so the board never guesses: the
  // dashed origin picks (the cyan `relocateSpaces`) exist ONLY while the dock's
  // "Start maneuver elsewhere" row has armed the mode. Unarmed, the board behaves
  // exactly as if the trait were absent — an adjacent origin stays an ordinary
  // (free-step) click, and no relocation is ever sent from a bare board click.
  // Every offered space draws the pick, adjacent ones included: a relocation is
  // free, so "relocate next door, then walk" is a real line. Empty whenever
  // disarmed — eligibility is never computed here.
  //
  // #764: the ROWS come from the offers, not from `selectedFighter`. #747 read
  // the selection, so on a solo seat (Jason, DOPE) the affordance only existed
  // after clicking the one token on the board and the whole feature read as
  // broken. Derived in lib/pro/relocateMode so both the visibility rule and the
  // labels are unit-pinned.
  const relocateMode = deriveRelocateMode({
    turnPhase: view.turnPhase,
    legalActions,
    armed: relocateArmed,
    nameOf: badgedName,
  });
  const relocateActions = relocateMode.armedTarget?.originActions ?? new Map<SpaceId, Action>();
  const relocateSpaces = [...relocateActions.keys()];
  // The defender substitution, rendered (protocol v34 ↔ engine #494). One copy
  // helper feeds all three surfaces — the board chip, the combat-panel tag and
  // the log line — so they can never word the same fact differently. Names come
  // from `badgedName`, which is what every other fighter-naming surface uses, so
  // a substitution between two same-named sidekicks still names the right one.
  //
  // TWO SOURCES, ONE STATEMENT. `defenderSwap` is the mid-combat substitution beat
  // (v34's event); `defenderRedirect` is the standing declared-vs-actual fact, which
  // covers the bonus attack that opened elsewhere (#694). The substitution wins when
  // both are live — it is the more specific description of the same fighter — and it
  // is asked of the combat each surface actually draws: the panel keeps a frozen
  // combat through the strike beat, the board follows the live view.
  const defenderSwapCopy = defenderSwap
    ? defenderSwapText(
        badgedName(defenderSwap.from),
        badgedName(defenderSwap.to),
        defenderChangeKind(defenderSwap)
      )
    : null;
  // The attacker-side takeover (protocol v36), same three channels: dock tag,
  // board ring + chip, log line. Retired by the hook when `combat.attacker` moves on.
  const attackerSwapCopy = attackerSwap
    ? attackerSwapText(badgedName(attackerSwap.from), badgedName(attackerSwap.to))
    : null;
  const boardAttackerStepIn =
    attackerSwap && attackerSwapCopy
      ? { fighterId: attackerSwap.to, chip: attackerSwapCopy.chip, blurb: attackerSwapCopy.full }
      : null;
  const redirectCopy = (combat: ViewCombat | null) => {
    if (defenderSwapCopy) return null;
    const r = defenderRedirect(combatTargeting, combat);
    return r
      ? { to: r.to, ...defenderSwapText(badgedName(r.from), badgedName(r.to), "REDIRECTED") }
      : null;
  };
  const panelRedirect = redirectCopy(panelCombat);
  const boardRedirect = redirectCopy(view.combat);
  /** what the combat panel tags — substitution first, else the redirect. */
  const combatDefenderTag = defenderSwapCopy ?? panelRedirect;
  /** which board token gets the violet ring + chip, and what it says. */
  const boardDefenderStepIn =
    defenderSwap && defenderSwapCopy
      ? { fighterId: defenderSwap.to, chip: defenderSwapCopy.chip, blurb: defenderSwapCopy.full }
      : boardRedirect
        ? { fighterId: boardRedirect.to, chip: boardRedirect.chip, blurb: boardRedirect.full }
        : null;
  // Board-token art for one fighter. Hoisted out of the <ProBoard> call so the
  // dock's attack rows (issue #514) paint the SAME face the board does — one
  // resolver, so a flag-driven portrait swap can never show two different heads.
  const fighterTokenArt = (f: ViewFighter): string | null => {
    // A flag-driven portrait swap (Thetis tide) wins for the HERO token;
    // otherwise fall back to the deck's fixed per-hero token art.
    const st = ownerTokenState[f.owner];
    if (f.kind === "HERO" && st?.heroArtUrl) return st.heroArtUrl;
    const heroId = ownerHeroIds[f.owner];
    return heroId ? resolveFighterToken(heroId, f.kind, f.name) : null;
  };
  // Cosmetic rim tier for a hero's board token (issue #613/#615). PURELY
  // DECORATIVE: it rides BESIDE `fighterTokenArt` above rather than inside it,
  // so a hero-state portrait swap keeps deciding the picture and this only ever
  // adds chrome around it. Sidekicks are deferred (design doc §10b), so the
  // whole chain starts at the HERO check. Seat-keyed rather than hero-keyed —
  // `ViewFighter` carries an owner, so a mirror match paints each seat's own
  // rim — with the local `pro:cosmetics:debug` registry behind it for any seat
  // that published no blob.
  const fighterTokenRim = (f: ViewFighter): CosmeticRimTier | null => {
    if (f.kind !== "HERO") return null;
    return tokenRimForSeat(cosmetics, f.owner, ownerHeroIds[f.owner]);
  };
  // A board OBJECT that came from a fighter (protocol v26 `ViewToken.origin` —
  // Gerry's corpses) resolves through the SAME art path as a living token, so a
  // Larry's body on the board is recognisably that Larry. The fighter record is
  // still in `view.fighters` after the defeat (off-board, `defeated:true`), which is
  // why this can look it up at all. Card-placed objects (totems) carry no origin and
  // fall through to null, keeping their registry sprite.
  const originFighterOf = (t: ViewToken): ViewFighter | null => {
    const id = boardObjectOriginFighter(t);
    return id ? (fighterById.get(id as FighterId) ?? null) : null;
  };
  const boardObjectArt = (t: ViewToken): string | null => {
    const f = originFighterOf(t);
    return f ? fighterTokenArt(f) : null;
  };
  const boardObjectOriginName = (t: ViewToken): string | null => originFighterOf(t)?.name ?? null;
  /** Name + token art for a dock attack row; null when the view lost the fighter. */
  const fighterFace = (id: FighterId) => {
    const f = fighterById.get(id);
    return f ? { name: nameOf(id), artUrl: fighterTokenArt(f) } : null;
  };
  const isExtendedReach = (a: Action): boolean => {
    if (a.type !== "DECLARE_ATTACK") return false;
    const attacker = fighterById.get(a.attacker);
    const target = fighterById.get(a.target);
    return !!attacker && !!target && isExtendedReachAttack(attacker, target, spaceReachById);
  };
  // Targets reachable ONLY via the extension — so the board can annotate the
  // pulsing token. Keyed by target id (matches attackActions above).
  const extendedReachTargets = new Set<FighterId>(
    legalActions.filter(isExtendedReach).map((a) => (a as { target: FighterId }).target)
  );

  // Bought attack range (issue #668 ↔ engine #456). Cecil Palmer's rule card lets a
  // declaration SPEND Broadcast tokens for extra reach, and engine RULING R5 keeps
  // that off the wire entirely: `legalActions` just contains an attack on a fighter
  // three spaces away, and the tokens are auto-deducted the instant it is declared.
  // So the client reprices the server's own offers with the SAME predicate the engine
  // enumerated them with (lib/pro/rangePurchase.ts), purely to say what it costs
  // BEFORE the click. We explain what the server offered; we never re-check legality,
  // and a cost we cannot derive simply annotates nothing.
  const boughtRange = boughtRangeAttacks(view, legalActions);
  const rangePurchaseChip = (a: Action) => {
    if (a.type !== "DECLARE_ATTACK") return null;
    const b = boughtRange.find((x) => x.attacker === a.attacker && x.target === a.target);
    return b ? { chip: boughtRangeChip(b), blurb: boughtRangeBlurb(b) } : null;
  };
  // The BOARD price is looked up through `attackActions` rather than over the whole
  // offer list, because a board click sends exactly ONE of a target's offers (that
  // map is keyed by target, last write wins — the #161 ambiguity the dock exists to
  // resolve). Pricing the same action the click will send is what keeps the chip
  // honest when two of Cecil's fighters can reach one enemy at different prices —
  // e.g. Khoshekh adjacent for free while Cecil pays 2 to cross the room.
  const boughtRangeTargets = [...attackActions.values()].flatMap((a) => {
    const priced = rangePurchaseChip(a);
    return priced && a.type === "DECLARE_ATTACK" ? [{ id: a.target, ...priced }] : [];
  });

  // Prompts answer via the board too: a CHOOSE_SPACE option names its space in
  // option.id (place ops), option.data.space, or option.label (token ops label
  // a token's space, e.g. destroy-totem); CHOOSE_TARGET options a fighter id.
  // Board-answerable options become highlights; the rest stay panel buttons.
  const promptForMe = prompt && prompt.player === view.you ? prompt : null;
  // Opening-hand mulligan (issue #622 ↔ engine #395). On the wire it is an
  // ordinary prompt, but it is a one-time whole-attention decision, so it renders
  // as a modal (MulliganDialog) instead of a dock panel — and is suppressed from
  // the panel below so it lives in exactly ONE place. Every other prompt kind,
  // and every server that never opens this window, is untouched.
  const mulliganPrompt = isMulliganPrompt(prompt) ? prompt : null;
  const mulliganAwaitsMe =
    !!mulliganPrompt &&
    mulliganPrompt.player === view.you &&
    mulliganAnswer?.promptId !== mulliganPrompt.promptId;
  const mapSpaceIds = new Set(view.map.spaces.map((s) => s.id));
  const fighterIds = new Set(view.fighters.map((f) => f.id));
  const optionSpace = (o: LegalOption): SpaceId | null => {
    if (mapSpaceIds.has(o.id)) return o.id;
    const dataSpace = (o.data as { space?: string } | undefined)?.space;
    if (dataSpace && mapSpaceIds.has(dataSpace)) return dataSpace;
    if (mapSpaceIds.has(o.label)) return o.label;
    return null;
  };
  // space -> optionIdS. Until protocol v26 this was a space -> ONE optionId map,
  // justified by "tokens never share a space". v26 retired that assumption: board
  // objects no longer participate in occupancy, so two corpses — or a corpse and a
  // totem — can sit on one space, and a destroy-object prompt then offers SEVERAL
  // options naming the same space (`execDestroyToken` labels each option with its
  // token's space). The old Map silently kept the last of them, which made one
  // offered object unclickable and left its button stranded in the panel.
  //
  // So: key the FULL list. A space with exactly one option answers on click exactly
  // as before; an ambiguous space stays highlighted (its objects are still what the
  // prompt is about) but every one of its options falls through to the panel, where
  // `boardObjectOptionLabel` below tells them apart — a board click cannot express
  // "the older of the two corpses here" and must not guess.
  const promptSpaceMap = buildPromptSpaceMap(
    promptForMe?.kind === "CHOOSE_SPACE" ? promptForMe.options : [],
    (o) => optionSpace(o as LegalOption)
  );
  const promptSpaceOptions = promptSpaceMap.bySpace as Map<SpaceId, string[]>;
  /** Only the spaces whose click is unambiguous — the ones a board click can answer. */
  const promptUnambiguousSpaces = promptSpaceMap.unambiguous as Map<SpaceId, string>;
  const promptSpaceIds = [...promptSpaceOptions.keys()];
  /**
   * Panel label for a CHOOSE_SPACE option that names a board OBJECT. The engine
   * labels these with the object's SPACE, which is ambiguous exactly when it matters
   * (two corpses on one space read as two identical "s12" buttons). Re-label from the
   * live token so kind and countdown are visible; options that aren't objects, or
   * whose token the view no longer holds, keep the server's own label untouched.
   */
  const tokensById = new Map((view.tokens ?? []).map((t) => [t.id, t]));
  const boardObjectOptionLabel = (o: LegalOption): string => {
    const tokenId = (o.data as { tokenId?: string } | undefined)?.tokenId;
    const token = tokenId ? tokensById.get(tokenId) : undefined;
    if (!token) return o.label;
    const visual = boardObjectVisualFor(token);
    const name = boardObjectOriginName(token);
    const turns = token.ownerTurnsRemaining;
    const life = turns === undefined || turns === null ? "" : ` · ${turns} turn${turns === 1 ? "" : "s"} left`;
    return `${visual.label}${name ? ` of ${name}` : ""} at ${token.space}${life}`;
  };
  const promptTargetIds =
    promptForMe?.kind === "CHOOSE_TARGET"
      ? promptForMe.options.map((o) => o.id).filter((id) => fighterIds.has(id))
      : [];
  // Card-pick options (issue #288 — Multi-Arm Barrage second-attack commit;
  // extended by issue #352 — deck search/tutor, look-at-top, discard picks): a
  // CHOOSE_OPTION or CHOOSE_TARGET whose options name a real card instance in
  // option.data.card (`<defId>#<n>`) rather than an effect label or a board
  // target. Render these as clickable card FACES (with the same hover/press-hold
  // preview the hand uses) instead of opaque instance-id buttons; sentinels
  // (`decline`, data.card null) and effect-label branches (data.branch) carry no
  // `#` instance id and fall through to panel buttons, and fighter/space
  // CHOOSE_TARGETs carry no data.card so their board-click flow is untouched.
  const promptCardOptions = cardFaceOptions(promptForMe);
  // Pick-a-player reveals (issue #861): a CHOOSE_TARGET whose options ALL name a
  // player (option.data.player) and whose batch carried a CARD_REVEALED for each
  // of those players — The Narrator's Foreshadowing shape. Render each target's
  // revealed card as a face with a seat caption instead of an A1/B1 button.
  // Anything else (Choose Opponent with no reveals in its batch, fighter/space
  // targets) yields [] and keeps today's rendering.
  const promptRevealMatches =
    promptReveals && promptForMe && promptReveals.promptId === promptForMe.promptId
      ? revealedPlayerPickOptions(promptForMe, promptReveals.reveals)
      : [];
  // Look-at-their-hand count prompt (issue #1691): the batch that opened a "how
  // many? 0/1/2" CHOOSE_OPTION also revealed one opponent's hand, so the cards are
  // picked directly and the count is never asked. null (buttons as before) for
  // every other count prompt and after a mid-prompt reconnect.
  const promptHandPick =
    promptReveals && promptForMe && promptReveals.promptId === promptForMe.promptId
      ? revealedHandPick(promptForMe, promptReveals.events, (p) => view.players.find((s) => s.id === p)?.handCount)
      : null;
  const promptMultiPick: ReactNode | null = !promptForMe ? null : pickQueue ? (
    <Text fontSize="0.85rem" color="brand.parchment" opacity={0.85} data-testid="card-multi-pick-busy">
      {multiPickConfirmLabel(pickQueue.total).replace(/^Return/, "Returning")}…
    </Text>
  ) : promptHandPick ? (
    <CardMultiPick
      key={promptForMe.promptId}
      cards={promptHandPick.cards}
      max={promptHandPick.max}
      counts={Object.keys(promptHandPick.countOptions).map(Number)}
      resolveCard={resolveCard}
      labelFor={(c) => cardLabel(view.catalog, c)}
      onConfirm={(selected) => {
        const start = startPickQueue(promptHandPick, promptForMe.promptId, selected);
        if (!start || !respondToPrompt(start.answer.promptId, start.answer.optionId)) return;
        setPickQueue(start.queue);
        setPickedPromptId(promptForMe.promptId);
      }}
    />
  ) : null;
  // The picker's instruction stands where the engine's "how many?" would (issue
  // #1703). While the picks are being sent there is no question left to state.
  const promptMultiPickHeading = (() => {
    if (!promptHandPick || pickQueue) return "";
    const owner = view.players.find((p) => p.id === promptHandPick.owner);
    const whose = !owner || view.players.length === 2 ? "the opponent's" : `${seatNameplate(owner, view.players.length)}'s`;
    const line = multiPickInstruction(promptHandPick.max, whose);
    return mobile ? touchCopy(line) : line;
  })();
  // The Funny One's reveal panel is the FALLBACK view of that hand: it stays away
  // while the picker (or its "returning…" line) is up and once the picker has
  // answered for this reveal, and it never shows a player their own hand.
  const hideBriefReveal =
    !!revealedHand?.brief &&
    (revealedHand.owner === view.you ||
      !!promptMultiPick ||
      (!!revealedHand.promptId && pickedPromptId === revealedHand.promptId));
  const promptRevealCardOptions = promptRevealMatches.map((o) => {
    const seat = view.players.find((p) => p.id === o.player);
    const name = seat ? seatNameplate(seat, view.players.length) : o.player.toUpperCase();
    const rel = deriveTeams(view.players, view.you).relationOf(o.player);
    const suffix = rel === "ally" ? " (ally)" : "";
    return { id: o.id, instance: o.instance, caption: `${name}${suffix}` };
  });
  // Two-space (LARGE fighter) move choice (issue #132): a card's "move up to N
  // spaces" effect on Triceratops emits CHOOSE_SPACE options encoded as
  // "<head>|<tail>" pairs, which optionSpace can't resolve — so instead of a wall
  // of opaque "s12|s13" buttons, parse the pairs and light up the board. The pick
  // is a two-tap gesture (poseAnchor) resolved by resolvePoseClick in onSpaceClick.
  const poseOptions = parsePoseOptions(promptForMe, mapSpaceIds);
  const poseIndex = buildPoseIndex(poseOptions);
  const activePoseAnchor =
    promptForMe && poseAnchor?.promptId === promptForMe.promptId ? poseAnchor.space : null;
  // Only UNAMBIGUOUS space options count as board-answered; every option sharing a
  // space with another falls through to the panel (see promptSpaceOptions above).
  const promptBoardIds = new Set([
    ...promptUnambiguousSpaces.values(),
    ...promptTargetIds,
    ...poseOptions.map((p) => p.optionId),
    ...promptCardOptions.map((c) => c.id),
    ...promptRevealCardOptions.map((c) => c.id),
  ]);
  const promptButtonOptions = disambiguateLabels(
    promptForMe
      ? promptForMe.options
          .filter((o) => !promptBoardIds.has(o.id))
          .map((o) => ({ ...o, label: boardObjectOptionLabel(o) }))
      : []
  );
  // ---- Incremental EFFECT movement (issue #654 ↔ engine #411) ----------------
  // A CHOOSE_SPACE move prompt now carries the mover's own step graph, so a card /
  // scheme move ("move up to 3 spaces") is WALKED one space at a time — exactly like
  // a maneuver (#285) — and answered ONCE with the route taken, because for several
  // cards (Chicken Legs, Stampede, Batman, Keaton) the route IS the effect. No graph
  // (older server, placement/token prompt) ⇒ every line below goes null and the
  // one-click prompt flow is byte-for-byte what it was.
  // #658: a LARGE mover walks POSES, so its graph arrives under its own field and is
  // folded into the very same MoveGraph shape (nodes keyed "<lead>|<trail>"). Exactly
  // one of the two is ever present for a given prompt.
  const promptLargeGraph =
    promptForMe?.kind === "CHOOSE_SPACE" ? promptForMe.largeMoveGraph ?? null : null;
  const promptGraphRaw =
    promptForMe?.kind === "CHOOSE_SPACE"
      ? promptForMe.moveGraph ?? (promptLargeGraph ? poseGraph(promptLargeGraph) : null)
      : null;
  // Where the mover's body starts: a space for a NORMAL fighter, the ordered pose
  // (head, tail) for a LARGE one — which orientation leads is the first step's job.
  const promptMover = promptGraphRaw
    ? view.fighters.find((f) => f.id === promptGraphRaw.fighter) ?? null
    : null;
  const promptMoverNode =
    promptMover?.space == null
      ? null
      : promptMover.tailSpace
        ? poseNode(promptMover.space, promptMover.tailSpace)
        : promptMover.space;
  // The prompt's own OPTIONS are the authoritative resting places (the engine builds
  // `canStop` from exactly that set); projecting them onto the graph means a space
  // the prompt doesn't offer can never be committed to, whatever the graph says. A
  // LARGE prompt offers POSES, so the projection is by order-independent pose key —
  // the walked pose and the offered destination cover the same two spaces whichever
  // end happened to lead.
  const promptGraph =
    promptGraphRaw && promptMoverNode
      ? restrictStops(
          promptGraphRaw,
          promptLargeGraph
            ? poseOptions.map((o) => poseStopKey(poseNode(o.spaces[0], o.spaces[1])))
            : promptSpaceIds
        )
      : null;
  const promptStepState: StepState | null =
    promptGraph && promptForMe && promptMoverNode
      ? promptStep &&
        promptStep.promptId === promptForMe.promptId &&
        promptStep.state.origin === promptMoverNode
        ? promptStep.state
        : startStepping(promptMoverNode)
      : null;
  // "Walking" = at least one hop previewed. Fresh, the prompt looks and behaves
  // exactly as it did before this ticket.
  const promptStepWalking = !!(promptGraph && promptStepState && !isStepFresh(promptStepState));
  // While walking the board offers only the next legal hops (which include
  // pass-through spaces you may cross but not stop on); fresh, it keeps the full
  // offered-destination highlight so a far one-click still answers in one click.
  const promptStepHighlights: SpaceId[] | null =
    promptGraph && promptStepState && promptStepWalking
      ? legalNextSteps(promptGraph, promptStepState).map(leadOf)
      : null;
  const promptStepRemaining =
    promptGraph && promptStepState ? stepRemaining(promptGraph, promptStepState) : 0;
  const promptStepCanCommit = !!(
    promptGraph &&
    promptStepState &&
    canCommitStep(promptGraph, promptStepState)
  );
  // The ghost's route while walking — nothing sent, purely a local preview.
  const promptPreviewMove: PendingMove | null =
    promptGraph && promptStepState && promptStepWalking
      ? {
          fighterId: promptGraph.fighter,
          path: stepCommitPath(promptStepState),
          trailPath: stepCommitTrailPath(promptStepState),
        }
      : null;
  /** The server's canonical path to `space`, from the option that offers it. A LARGE
   *  prompt names its destinations by POSE, not by space, and carries no per-option
   *  route — so a far one-click there keeps answering with the option id alone (the
   *  server walks its own canonical path, exactly as it always has) and only the
   *  near, one-hop clicks become a walk. */
  const promptOptionPath = (space: SpaceId): SpaceId[] | null => {
    if (promptLargeGraph) return null;
    const optionId = promptUnambiguousSpaces.get(space);
    const option = optionId ? promptForMe?.options.find((o) => o.id === optionId) : undefined;
    const path = (option?.data as { path?: SpaceId[] } | undefined)?.path;
    return Array.isArray(path) && path.length > 0 ? path : null;
  };

  // issue #412: state the move budget on a CHOOSE_SPACE *move* prompt (the
  // "Move up to N spaces" summary rides in `prompt.description`). A LARGE mover's
  // pose prompt is always a move; other CHOOSE_SPACE prompts are detected by the
  // description's move verb. null for placement/token prompts (keep their copy).
  // While a route is being walked (#654) the same line also counts down what is
  // LEFT, recomputed from the live step state after every hop.
  const promptBudgetLineBase = moveBudgetLine(promptForMe, poseIndex.size > 0);
  const promptBudgetLine = promptStepWalking
    ? steppingBudgetLine(promptBudgetLineBase, promptStepRemaining)
    : promptBudgetLineBase;

  // issue #663 — Skull Kid's Clock Tower. The five mitigation yes/no prompts all carry
  // the SAME static engine label, so the client supplies the running reduction that
  // makes them decidable. Pure and view-shaped: null for every prompt in every other
  // game (see lib/pro/clockTower.ts), so it is computed unconditionally.
  const sidekickChoice = isSidekickChoicePrompt(prompt) ? prompt : null;
  const sidekickSeat = (player: PlayerId) => seatLabel(view, player);
  // issue #1717 — the setup sidekick choice. Picks are sequential and public, so a
  // later chooser (and anyone watching) is shown the sidekicks other seats already
  // have; the stats come off the view's own figures, never remembered client-side.
  const sidekickOthersLine = sidekickChoice
    ? otherSidekickLines(view, sidekickChoice.player, sidekickSeat).join(" · ") || null
    : null;
  // issue #1752 — Harry Dresden's Kinetic Rings. The placement prompt's public text names no
  // card, so the drawer is shown the card they would give up and its BOOST (the author could
  // not recall them); the release offer says it is free. Null for every other prompt.
  const ringsPlacement = kineticRingsPlacement(prompt, view.you, view.self.hand, view.catalog);
  const promptNoteLine =
    clockTowerMitigationLine(prompt, view.players, view.you) ?? kineticRingsReleaseLine(prompt) ?? sidekickOthersLine;
  const sidekickOptionCaptions = sidekickChoice
    ? Object.fromEntries(
        sidekickChoice.options.flatMap((o) => {
          const caption = sidekickOptionCaption(o);
          return caption ? [[o.id, caption] as const] : [];
        })
      )
    : null;

  // Prompt attribution (protocol v10, issue #35 / #147 / #151): `prompt.source`
  // names WHAT opened this prompt and is sent to BOTH players — a resolving card
  // (`{ card }`, face public to both) or a hero ability (`{ hero }`). We show the
  // asking card + an "Effect of …" line to chooser AND spectator alike.
  const promptSource = prompt?.source ?? null;
  const sourceCardInstance =
    promptSource && "card" in promptSource ? promptSource.card : null;
  const sourceLabel: string | null = !promptSource
    ? null
    : emergenceCaption(prompt, snapshot?.events) ??
      ("card" in promptSource
        ? `Effect of ${cardTitle(view.catalog, promptSource.card)}`
        : `${heroNameOf(heroes, viewHeroIdOf(view, promptSource.hero)) ?? "Hero"}'s ability`);

  // Legacy best-effort card behind the prompt (issue #72 fix #2), used ONLY when
  // the server sent no `source` (system prompts, or an older server): trust an
  // explicit option.data.card first, else the live combat card. When `source` is
  // present it is authoritative and this fallback stays null (no duplicate face).
  const promptCardInstance = promptForMe && !promptSource
    ? optionCardInstance(promptForMe.options) ??
      view.combat?.attackerCard?.instance ??
      view.combat?.defenderCard?.instance ??
      null
    : null;

  // Optional filter: narrow a space's actions to ONE fighter's moves (non-move
  // actions like PLACE_SIDEKICK always pass through). Used for click resolution
  // (selected fighter) and for the hover preview below (hovered fighter).
  const matchesFighter = (actions: Action[], fighter: FighterId | null) =>
    fighter
      ? actions.filter((a) => a.type !== "MOVE_FIGHTER" || a.fighter === fighter)
      : actions;
  // Inverse preview (issue #320 follow-up): with nothing selected, hovering one of
  // your OWN movable fighters previews only ITS reachable spaces — without
  // committing a selection. `focusFighter` drives the gold highlight set only;
  // click resolution still keys off `selectedFighter`.
  const hoverPreviewFighter =
    !selectedFighter && hoveredFighter && movableFighters.has(hoveredFighter) ? hoveredFighter : null;
  const focusFighter = selectedFighter ?? hoverPreviewFighter;
  // Incremental maneuver stepping (issue #285). Active ONLY during MANEUVER_MOVE
  // once a fighter is selected AND the server sent a move graph for it. Effect/
  // scheme CHOOSE_SPACE moves and older servers leave `moveGraph` null → today's
  // one-click canonical-path move.
  // #658: LARGE (two-space) fighters step too — their graph is pose-shaped and rides
  // its own field, folded here into the same MoveGraph the machine walks. The body's
  // start "node" is the ordered pose (head, tail); the first hop picks which end leads.
  const selectedBody = selectedFighter != null
    ? view.fighters.find((f) => f.id === selectedFighter) ?? null
    : null;
  const selectedOrigin =
    selectedBody?.space == null
      ? null
      : selectedBody.tailSpace
        ? poseNode(selectedBody.space, selectedBody.tailSpace)
        : selectedBody.space;
  const moveGraph =
    view.turnPhase === "MANEUVER_MOVE" && selectedFighter != null
      ? view.moveGraphs?.find((g) => g.fighter === selectedFighter) ??
        (() => {
          const large = view.largeMoveGraphs?.find((g) => g.fighter === selectedFighter);
          return large ? poseGraph(large) : null;
        })()
      : null;
  /** True while the selected/prompted mover walks POSES rather than spaces. */
  const largeStepping = !!(moveGraph && isPoseGraph(moveGraph));
  // The live preview state for the selected fighter — its own `step` if one is in
  // flight, else a fresh preview parked at the origin. Null unless stepping is on.
  const stepState: StepState | null =
    moveGraph && selectedOrigin
      ? step && step.fighter === selectedFighter && step.state.origin === selectedOrigin
        ? step.state
        : startStepping(selectedOrigin)
      : null;
  // While stepping (≥1 hop) show only the next legal hops from the preview
  // position; when fresh, fall through to today's enumerated destinations so a
  // far one-click still commits the canonical path.
  const stepHighlights: SpaceId[] | null =
    moveGraph && stepState && !isStepFresh(stepState)
      ? legalNextSteps(moveGraph, stepState).map(leadOf)
      : null;
  // The ghost's route (nothing sent yet) — only once at least one hop is taken. A
  // LARGE walk also carries the previewed body's trailing end, so the ghost shows the
  // whole two-space body rather than just the end that is leading.
  const previewMove: PendingMove | null =
    moveGraph && stepState && selectedFighter && !isStepFresh(stepState)
      ? {
          fighterId: selectedFighter,
          path: stepCommitPath(stepState),
          trailPath: stepCommitTrailPath(stepState),
        }
      : null;
  // Board-level stepping affordance state (issue #285): only meaningful once a
  // hop is previewed (previewMove non-null). `stepMovesLeft` counts remaining
  // hops; `stepCanEnd` gates the "End move here" commit on a legal resting spot.
  const stepMovesLeft = moveGraph && stepState ? stepRemaining(moveGraph, stepState) : 0;
  const stepCanEnd = !!(moveGraph && stepState && canCommitStep(moveGraph, stepState));

  // ---- Snake-step disambiguation (issue #658 ↔ engine #415) -----------------
  // Walking a LARGE body is a single-choice gesture everywhere but one click: a
  // space BOTH ends could lead into (first hop only — after that the leading end is
  // fixed and the trail just follows), or a far destination the server offers under
  // several final poses. `applyClick` refuses to guess and hands back the candidate
  // poses; the player settles it by clicking the space the body should KEEP.
  /** Every MOVE_FIGHTER route the server enumerated to `space` for this mover. */
  const canonicalManeuverPaths = (space: SpaceId): SpaceId[][] =>
    (spaceActions.get(space) ?? []).flatMap((a) =>
      a.type === "MOVE_FIGHTER" && a.fighter === selectedFighter ? [a.path] : []
    );
  /** The walk that currently owns board clicks: an open move prompt's, else the
   *  selected fighter's maneuver. Null when nothing is being stepped. */
  const stepWalk =
    promptForMe && promptGraph && promptStepState
      ? {
          key: promptForMe.promptId,
          graph: promptGraph,
          state: promptStepState,
          canonical: (space: SpaceId) => promptOptionPath(space),
          commitFarJump: true,
          advance: (st: StepState) => setPromptStep({ promptId: promptForMe.promptId, state: st }),
          commit: (st: StepState) => commitPromptStep(st),
        }
      : moveGraph && stepState && selectedFighter
        ? {
            key: selectedFighter,
            graph: moveGraph,
            state: stepState,
            canonical: canonicalManeuverPaths,
            commitFarJump: false,
            advance: (st: StepState) => setStep({ fighter: selectedFighter, state: st }),
            commit: (st: StepState) => commitStep(st),
          }
        : null;
  const resolveStepClick = (space: SpaceId) =>
    stepWalk
      ? applyStepClick(stepWalk.graph, stepWalk.state, space, stepWalk.canonical(space), {
          commitFarJump: stepWalk.commitFarJump,
        })
      : null;
  // The open pose pick, re-derived from the graph rather than cached: nothing about
  // the walk can change while it is open, so the click that raised it still resolves
  // to the same candidates.
  const poseChoiceOptions: PoseChoice[] =
    stepWalk && poseChoice?.key === stepWalk.key
      ? (() => {
          const res = resolveStepClick(poseChoice.space);
          return res?.type === "choosePose" ? res.options : [];
        })()
      : [];
  // Whose body: a card can move the OPPOSING large fighter (Harry Dresden's Ventris
  // Cyclis on King Kong), which is not "your" body (#1731).
  const poseMover = stepWalk ? view.fighters.find((f) => f.id === stepWalk.graph.fighter) : undefined;
  const poseBodyOwner = !poseMover || poseMover.owner === view.you ? "your" : `${poseMover.name}'s`;
  const poseChoiceHint =
    poseChoiceOptions.length > 0
      ? `this move can end with ${poseBodyOwner} body in ${poseChoiceOptions.length} positions — click the gold space it should KEEP`
      : null;

  // Board copy for an open prompt. #658: once a LARGE mover carries a pose graph the
  // move is WALKED, so the old "click the second gold space to finish the move" is
  // gone from the primary flow — it survives only while the two-tap fallback is
  // actually anchored (a far head several poses could end on), and for a graph-less
  // pose prompt (older server, placement/SETUP_TAIL), which still works exactly as
  // it always did.
  const promptBoardHint =
    // A pose pick already has its own line in the dock — don't say it twice.
    poseChoiceHint !== null
      ? null
      : poseIndex.size > 0
        ? activePoseAnchor
          ? "click the second gold space to finish the move"
          : promptGraph
            ? "click a near gold space to step one at a time, or a far one to move straight there"
            : `click a gold space to move (${poseIndex.size} destination${poseIndex.size === 1 ? "" : "s"})`
        : promptSpaceIds.length > 0
          ? `click a gold space on the board (${promptSpaceIds.length} option${promptSpaceIds.length === 1 ? "" : "s"})`
          : promptTargetIds.length > 0
            ? "click a pulsing fighter on the board"
            : null;

  const highlightedSpaces =
    // #658: an open pose pick owns the board outright — only the two (or more)
    // spaces that answer it are lit, so the question can't be misread.
    poseChoiceOptions.length > 0
      ? poseChoiceOptions.map((o) => o.pose.trail)
      : [
          ...(stepHighlights ??
            [...spaceActions.entries()]
              .filter(([, actions]) => matchesFighter(actions, focusFighter).length > 0)
              .map(([space]) => space)),
          // #654: mid-route, the offered destinations give way to the next legal hops.
          ...(promptStepHighlights ?? promptSpaceIds),
          // #658: once the LARGE body is being WALKED the next legal hops are the
          // whole story — the offered destinations (and the old two-tap pose pick,
          // which survives only as the far-click fallback) step aside.
          ...(poseIndex.size > 0 && !promptStepWalking
            ? poseHighlights(poseIndex, activePoseAnchor)
            : []),
        ];
  // While a pose pick is open the mover's own body spaces ARE the answer, so its
  // token must forward clicks to the space beneath (ProBoard only does that for a
  // token that isn't itself a click target) — drop it from the fighter highlights.
  const highlightedFighters = [
    ...attackActions.keys(),
    ...movableFighters,
    ...promptTargetIds,
  ].filter((id) => poseChoiceOptions.length === 0 || id !== stepWalk?.graph.fighter);

  // "Who would move here" cues (issue #320 follow-up). Source = the anchored
  // ambiguous space if a chooser is open, else the pointer-hovered space. For a
  // selected/hover-previewed fighter, narrow to just that fighter; otherwise show
  // every candidate so an ambiguous space reads as ambiguous. Suppressed while a
  // prompt or the stepping graph owns the board (they have their own visuals).
  const moveHintSpace = moveChoice?.space ?? hoveredSpace;
  const moveHint: MoveHint[] =
    moveHintSpace && !promptForMe && !(moveGraph && stepState)
      ? (() => {
          const moveActs = (spaceActions.get(moveHintSpace) ?? []).filter(
            (a): a is Extract<Action, { type: "MOVE_FIGHTER" }> => a.type === "MOVE_FIGHTER"
          );
          const fighterIds = moveChoice
            ? moveChoice.candidates
            : focusFighter
              ? moveActs.filter((a) => a.fighter === focusFighter).map((a) => a.fighter)
              : [...new Set(moveActs.map((a) => a.fighter))];
          return [...new Set(fighterIds)].flatMap((fid) => {
            const from = view.fighters.find((f) => f.id === fid)?.space;
            return from ? [{ fighterId: fid, from, to: moveHintSpace }] : [];
          });
        })()
      : [];

  // Issue #85: say out loud why boost is (or is no longer) available, instead
  // of letting the affordance silently vanish once the fighters have moved.
  const boostHint = maneuverBoostHint(view, legalActions);
  // Why the dashed rings are on the board (engine #535). Only while the mode is
  // armed (the rings only exist then); never states a rule — the server already
  // decided what is offered.
  const relocateHint = relocateMode.armedTarget
    ? `tip: click a dashed space to start the maneuver there`
    : null;

  // Commit the walked effect-move route as ONE prompt answer (issue #654): the
  // option we ended on plus the route actually taken, so `passedThrough` (the
  // "each fighter it moved through" cards) reflects where the player really went.
  // One answer = one prompt window, one log line, one undo unit, and one multi-hop
  // FIGHTER_MOVED for the opponent's tween.
  const commitPromptStep = (state: StepState) => {
    if (!promptForMe || !promptGraph) return;
    const path = stepCommitPath(state);
    const dest = path[path.length - 1];
    // A LARGE walk answers with the DESTINATION POSE's own option id (the two final
    // spaces, whichever end led) — the id the prompt already offered; a NORMAL one
    // answers with the destination space's.
    const pose = previewPose(state);
    const optionId = pose
      ? poseIndex.optionFor(pose.lead, pose.trail)
      : promptUnambiguousSpaces.get(dest);
    if (!optionId || path.length < 2) return; // never answer with a route we can't name
    // A dropped repeat of the answer already in flight (#847) gets no tween.
    if (!respondToPrompt(promptForMe.promptId, optionId, path)) return;
    setPromptStep(null);
    setPoseChoice(null);
    setPendingMove({
      fighterId: promptGraph.fighter,
      path,
      trailPath: stepCommitTrailPath(state),
    });
  };

  // Commit the accumulated incremental-maneuver walk as ONE MOVE_FIGHTER (issue
  // #285): the engine already accepts arbitrary legal paths incl. revisits, so
  // the opponent sees a single multi-hop tween and it's one undo unit. The path
  // is client-constructed — MOVE_FIGHTER is the sanctioned exception to "only
  // send what the server offered".
  const commitStep = (state: StepState) => {
    if (!selectedFighter) return;
    // For a LARGE body this is the LEADING END's route — the engine reads the final
    // pose off its last two entries, so the tail needs no separate answer (#658).
    const path = stepCommitPath(state);
    // A send the hook dropped (a repeat of the move already in flight, #847)
    // gets no tween: nothing went out, so nothing is about to arrive.
    const sent = sendAction({ type: "MOVE_FIGHTER", player: view.you, fighter: selectedFighter, path });
    if (sent && path.length >= 2) {
      setPendingMove({ fighterId: selectedFighter, path, trailPath: stepCommitTrailPath(state) });
    }
    setStep(null);
    setPoseChoice(null);
    setSelectedFighter(null);
  };

  const onSpaceClick = (space: SpaceId) => {
    // Maneuver-ORIGIN relocation (engine #535) answers first ONLY while the dock
    // row armed the mode: it is its own gesture, never a hop — one click sends the
    // server's exact offered action, the figure is PLACED, and the mode disarms.
    // Unarmed the board click is untouched — the step machine, pose picks and move
    // answers below behave exactly as on main, and no relocation is ever sent
    // from a bare board click (review of #748; the pure dispatch is unit-pinned
    // in lib/pro/relocateMode).
    const relocateClick = resolveRelocateBoardClick({
      armed: relocateMode.armedTarget != null,
      space,
      originActions: relocateActions,
    });
    if (relocateClick.kind === "relocate") {
      sendAction(relocateClick.action);
      setStep(null); // any previewed walk is discarded — nothing was sent; the placement supersedes it
      setRelocateArmed(null);
      return;
    }
    if (relocateClick.kind === "ignored") return; // armed: the dashed origins are the only clickable spaces
    // #658: an open snake-step pose pick answers first — the click that raised it
    // could be read two ways, and this one says which body position was meant.
    if (poseChoiceOptions.length > 0 && stepWalk) {
      const picked = poseChoiceOptions.find((o) => o.pose.trail === space);
      setPoseChoice(null);
      if (picked) {
        if (picked.commit) stepWalk.commit(picked.state);
        else stepWalk.advance(picked.state);
        return;
      }
      // Not one of the two answers — the pick is dropped and the click is treated
      // as a fresh one below.
    }
    // Incremental stepping (#285 maneuver, #654 effect move, #658 LARGE bodies) owns
    // the board wherever the server sent a graph: a neighbouring space walks the
    // ghost one hop (nothing sent), a far offered space still answers in ONE click,
    // and only the commit talks to the server. It runs BEFORE the two-tap pose pick
    // so a LARGE body's near click WALKS instead of anchoring — the two-tap survives
    // (below) only as the fallback for a far head that several poses could end on.
    if (stepWalk) {
      const res = resolveStepClick(space);
      if (res?.type === "step") {
        setPoseAnchor(null); // the walk supersedes any half-made two-tap pick
        if (res.commit) stepWalk.commit(res.state);
        else stepWalk.advance(res.state);
        return;
      }
      if (res?.type === "choosePose") {
        setPoseAnchor(null);
        setPoseChoice({ key: stepWalk.key, space });
        return;
      }
      // Mid-route far jumps stay disabled (the client owns no pathfinding, and
      // answering from the origin would silently throw the walked route away): say
      // so rather than teleporting. For a LARGE mover that also has to cover the
      // POSE ends, which the two-tap pick below would otherwise answer with —
      // silently discarding the route walked so far. Everything else falls through:
      // an unofferable space still gets #412's honest feedback below.
      if (
        promptForMe &&
        promptStepWalking &&
        (promptSpaceOptions.has(space) || poseIndex.spaces.has(space))
      ) {
        toast("Step one space at a time, or cancel the route to jump.", {
          id: "pro-step-far",
          icon: "👣",
        });
        return;
      }
      // A maneuver's graph owns its clicks outright — stepped, committed or ignored,
      // it never falls through to the one-click commit at the bottom.
      if (!promptForMe) return;
    }
    // Two-space (LARGE fighter) move choice owns the board when present: a
    // uniquely-completing space commits at once, an ambiguous one anchors and
    // lights up its partners, and re-tapping the anchor cancels (issue #132).
    if (promptForMe && poseIndex.size > 0) {
      const click = resolvePoseClick(poseIndex, activePoseAnchor, space);
      if (click.type === "commit") {
        respondToPrompt(promptForMe.promptId, click.optionId);
        setPoseAnchor(null);
        setSelectedFighter(null);
        return;
      }
      if (click.type === "anchor") {
        setPoseAnchor({ promptId: promptForMe.promptId, space: click.space });
        return;
      }
      if (click.type === "cancel") {
        setPoseAnchor(null);
        return;
      }
      // "ignore" — not a pose space; fall through to the generic handling below.
    }
    // an open prompt owns the board — answer it first
    const promptOption = promptForMe ? promptUnambiguousSpaces.get(space) : undefined;
    if (promptForMe && promptOption) {
      respondToPrompt(promptForMe.promptId, promptOption);
      setSelectedFighter(null);
      return;
    }
    // …unless several offered objects share this space (protocol v26 — two corpses,
    // or a corpse and a totem). A click can't say WHICH, and picking one silently
    // would be a guess, so send the player to the labelled panel buttons.
    const ambiguous = promptForMe ? (promptSpaceOptions.get(space)?.length ?? 0) : 0;
    if (promptForMe && ambiguous > 1) {
      toast(`${ambiguous} objects on this space — pick one in the panel`, {
        id: "pro-object-ambiguous",
        icon: "🪦",
      });
      return;
    }
    // issue #412: tapping a visible-but-unofferable space during a move prompt
    // used to be a SILENT no-op (which read as "the game won't let me" — see
    // issue #326's LARGE King Kong vs. the Hut portal). Give lightweight, honest
    // feedback instead. Offered spaces already returned above; placement/token
    // CHOOSE_SPACE prompts return null here and fall through unchanged.
    if (promptForMe?.kind === "CHOOSE_SPACE") {
      const feedback = unofferableMoveFeedback({
        prompt: promptForMe,
        space,
        offeredSpaces: new Set([...promptSpaceOptions.keys(), ...poseIndex.spaces]),
        largeMover: poseIndex.size > 0,
        spaceRegion: view.map.spaces.find((s) => s.id === space)?.region ?? null,
      });
      if (feedback) {
        toast(feedback, { id: "pro-move-unreachable", icon: "🚫" });
        return;
      }
    }
    // Re-tapping the already-anchored ambiguous space cancels the chooser.
    if (moveChoice?.space === space) {
      setMoveChoice(null);
      return;
    }
    // Kill the silent first-pick: a space reachable by MORE THAN ONE of your
    // fighters (and none pre-selected) must not auto-move whichever the server
    // enumerated first. Anchor here and let the next fighter click decide — this
    // also makes the ambiguity resolvable on touch (tap space, then tap fighter).
    const res = resolveSpaceMove(spaceActions.get(space) ?? [], selectedFighter);
    if (res.kind === "none") {
      setMoveChoice(null);
      return;
    }
    if (res.kind === "choose") {
      setMoveChoice({ space, candidates: res.candidates });
      return;
    }
    setMoveChoice(null);
    commitMoveOrAction(res.action, space);
    setSelectedFighter(null);
  };
  // Send one resolved board action; if it's a MOVE_FIGHTER, start the tween from
  // the fighter's real space (the server path may omit it as path[0]). No tween
  // for a send the hook dropped (#847) — a phantom one would only clear via
  // usePendingMoveTimeout, not because the fighter arrived.
  const commitMoveOrAction = (action: Action, _space: SpaceId) => {
    if (!sendAction(action)) return;
    if (action.type === "MOVE_FIGHTER") {
      const origin = view.fighters.find((f) => f.id === action.fighter)?.space;
      const fullPath = origin && action.path[0] !== origin ? [origin, ...action.path] : action.path;
      if (fullPath.length >= 2) setPendingMove({ fighterId: action.fighter, path: fullPath });
    }
  };
  // Resolve an open ambiguous-move chooser by picking the fighter: find that
  // fighter's MOVE_FIGHTER to the anchored space and commit it.
  const resolveMoveChoice = (fighter: FighterId): boolean => {
    if (!moveChoice || !moveChoice.candidates.includes(fighter)) return false;
    const action = (spaceActions.get(moveChoice.space) ?? []).find(
      (a): a is Extract<Action, { type: "MOVE_FIGHTER" }> =>
        a.type === "MOVE_FIGHTER" && a.fighter === fighter
    );
    setMoveChoice(null);
    if (!action) return false;
    commitMoveOrAction(action, moveChoice.space);
    setSelectedFighter(null);
    return true;
  };
  const onFighterClick = (id: FighterId) => {
    if (promptForMe && promptTargetIds.includes(id)) {
      respondToPrompt(promptForMe.promptId, id);
      setSelectedFighter(null);
      return;
    }
    // An open ambiguous-move chooser: clicking one of its candidate fighters
    // commits THAT fighter's move to the anchored space (touch path). A click on
    // any other fighter cancels the chooser and proceeds normally.
    if (moveChoice) {
      if (resolveMoveChoice(id)) return;
      setMoveChoice(null);
    }
    const attack = attackActions.get(id);
    if (attack) {
      // A dropped repeat of the in-flight attack (#847) leaves the selection
      // and any previewed walk exactly as they were: nothing new was sent.
      if (sendAction(attack)) {
        setSelectedFighter(null);
        setStep(null);
      }
    } else if (movableFighters.has(id)) {
      // Stepping (issue #285): the selected fighter's token stays at its ORIGIN
      // while the ghost previews elsewhere, so clicking it steps BACK one hop
      // toward origin when that's legal (keeps back-and-forth reachable). If it
      // isn't an adjacent step, fall through to toggling the selection.
      // A LARGE body has no step-back: the lead may never re-enter the trail's space
      // (it would pass through itself), so its own token just toggles the selection.
      if (moveGraph && stepState && !largeStepping && id === selectedFighter && !isStepFresh(stepState)) {
        const res = applyStepClick(moveGraph, stepState, stepState.origin, null);
        if (res.type === "step") {
          if (res.commit) commitStep(res.state);
          else setStep({ fighter: id, state: res.state });
          return;
        }
      }
      setSelectedFighter((cur) => (cur === id ? null : id));
      setStep(null); // selecting/deselecting always starts a fresh preview
      setPoseChoice(null);
    }
  };

  // Battlefield items (v17) — ALL presentation. Item labels come from the static
  // map.items; token PRESENCE and attach eligibility come from the server (view.
  // itemTokens + the offered attachItem commit variants). We never re-derive item
  // legality — the badge/label/attach control only surface what the server sent.
  const itemDefById = new Map((view.map.items ?? []).map((it) => [it.id, it]));
  // Open information (p2p #731): the dock's "Use <label> — <effect>" row reads
  // the whole item def off the same live token map the badge does.
  const liveItemForSpace = (space: SpaceId): ProMapItem | undefined => {
    const id = view.itemTokens?.[space];
    return id ? itemDefById.get(id) : undefined;
  };
  // The COMBAT item the viewer may attach on THIS commit: the one on the committing
  // fighter's space (the attacker if we're attacking, else the target we're
  // defending). Combat-kind only; its label + value drive the attach menu entry.
  const attachItemContext: AttachItem | undefined = (() => {
    const c = view.combat;
    if (!c) return undefined;
    const fighterId =
      c.attackerPlayer === view.you ? c.attacker : c.defenderPlayer === view.you ? c.target : null;
    if (!fighterId) return undefined;
    const space = view.fighters.find((f) => f.id === fighterId)?.space;
    const id = space ? view.itemTokens?.[space] : undefined;
    const def = id ? itemDefById.get(id) : undefined;
    return def && def.kind === "combat" ? { label: def.label, value: def.value ?? 0 } : undefined;
  })();

  // Hand affordances: a card is playable iff a server-offered action carries
  // its instance id (pure logic in lib/pro/actionDock — seat-agnostic, so a
  // multiplayer BOOST_MOVE from p3 renders and sends exactly like a duel seat).
  // …plus, for a prompt that offers cards in your hand, a "Choose" that answers
  // it (#1738): the phone's hand drawer opens over such a prompt, and its cards
  // must answer it rather than ignore the tap.
  const actionsForCard = (instance: CardInstanceId) => [
    ...cardAffordances(legalActions, instance, attachItemContext),
    ...promptCardAffordances(promptForMe, view.you, promptCardOptions, instance),
  ];

  // Playing from the mobile hand drawer closes it (direction B): the card is
  // gone from the hand and whatever the play triggers — a prompt, a combat —
  // wants the screen. Desktop's fan has no drawer, so this is just `sendAction`
  // there.
  const playFromHand = (action: Action) => {
    // Only a send that really went out closes the drawer (#847): a dropped
    // repeat of the play already in flight would otherwise shut it for nothing.
    if (sendAction(action)) setHandOpen(false);
  };

  // …and it opens itself when the decision on the table is about a card in YOUR
  // hand — a prompt whose own options name hand instances. Deliberately NOT
  // "any hand card is playable while a prompt is open": a CHOOSE SPACE prompt
  // leaves the hand playable too, and opening the drawer over the board for it
  // is exactly the wrong move. Never during the mulligan, which puts the
  // opening hand on screen itself.
  // Not in the tabletop HUD, whose drawer would cover the question (#874).
  const handDecision = handDecisionKeyFor({
    shell: mobile ? (hud ? "hud" : rail ? "rail" : "portrait") : false,
    promptId: prompt?.promptId ?? null,
    mulligan: !!mulliganPrompt,
    optionInstances: promptCardOptions.map((o) => o.instance),
    hand: view.self.hand,
  });


  // The HUD's data, built once and worn by whichever arrangement is mounted
  // (issue #708): the desktop plates + chip cluster, or the mobile match strip,
  // whose seat sheets render the very same SeatPlate.
  const hudProps: ProHudProps = {
    view,
    status,
    // A tournament room's code stays private: no "Copy join link — room X"
    // chip or menu item; its seats are reserved.
    roomId: tournament.tagged ? null : roomId,
    seatPresence,
    turnTimer,
    turnTimerSeconds: roomInfo?.turnTimerSeconds,
    resolveCard,
    resolveHero,
    resolveRuleCards,
    labelFor: (c) => cardLabel(view.catalog, c),
    soundOn,
    visualFxOn: visualOn,
    onToggleSound: toggleSound,
    onToggleVisualFx: toggleVisual,
    opponentCosmeticsHidden: hideCosmetics,
    // Only offered once an opponent has actually published something —
    // otherwise it is a chip that visibly does nothing in every guest
    // game, which is most of them.
    onToggleOpponentCosmetics: cosmetics.hasOpponentCosmetics ? toggleHideCosmetics : undefined,
    slowModeOn: slowMode,
    onToggleSlowMode: toggleSlowMode,
    slowModeHolding: !!slowModeHeld,
    pace,
    onCyclePace: cyclePace,
    boardView,
    onToggleBoardView: toggleBoardView,
    boardViewLockedHint: boardViewLockedHint(mode),
    figureStyle: boardView === "table" && figureStyles.length > 0 ? figureStyle : undefined,
    figureStyles: boardView === "table" ? figureStyles : undefined,
    onChooseFigureStyle: boardView === "table" && figureStyles.length > 0 ? chooseFigureStyle : undefined,
    // Zone discs (#1395): a tabletop-only control, like the figure style.
    zoneDiscs: boardView === "table" ? zoneDiscs : undefined,
    onToggleZoneDiscs: boardView === "table" ? toggleZoneDiscs : undefined,
    // The credit for the miniature each seat's hero stands as on the table.
    figureCreditFor: boardView === "table" ? (seat: string) => pieceCredit(heroPiece(seat)) : undefined,
    turnReminderOn,
    onToggleTurnReminder: toggleTurnReminder,
    onReportBug: () => setReportBugOpen(true),
  };

  // Face-down combat slots show the committing player's deck cardback (#735),
  // resolved from the SAME combat the panel renders — the frozen hold snapshot
  // during a strike linger, the live combat otherwise — so the back matches the
  // cards actually on the table.
  const panelC = visualOn ? panelCombat : view.combat;
  const cardbackFor = (pid: PlayerId | undefined): string | undefined => {
    const heroId = pid ? viewHeroIdOf(view, pid) : null;
    return heroId ? heroDeckMeta(heroId)?.cardbackUrl : undefined;
  };
  // The decision dock/sheet, built once and placed by the arrangement: fixed
  // at the right edge on desktop, or inside the mobile bottom container
  // (portrait) / rail (landscape) further down (issue #708).
  const sheetCombat = visualOn ? panelCombat : view.combat;
  // Once the combat is decided and its strike beat has played, its result is a
  // one-liner and the phone sheet lets go of the board (mobile polish).
  const combatSummary =
    sheetCombat?.outcome && !strike ? combatOutcomeBannerText(sheetCombat.outcome, sheetCombat.attackDamageDealt) : null;
  // The hand fan peek stands over the bottom of any portrait sheet or pick bar
  // (mobile step 3 + polish) — over the combat card picker, the action tiles,
  // the confirm buttons. Hide it while one is up; a hand prompt brings it back.
  const handPeekHidden = mobile && !rail && mobileSheetShown && !handOpen && !handDecision;
  // The rail's card picker already shows the cards in question as faces; the
  // hand strip under it would only squeeze the picker below the fold. The same
  // goes for a prompt asking this seat (#1738): on a 390px-tall landscape phone
  // the strip left room for about one of SOULFIRE's four options. A prompt that
  // offers hand cards shows them as faces in its own panel.
  const railPickerOpen =
    mobile && rail && (cardChoiceGroups(dockActionRows.map((r) => r.action)).length > 0 || !!promptForMe);

  // The board's data, built once and worn by whichever presentation is mounted
  // (tabletop board view phase 1): the flat board or the tabletop one. Kept as
  // one object so the two stay wired identically — a prop added here reaches
  // both without hunting down two call sites.
  const boardProps: ProBoardProps = {
    map: view.map,
    fighters: boardFighters,
    tokens: view.tokens,
    highlightedSpaces: [...new Set(highlightedSpaces)],
    relocateSpaces,
    relocateArmed: relocateMode.armedTarget != null,
    highlightedFighters: [...new Set(highlightedFighters)],
    focusFighters: mobile && !rail && sheetCombat && !combatSummary ? [sheetCombat.attacker, sheetCombat.target] : undefined,
    selectedFighter,
    attack: view.combat ? { attacker: view.combat.attacker, target: view.combat.target } : null,
    defenderStepIn: boardDefenderStepIn,
    attackerStepIn: boardAttackerStepIn,
    friendlyOwners,
    fighterBadges: attackerBadge,
    extendedReachTargets: [...extendedReachTargets],
    boughtRangeTargets,
    fighterTokenArt,
    fighterTokenBadge: (f) => ownerTokenState[f.owner]?.badge ?? null,
    fighterTokenRim,
    boardObjectArt,
    boardObjectOriginName,
    fx: boardFx,
    pendingMove: pendingMove ?? incomingMove,
    swaps: positionSwaps,
    // #654: the effect-move ghost rides the same preview channel as the
    // maneuver one — only one of the two can be live at a time (a prompt
    // owns the board while it is open).
    previewMove: previewMove ?? promptPreviewMove,
    onPendingMoveSettled: () => {
      setPendingMove(null);
      clearIncoming();
    },
    closedRegions: view.closedRegions,
    itemTokens: view.itemTokens,
    onSpaceClick,
    onFighterClick,
    onSpaceHover: setHoveredSpace,
    onFighterHover: setHoveredFighter,
    moveHint,
    imgMaxH: zoomMapOn ? undefined : "calc(100svh - 16rem)",
    zoomable: zoomMapOn,
    // Portrait phones only (issue #708): stand the landscape map on end so it
    // uses the screen's long axis. Landscape is already the map's own
    // orientation, and desktop never rotates.
    rotated: mode === "portrait",
    fitInset: boardFitInset,
    tokenLife: tokenLifeOn ? tokenGestures : null,
    fighterEls: fighterElsRef,
  };

  const dockEl = (
    <ProDock
      view={view}
      batchEvents={snapshot?.events}
      myTurn={myTurn}
      activeTurnLabel={activeTurnLabel}
      disconnectedLabel={disconnectedLabel}
      stepping={
        previewMove
          ? {
              fighterName: selectedFighter?.split("/")[1] ?? "",
              movesLeft: stepMovesLeft,
              canEnd: stepCanEnd,
              instanceKey: `${selectedFighter}@${selectedOrigin}`,
              onEnd: () => stepState && commitStep(stepState),
              onCancel: () => {
                setStep(null);
                setPoseChoice(null);
              },
            }
          : // Effect-move stepping (#654) reuses the very same controls; only the
            // commit wording changes ("Commit here" answers the prompt, it doesn't
            // end a maneuver), and Cancel drops the local route with nothing sent.
            promptPreviewMove && promptStepState
            ? {
                fighterName: badgedName(promptPreviewMove.fighterId),
                movesLeft: promptStepRemaining,
                canEnd: promptStepCanCommit,
                commitLabel: "Commit here",
                onEnd: () => commitPromptStep(promptStepState),
                onCancel: () => {
                  setPromptStep(null);
                  setPoseChoice(null);
                },
              }
            : null
      }
      moveChoiceNames={moveChoice ? moveChoice.candidates.map((id) => badgedName(id)) : null}
      poseChoiceHint={poseChoiceHint}
      selectedFighterName={selectedFighter ? selectedFighter.split("/")[1] : null}
      stepwiseMoves={!!moveGraph}
      highlightedCount={highlightedSpaces.length}
      attackTargetCount={attackActions.size}
      boostHint={boostHint}
      relocateHint={relocateHint}
      relocateArmRows={relocateMode.rows.map((r) => ({
        label: r.label,
        armed: r.armed,
        // Arming SELECTS (#764): the dashed origins are drawn for the armed
        // fighter, so the selection must follow the row or the board would show
        // someone else's affordances underneath them. A previewed walk / open
        // pose pick belongs to the old selection and is dropped. Disarming
        // leaves the selection alone — the player is now looking at that
        // fighter's ordinary moves.
        onToggle: () => {
          if (r.armed) {
            setRelocateArmed(null);
            return;
          }
          setRelocateArmed(r.fighter);
          setSelectedFighter(r.fighter);
          setStep(null);
          setPoseChoice(null);
        },
      }))}
      combatPanel={
        /* Strike beat (#381): while a combat that resolved+ended in one batch
           lingers, keep rendering the panel from the frozen snapshot so the
           slam can play — including OVER a freshly committed next combat while
           the hold lasts (#602). Visual-fx off ⇒ no linger, no hold, no strike
           (outcome still lives in the activity log); the panel just renders the
           live combat and unmounts as before. */
        (visualOn ? panelCombat : view.combat) ? (
          <CombatPanel
            combat={(visualOn ? panelCombat : view.combat)!}
            catalog={view.catalog}
            resolveCard={resolveCard}
            you={view.you}
            selfCommitted={view.self.committedCard}
            attackerCardbackUrl={cardbackFor(panelC?.attackerPlayer)}
            defenderCardbackUrl={cardbackFor(panelC?.defenderPlayer)}
            strike={visualOn ? strike : null}
            valueFx={visualOn && !reducedMotion ? combatValueFx : undefined}
            clashRef={clashRef}
            chain={combatChain}
            subAttackName={combatSubAttackName}
            effectAttack={combatEffectAttack}
            defenderCallout={combatDefenderTag}
            attackerCallout={attackerSwapCopy}
            compact={mobile && !rail}
            collapsed={!!promptMultiPick}
            fighterName={nameOf}
            factor={paceScale}
          />
        ) : null
      }
      promptPanel={
        prompt && !mulliganPrompt ? (
          <PromptPanel
            prompt={prompt}
            you={view.you}
            onRespond={respondToPrompt}
            buttonOptions={promptButtonOptions}
            // While the portrait hand drawer is open for this prompt, the offered
            // hand cards are answered from the drawer itself (#1738), so the sheet
            // above it drops their faces and keeps the rest of the question. Only
            // in portrait: a phone turned to the rail keeps `handOpen` but has no
            // drawer, and the faces must stay.
            cardOptions={[
              ...(mobile && !rail && handOpen && handDecision
                ? promptCardOptions.filter((o) => !view.self.hand.includes(o.instance))
                : promptCardOptions),
              ...promptRevealCardOptions,
            ]}
            multiPick={promptMultiPick}
            multiPickHeading={promptMultiPickHeading}
            boardHint={promptBoardHint && mobile ? touchCopy(promptBoardHint) : promptBoardHint}
            budgetLine={promptBudgetLine}
            noteLine={promptNoteLine}
            previewInstance={promptCardInstance}
            drawnCard={ringsPlacement}
            sourceInstance={sourceCardInstance}
            // The engine opens the sidekick choice from a `hero:<player>` scope, which
            // would print "<hero>'s ability" under it — it is a setup step, not an
            // ability (issue #1717), so the attribution line is dropped for both seats.
            sourceLabel={sidekickChoice ? null : sourceLabel}
            resolveCard={resolveCard}
            catalog={view.catalog}
            title={sidekickChoice ? "SIDEKICK" : null}
            headline={sidekickChoice ? sidekickChoiceHeadline(sidekickChoice, view.you, sidekickSeat) : null}
            optionCaptions={sidekickOptionCaptions}
            waitingText={sidekickChoice ? null : undefined}
            // Phones always; desktop while a combat panel shares the dock with
            // it, where the full-size source card pushed an AFTER prompt's last
            // option ("Stay") under the dock's fold at 1440x900 (#1738).
            compact={mobile || !!(visualOn ? panelCombat : view.combat)}
          />
        ) : null
      }
      hasPrompt={!!prompt}
      rows={dockActionRows}
      soleAction={sole}
      describe={(a) =>
        describeAction(view.catalog, a, { nameOf, attackerBadge, itemForSpace: liveItemForSpace, attachItem: attachItemContext })
      }
      isExtendedReach={isExtendedReach}
      rangePurchaseChip={rangePurchaseChip}
      fighterFace={fighterFace}
      attackerBadge={attackerBadge}
      onAction={sendAction}
      legalActionCount={legalActions.length}
      iAmSpectating={iAmSpectating}
      iForfeited={iForfeited}
      multiplayerView={multiplayerView}
      // A tournament game never rematches (the engine refuses it, v37): the
      // next game of the match is a new ticket from the match page.
      rematchHref={tournament.at ? null : rematchHref}
      rematchNegotiation={tournament.at ? null : rematchNegotiation}
      endAction={tournament.endAction}
      endNote={tournament.endNote(view, multiplayerView)}
      replayHref={replayBundle ? `/pro/replays?open=${replayId(replayBundle)}` : null}
      onCopyShareLink={
        replayBundle && accountStatus === "signed-in" ? () => void copyReplayShareLink() : undefined
      }
      shareLinkBusy={sharingReplay}
      postGame={{
        endReason: gameEndReason,
        heroNameOf: (heroId) => heroNameOf(heroes, heroId),
        bots: roomInfo?.bots ?? null,
        accountStatus,
        username: accountState.account?.username ?? null,
        earned,
        stats: gameStats,
        clockMs,
        firstPlayer,
        xpMultiplier: roomInfo?.xpMultiplier ?? null,
        nextUp,
      }}
      undoPending={undoPending}
      onUndo={requestUndo}
      canForfeit={canForfeit}
      onForfeit={() => setForfeitOpen(true)}
      mobile={mobile ? (hud ? "hud" : rail ? "rail" : "portrait") : false}
      mobileHandOpen={handOpen}
      mobileSheetRef={mobileSheetRef}
      onMobileSheetShown={setMobileSheetShown}
      boardPickHint={prompt && !mulliganPrompt && promptBoardHint ? (mobile ? touchCopy(promptBoardHint) : promptBoardHint) : null}
      mobileHandPeekHidden={handPeekHidden}
      combatSummary={mobile ? combatSummary : null}
      renderCard={(card) => (
        <CardFace card={resolveCard(card)} fallback={cardLabel(view.catalog, card)} touchPeekOnly />
      )}
      abilityCard={resolveCard}
    />
  );

  return (
    <ProErrorBoundary
      roomId={roomId}
      seat={view.you}
      stateHash={stateHash(view)}
      onLeave={() => {
        // Escape hatch when re-render keeps failing: back to a clean lobby. The
        // reconnect token stays in localStorage, so this room is still resumable.
        if (typeof window !== "undefined") window.location.href = "/pro/game";
      }}
    >
    <CardPreviewProvider>
    {tournament.strip(view, multiplayerView)}
    <Box h="calc(100svh - var(--match-banner-h, 0px))" overflow="hidden" bg={TABLE_BG} position="relative">
      {/* Playtesting a custom board (this player created it): a near-invisible
          link to submit it to unbrewed. Covers the AI case, where the pre-game
          waiting screen — which also offers this — is never shown. */}
      {mapSubmit && (
        <Link
          as="button"
          onClick={() => setSubmitMapOpen(true)}
          bg="transparent"
          position="fixed"
          top="0.5rem"
          left="50%"
          transform="translateX(-50%)"
          zIndex={150}
          fontFamily="SpaceGrotesk"
          fontSize="0.65rem"
          letterSpacing="0.06em"
          opacity={0.4}
          _hover={{ opacity: 1, color: "brand.accent" }}
          display="inline-flex"
          alignItems="center"
          gap="0.3rem"
        >
          submit this map to unbrewed <TbExternalLink size="0.7rem" />
        </Link>
      )}
      {mapSubmit && (
        <SubmitMapDialog
          isOpen={submitMapOpen}
          onClose={() => setSubmitMapOpen(false)}
          map={mapSubmit.map}
          json={mapSubmit.json}
        />
      )}

      {/* Board stage. With zoom on (the default) the board fills this box edge
          to edge and the fixed HUD/hand/dock float over it — the board's own
          fit transform, not padding, is what keeps the field clear of them, so
          a drag can carry it under the overlays. Flag off = the old boxed
          board, centered inside padding reserved for those same overlays. */}
      <Flex
        h="100%"
        alignItems={zoomMapOn ? "stretch" : "center"}
        justifyContent="center"
        p={zoomMapOn ? 0 : "1rem"}
        pt={zoomMapOn ? 0 : "7.5rem"}
        pb={zoomMapOn ? 0 : "8.5rem"}
        pr={zoomMapOn ? 0 : { base: "1rem", lg: "20rem" }}
      >
        {/* One prop object feeds whichever board component is mounted (tabletop
            board view phase 1) — same game, same socket, same handlers; only
            the presentation differs. See lib/pro/boardView.ts. */}
        {boardView === "table" && TableBoard ? (
          <TableBoard
            {...boardProps}
            fighterFigure={(f) => (f.kind === "HERO" ? heroPiece(f.owner).figure : null)}
            fighterMini3d={(f) => (f.kind === "HERO" ? heroPiece(f.owner).mini3d : null)}
            resetViewSpot={hud ? HUD_RESET_VIEW_SPOT : undefined}
            fighterStrike={tableStrike}
            zoneDiscs={zoneDiscs}
          />
        ) : (
          <ProBoard {...boardProps} />
        )}
      </Flex>

      {/* red vignette flash when your hero takes damage (useGameFx) */}
      {visualOn && hurtKey > 0 && (
        <Box
          key={hurtKey}
          position="fixed"
          inset="0"
          zIndex={200}
          pointerEvents="none"
          bg="radial-gradient(ellipse at center, transparent 55%, rgba(192, 57, 43, 0.5) 100%)"
          animation={`${hurtVignette} 0.7s ease-out both`}
        />
      )}

      {/* damage arcs (issue #382): fixed-position projectiles from the panel clash
          point to the defender's token. Endpoints captured at launch by useGameFx;
          absent when visual-fx is off (arcs is never populated in that case). */}
      {visualOn && <DamageArcLayer arcs={arcs} />}

      {/* combat callouts: turn banner / DEFEND! pulse / scheme reveal / effect
          ribbon (issues #162, #380; empty on a pre-v10 server). Gated on the
          pro-visual-fx toggle per the battle-sequence epic's shared constraint;
          the hook still advances its prevViewRef while off, so flipping the
          toggle mid-combat diffs cleanly with no backlog burst. */}
      {visualOn &&
        combatCallouts.map((item) => (
          <CombatCalloutOverlay key={item.key} item={item} view={view} resolveCard={resolveCard} />
        ))}

      {/* Turn reminder's foreground cue (player request: nudge someone who
          forgot it's their move) — a small, repeatable pulse, deliberately NOT
          gated on pro-visual-fx like the callouts above: it is the on-screen
          half of a three-channel nudge (vibration/sound/title carry the rest),
          not decorative juice, so turning visual-fx off must not silence it
          too. Its own dedicated toggle (turnReminderOn) is what turns it off. */}
      <TurnReminderCue pulse={turnReminderPulse} />

      {/* floating player plates + room/connection chips (sandbox HUD DNA);
          report-bug chip (issue #125/#138) shares this row so it doesn't
          overlap the invite/connection chips — beta badge distinguishes it
          from the activity-log icon (#87); both open the same ReportBugDialog. */}
      {/* Top-of-screen HUD. Desktop keeps the floating plates + chip cluster;
          a phone gets the one-line match strip, whose seat chips open the same
          SeatPlate as a sheet (issue #708). Gated on the layout EFFECT, not a
          per-element media query, so the static export's first paint is the
          desktop one and hydration stays quiet. */}
      {mobile ? (
        <ProMobileHud
          {...hudProps}
          layoutMode={mode}
          chipsRef={mobileChipsRef}
          hud={hud}
          portraitFor={(seat) => {
            const hero = view.fighters.find((f) => f.owner === seat && f.kind === "HERO");
            return hero ? fighterTokenArt(hero) : null;
          }}
        />
      ) : (
        <ProHud {...hudProps} overlayRef={setHudOverlayEl} />
      )}

      {/* Slow mode (issue #703): one opponent action at a time, held until the
          player clicks OK. Renders nothing at all when the socket isn't holding —
          which is always, with the toggle off. */}
      <ActionSpotlight
        batch={slowModeHeld && spotlight?.for === slowModeHeld ? spotlight.batch : null}
        pending={slowModePending}
        resolveCard={resolveCard}
        labelFor={(c) => cardLabel(view.catalog, c)}
        onAdvance={advanceSlowMode}
        onSkipAll={skipSlowMode}
      />

      {/* Floating decision dock — turn state, combat, prompts, actions. Owns
          its own drag/collapse/persistence (issue #451); the two big inline
          panels ride in as slots so they can stay in this file. */}
      {!mobile && dockEl}


      {/* concede confirmation (issue #140) — sends FORFEIT on confirm. In
          multiplayer this resigns your seat (you may keep spectating), so the
          dialog copy adapts; `iForfeited` lets the spectator panel say so. */}
      <ForfeitDialog
        isOpen={forfeitOpen}
        onClose={() => setForfeitOpen(false)}
        multiplayer={multiplayerView}
        signedIn={accountStatus === "signed-in"}
        onConfirm={() => {
          setIForfeited(true);
          sendAction({ type: "FORFEIT", player: view.you });
        }}
      />

      {/* undo accept/reject prompt (issue #154) — shown to the opponent of the
          requester; the server pushed the list of actions to be rewound. */}
      <UndoRequestDialog
        isOpen={!!incomingUndo}
        you={view.you}
        actions={incomingUndo?.rewindActions ?? []}
        onAccept={() => respondToUndo(true)}
        onReject={() => respondToUndo(false)}
      />

      {/* opening-hand mulligan (issue #622) — keep or redraw the five cards you
          were dealt. Open for the WHOLE window (including while the opponent is
          the one being asked) so the hand stays on screen and the waiting state
          is honest; it never shows the opponent's answer, which arrives in the
          log once the engine closes the window. */}
      <MulliganDialog
        isOpen={!!mulliganPrompt}
        hand={view.self.hand}
        resolveCard={resolveCard}
        labelFor={(c) => cardLabel(view.catalog, c)}
        options={mulliganAwaitsMe ? (mulliganPrompt?.options ?? []) : []}
        awaitingYou={mulliganAwaitsMe}
        decided={mulliganAnswer?.choice ?? null}
        multiplayer={multiplayerView}
        timer={
          // Same gate the HUD plate uses for this seat's bar — the modal hides
          // that bar, so the clock rides along inside it while you decide.
          mulliganAwaitsMe && turnTimer?.player === view.you && turnTimer.deadline != null && roomInfo?.turnTimerSeconds
            ? { deadline: turnTimer.deadline, totalSeconds: roomInfo.turnTimerSeconds }
            : null
        }
        onChoose={(optionId) => {
          if (!mulliganPrompt) return;
          const option = mulliganPrompt.options.find((o) => o.id === optionId) ?? null;
          setMulliganAnswer({
            promptId: mulliganPrompt.promptId,
            choice: option ? mulliganChoiceOf(option) : null,
          });
          respondToPrompt(mulliganPrompt.promptId, optionId);
        }}
      />

      {/* activity feed — bottom-left parchment panel on desktop; on mobile the
          same panel as a sheet the match strip's log button opens (#708). */}
      <ProDiscardsSheet
        isOpen={discardsOpen}
        onClose={() => setDiscardsOpen(false)}
        seats={view.players.map((seat) => ({
          id: seat.id,
          name: view.fighters.find((f) => f.owner === seat.id && f.kind === "HERO")?.name ?? seat.id.toUpperCase(),
          discard: seat.discard,
          you: seat.id === view.you,
        }))}
        resolveCard={resolveCard}
        labelFor={(c) => cardLabel(view.catalog, c)}
      />

      {revealedHand && !hideBriefReveal && (
        <RevealedHandPanel
          // a newer reveal starts expanded, whatever the last one was collapsed to
          key={`${revealedHand.owner}:${revealedHand.turn}:${revealedHand.cards.join(",")}`}
          revealed={revealedHand}
          top={!mobile && hudBottom > 0 ? hudBottom + REVEALED_PANEL_GAP_PX : undefined}
          heroName={
            view.fighters.find((f) => f.owner === revealedHand.owner && f.kind === "HERO")?.name ??
            seatLabel(view, revealedHand.owner)
          }
          resolveCard={resolveCard}
          labelFor={(c) => cardLabel(view.catalog, c)}
        />
      )}

      <ProLog
        entries={logEntries}
        resolveCard={resolveCard}
        labelFor={(c) => cardLabel(view.catalog, c)}
        onReportBug={() => setReportBugOpen(true)}
        mobile={mobile}
        isOpen={logOpen}
        onClose={() => setLogOpen(false)}
      />

      {/* prefilled-GitHub-issue bug report with auto-captured game context (#87) */}
      <ReportBugDialog
        isOpen={reportBugOpen}
        onClose={() => setReportBugOpen(false)}
        view={view}
        roomId={roomId}
        entries={logEntries}
      />

      {/* hand — docked fan over the bottom edge, sandbox style */}
      {!mobile && !isGameOver(view) && (
        <Flex data-testid="pro-hand-dock" position="fixed" bottom="-0.75rem" left="0" right="0" justifyContent="center" zIndex={160} pointerEvents="none">
          <Box pointerEvents="auto">
            <ProHand
              hand={view.self.hand}
              resolveCard={resolveCard}
              labelFor={(c) => cardLabel(view.catalog, c)}
              actionsFor={actionsForCard}
              onAction={sendAction}
            />
          </Box>
        </Flex>
      )}

      {/* Mobile chrome (issue #708, direction B). Nothing here is a band the
          board has to make room for: the pill row floats, the hand is a
          fan-peek until it is tapped, and the log/overflow buttons sit in the
          bottom corners. Portrait stacks them over the board's bottom edge;
          landscape stands the decision stack + hand up as a right rail so the
          board keeps everything to the left of it. */}
      {mobile && !rail && (
        <Flex
          ref={mobileControlsRef}
          data-testid="pro-mobile-controls"
          position="fixed"
          left={0}
          right={0}
          bottom={0}
          zIndex={160}
          direction="column"
          gap="0.5rem"
          pb="0.75rem"
          pointerEvents="none"
          sx={{
            paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))",
            paddingLeft: "env(safe-area-inset-left, 0px)",
            paddingRight: "env(safe-area-inset-right, 0px)",
          }}
        >
          {dockEl}
          {/* Above the decision sheet inside this container, so the log, the
              hand and the overflow menu stay reachable while a prompt holds
              the sheet open. */}
          <Flex
            position="relative"
            zIndex={3}
            alignItems="flex-end"
            justifyContent="space-between"
            gap="0.5rem"
            px="0.6rem"
          >
            <Flex
              {...MOBILE_BTN}
              as="button"
              aria-label="Activity log"
              pointerEvents="auto"
              onClick={() => setLogOpen(true)}
            >
              <TbList size="1rem" /> Log
            </Flex>
            <Flex
              {...MOBILE_BTN}
              as="button"
              aria-label="Discard piles"
              pointerEvents="auto"
              onClick={() => setDiscardsOpen(true)}
            >
              <TbCards size="1rem" /> Played
            </Flex>
            <HandDecisionWatcher promptKey={handDecision} onOpen={() => setHandOpen(true)} />
            {!handPeekHidden && (
              <ProMobileHand
                hand={view.self.hand}
                resolveCard={resolveCard}
                labelFor={(c) => cardLabel(view.catalog, c)}
                actionsFor={actionsForCard}
                onAction={playFromHand}
                deckCount={view.self.deckCount}
                discardCount={view.self.discard.length}
                isOpen={handOpen}
                onOpen={() => setHandOpen(true)}
                onClose={() => setHandOpen(false)}
              />
            )}
            <Box pointerEvents="auto">
              <ProMobileMenu {...hudProps} placement="top-end" onForfeit={canForfeit && view.phase === "PLAY" && !view.winner ? () => setForfeitOpen(true) : undefined} />
            </Box>
          </Flex>
        </Flex>
      )}

      {/* Tabletop HUD (landscape, tabletop board): the dock renders its own
          banner, hexagons and side sheet; the hand fans over the bottom edge
          and the log / discards / menu stand in a column on the left. */}
      {hud && (
        <>
          {dockEl}
          <TableHudHand
            besideSheet={mobileSheetShown}
            hand={view.self.hand}
            resolveCard={resolveCard}
            labelFor={(c) => cardLabel(view.catalog, c)}
            actionsFor={actionsForCard}
            onAction={playFromHand}
            deckCount={view.self.deckCount}
            discardCount={view.self.discard.length}
            isOpen={handOpen}
            onOpen={() => setHandOpen(true)}
            onClose={() => setHandOpen(false)}
          />
          <TableHudSideButtons
            onOpenLog={() => setLogOpen(true)}
            onOpenDiscards={() => setDiscardsOpen(true)}
            menu={
              <ProMobileMenu
                {...hudProps}
                placement="right-start"
                onForfeit={canForfeit && view.phase === "PLAY" && !view.winner ? () => setForfeitOpen(true) : undefined}
              />
            }
          />
        </>
      )}

      {/* Landscape rail: decision stack on top, compact hand strip below. */}
      {mobile && rail && !hud && (
        <Flex
          data-testid="pro-mobile-rail"
          position="fixed"
          top={0}
          right={0}
          bottom={0}
          width={RAIL_WIDTH_CSS}
          zIndex={160}
          direction="column"
          gap="0.5rem"
          p="0.5rem"
          bg="rgba(30, 15, 34, 0.72)"
          borderLeft="1px solid rgba(224, 168, 46, 0.3)"
          sx={{
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
            paddingTop: "calc(0.5rem + env(safe-area-inset-top, 0px))",
            paddingRight: "calc(0.5rem + env(safe-area-inset-right, 0px))",
            paddingBottom: "calc(0.5rem + env(safe-area-inset-bottom, 0px))",
          }}
        >
          <Flex alignItems="center" gap="0.4rem" flexShrink={0}>
            <Flex
              {...MOBILE_BTN}
              as="button"
              aria-label="Activity log"
              minH={TAP_TARGET}
              px="0.6rem"
              onClick={() => setLogOpen(true)}
            >
              <TbList size="0.9rem" /> Log
            </Flex>
            <Flex
              {...MOBILE_BTN}
              as="button"
              aria-label="Discard piles"
              minH={TAP_TARGET}
              px="0.6rem"
              onClick={() => setDiscardsOpen(true)}
            >
              <TbCards size="0.9rem" /> Played
            </Flex>
            <Box flex={1} />
            <ProMobileMenu {...hudProps} placement="bottom-end" onForfeit={canForfeit && view.phase === "PLAY" && !view.winner ? () => setForfeitOpen(true) : undefined} />
          </Flex>
          {dockEl}
          {!railPickerOpen && (
          <RailHand
            hand={view.self.hand}
            resolveCard={resolveCard}
            labelFor={(c) => cardLabel(view.catalog, c)}
            actionsFor={actionsForCard}
            onAction={playFromHand}
          />
          )}
        </Flex>
      )}
    </Box>
    </CardPreviewProvider>
    </ProErrorBoundary>
  );
};

// ---------------------------------------------------------------------------
// PREVIEW mode (dev only, no server)
// ---------------------------------------------------------------------------

const PREVIEW_MAP = mendedDrum as ProMapDef;

const previewFighters = (map: ProMapDef): ViewFighter[] => {
  const start = (slot: number) => map.spaces.find((s) => s.start?.slot === slot)?.id ?? null;
  return [
    { id: "p1/hero", owner: "p1", kind: "HERO", name: "King Kong", space: start(1), tailSpace: null, hp: 18, maxHp: 18, reach: "MELEE", size: "NORMAL", defeated: false },
    { id: "p2/hero", owner: "p2", kind: "HERO", name: "Baba Yaga", space: start(2), tailSpace: null, hp: 14, maxHp: 14, reach: "RANGED", size: "NORMAL", defeated: false },
  ];
};

const PreviewGame = () => {
  // The demo is nothing but a board, so it is guarded whenever it is up.
  usePageZoomGuard();
  const [fighters, setFighters] = useState<ViewFighter[]>(() => previewFighters(PREVIEW_MAP));
  const [selected, setSelected] = useState<FighterId | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  usePendingMoveTimeout(pendingMove, () => setPendingMove(null));

  const spaceById = useMemo(
    () => new Map(PREVIEW_MAP.spaces.map((s) => [s.id, s])),
    []
  );
  const selectedSpace = selected ? fighters.find((f) => f.id === selected)?.space : null;
  const outEdges: SpaceId[] = selectedSpace
    ? [...(spaceById.get(selectedSpace)?.adjacentTo ?? []), ...(spaceById.get(selectedSpace)?.oneWayTo ?? [])]
    : [];

  return (
    <Grid templateColumns={{ base: "1fr", lg: "1fr 20rem" }} gap="1rem" p="1rem" maxW="90rem" mx="auto">
      <ProBoard
        map={PREVIEW_MAP}
        fighters={fighters}
        highlightedSpaces={outEdges}
        highlightedFighters={selected ? [] : fighters.map((f) => f.id)}
        selectedFighter={selected}
        pendingMove={pendingMove}
        onPendingMoveSettled={() => setPendingMove(null)}
        onFighterClick={(id) => setSelected(id)}
        onSpaceClick={(spaceId) => {
          if (!selected) return;
          const origin = fighters.find((f) => f.id === selected)?.space;
          setFighters((fs) => fs.map((f) => (f.id === selected ? { ...f, space: spaceId } : f)));
          if (origin && origin !== spaceId) setPendingMove({ fighterId: selected, path: [origin, spaceId] });
          setSelected(null);
        }}
      />
      <Flex direction="column" gap="0.75rem">
        <Tag colorScheme="orange" w="fit-content">
          BOARD DEMO — no server connected
        </Tag>
        <Text fontSize="0.9rem" opacity={0.8}>
          A feel for the rules-enforced table on {PREVIEW_MAP.meta.title}: click a fighter, then a gold
          space to slide it one step along the printed paths (the stairs by s12 only go one way — the
          board knows). In a real match the referee server decides what lights up.
        </Text>
        <Text fontSize="0.8rem" opacity={0.6}>
          Live matches activate when a game server is configured (NEXT_PUBLIC_PRO_WS_URL at build time).
        </Text>
        {selected && (
          <Button {...BTN} onClick={() => setSelected(null)} w="fit-content">
            deselect
          </Button>
        )}
      </Flex>
    </Grid>
  );
};

// ---------------------------------------------------------------------------

const ProGamePage = () => {
  const router = useRouter();
  // An empty `?room=` is no room (it would open the join picker with default settings).
  const room = typeof router.query.room === "string" && router.query.room !== "" ? router.query.room : null;
  const heroParam = typeof router.query.hero === "string" ? router.query.hero : null;
  // One-tap rematch (issue #TBD): `/pro/game?rematch=1&...` carries a whole
  // CREATE_ROOM's worth of settings from a just-finished game's winner screen
  // — see lib/pro/rematch.ts. Null on every ordinary page load (no `rematch`
  // key), so this is a no-op for the entire rest of the app.
  const rematch = parseRematchQuery(router.query);
  // `?vs=ai[-easy|-medium|-hard]` presets the duel opponent seat to a bot, so
  // the landing's "Play vs AI" CTA lands one click from a solo match (#460).
  // Independent of `?hero=` — both compose.
  const vsBot = parseVsParam(router.query.vs);
  // `?debug` (any value, incl. bare `?debug`) opts this session into seeing the
  // debug-only decks the server hides by default, in the picker and in random
  // bot picks. See lib/pro/protocol.ts v15/v18.
  const debug = router.query.debug !== undefined;
  // `?quick` (any value, incl. bare `?quick`) is the pro landing's Quick Match
  // CTA arriving: it highlights the Quick Match button on the picker. It never
  // auto-fires — the fighter pick is the one choice we can't make for them.
  const quickParam = router.query.quick !== undefined;
  useEntryEvent("join_link_opened", router.isReady ? proJoinLinkProps(room, router.query) : undefined, {
    landingOnly: true,
  });
  return (
    <Box minH="100svh" bg={TABLE_BG} color="brand.parchment">
      {WS_URL ? (
        // A tournament match's ticket (`?tour=…&match=…#ticket=…`) or room: the
        // gate's screens come before the game, which gets one prop for the rest.
        <TournamentGate room={room} quickParam={quickParam}>
          {(tournamentRoom) => (
            <LiveGame
              room={room}
              heroParam={heroParam}
              vsBot={vsBot}
              debug={debug}
              quickParam={quickParam}
              rematch={rematch}
              tournamentRoom={tournamentRoom}
            />
          )}
        </TournamentGate>
      ) : (
        <PreviewGame />
      )}
    </Box>
  );
};

export default ProGamePage;

// No getServerSideProps: the GitHub Pages deploy is a static `next export`,
// which has no server and no runtime env. NEXT_PUBLIC_PRO_WS_URL is baked in
// at build time; when it's absent the page falls back to the self-contained
// board demo above, so a Pages build with no backend still shows something
// honest instead of a broken table. Setting the variable in the Pages build
// (or any host) flips the same page to live mode.
