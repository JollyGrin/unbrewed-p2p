import { PoolType } from "@/components/DeckPool/PoolFns";
import { DeckImportCardType } from "@/components/DeckPool/deck-import.type";
import {
  LegacyPositionType,
  PositionBlob,
} from "@/components/Positions/position.type";

export interface WebsocketMessage {
  msgtype: string;
  // The content depends on the msgtype.
  content?: GameState | PositionState;
  error?: string;
}

/** The outbound send shape: a playerstate/playerposition write-your-own-blob. */
export interface SendEnvelope {
  msgtype: "playerstate" | "playerposition";
  content: unknown;
}

export interface GameState {
  // gid is the Game ID
  gid: string;
  players: Record<string, PlayerState>;
  // TODO: Parse this
  last_updated: string;
}

// A single entry in a player's action feed. Carries no player name — the name
// is the key of the PlayerState it rides on. `at` is a wall-clock stamp used
// only for cross-player ordering in the feed; `seq` is a per-player monotonic
// counter that disambiguates same-millisecond entries.
export interface ActionLogEntry {
  seq: number;
  at: number;
  text: string;
}

// PlayerState can be w/e json payload the game wants to send.
// The golang backend just passes this to all clients.
export interface PlayerState {
  // Owner's revision, stamped on every send (lib/sandbox/ownBlob.ts, #807).
  // The relay stores the blob as opaque JSON, so it rides along; only the
  // owner reads it back — to tell its own stale echo from a newer write by
  // another tab under the same name.
  rev?: number;
  pool?: PoolType;
  // Shared map, carried on every player blob so any player can change it and
  // the rest of the room converges on it. mapUpdatedAt is a logical clock
  // (see WebGameProvider): higher value wins, name breaks ties. mapUrl === ""
  // means the map was explicitly cleared.
  mapUrl?: string;
  mapUpdatedAt?: number;
  // Recent actions this player took, so opponents can see otherwise-hidden
  // deck moves (scry, mill, shuffle…). A bounded ring buffer stamped onto
  // every outgoing blob (see WebGameProvider.stampLog), so it survives normal
  // pool updates and reaches late joiners.
  actionLog?: ActionLogEntry[];
  // Latest dice roll from this player, stamped onto every outgoing blob so it
  // survives pool updates and reaches late joiners. Deduped by id on inbound.
  lastRoll?: DiceRoll;
  // Cross-player card handoff (docs/card-transfer-plan.md +
  // docs/card-pickup-plan.md). All three ride every outgoing blob like the
  // log: the relay is write-your-own-blob-only, so a card moves between
  // players via escrow on the SENDER's blob, applied and acked by the
  // recipient. The card travels as a full object — always in exactly one
  // place (a pool, a token, or an escrow entry).
  pendingTransfers?: CardTransfer[]; // sender's escrow, pruned once acked
  appliedTransfers?: string[]; // recipient's consumed ids (dedup under rebroadcast)
  tokenClaims?: TokenClaim[]; // claimant's "I want that table card" requests
  // Room-wide reset (docs/game-reset-plan.md). Proposed on the proposer's
  // blob, voted on each other player's blob, committed by bumping resetEpoch —
  // which is the ONLY field that actually triggers a wipe.
  resetRequest?: ResetRequest; // proposer only; cleared on commit/cancel/expiry
  resetVotes?: ResetVote[]; // this player's answers to requests they've seen
  resetEpoch?: number; // highest reset this player has APPLIED
}

/** A proposal to wipe the room. Lives on the proposer's blob until resolved. */
export interface ResetRequest {
  id: string;
  by: string;
  at: number;
}

/** One player's answer to a request, stamped on their OWN blob. */
export interface ResetVote {
  requestId: string;
  accept: boolean;
  at: number;
}

export type TransferZone = "hand" | "deckTop" | "deckBottom" | "discard";

// A card in flight from one player's zone to another's. Pickups use the
// deterministic id `take-<tokenId>` so a re-run of the granting reconcile is
// idempotent; gives use a per-sender unique id.
export interface CardTransfer {
  id: string;
  from: string;
  to: string;
  card: DeckImportCardType;
  zone: TransferZone;
  createdAt: number;
}

// A request to pick up someone else's card token off the table. Lives on the
// CLAIMANT's blob; the token owner's client answers by escrowing a
// CardTransfer and deleting the token (never the server — a server-side
// mutation of the owner's blob would be clobbered by their next send).
export interface TokenClaim {
  tokenId: string;
  owner: string;
  claimedAt: number; // arbitration (earliest wins) + staleness TTL
}

// A single dice roll event. Carried on the player blob like the map/actionLog,
// but treated as an event (played once) rather than convergent state: clients
// dedupe by `id` and render the newest by `at`. Every client renders the same
// predetermined `values`, so all screens land on the same faces.
export interface DiceRoll {
  id: string; // unique per roll (crypto.randomUUID()); used for dedupe
  by: string; // player name who rolled (slug.name)
  notation: string; // base notation, e.g. "2d20"
  values: number[]; // per-die results, e.g. [15, 3]
  total: number; // sum of values + modifier
  at: number; // Date.now(); newest-wins ordering + late-join seeding
}

// Blobs from current clients are PositionBlob; rooms with stale state may
// still carry the legacy hero+sidekicks shape (see migrateBlob).
export type PositionState = Record<string, PositionBlob | LegacyPositionType>;

export const pingMessage = {
  msgtype: "ping",
};
export const pongMessage = {
  msgtype: "pong",
};
