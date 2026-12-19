/**
 * Client for the Pro server's stateless `POST /replay` endpoint (#122). The server
 * owns the rules engine; the browser ships it a bundle and gets back the God-view
 * step sequence (both hands/decks/discards/tokens per step) to scrub. The same call
 * VALIDATES an imported/shared bundle — the server rejects an illegal or
 * incompatible one, and we surface that message instead of saving garbage.
 */
import { PRO_WS_URL } from "./wsUrl";
import type { ReplayBundle, ReplayErrorCode, ReplayExpansion, ReplayResponse } from "./protocol";

/** ws(s):// → http(s):// on the same host, so /replay hits the same server. */
export function replayHttpBase(wsUrl: string = PRO_WS_URL): string {
  return wsUrl.replace(/^ws(s?):\/\//i, "http$1://").replace(/\/+$/, "");
}

export type ReplayFetchResult =
  | { ok: true; expansion: ReplayExpansion }
  // `code` is the server's typed reason when it answered at all (absent for a
  // network/parse failure). VERSION_MISMATCH is the one hard refusal left after
  // engine #509 — a digest-less bundle recorded on an older engine — and callers
  // title their toast differently for it.
  | { ok: false; message: string; code?: ReplayErrorCode };

/** How many times a 503 BUSY answer is retried, and the first wait (it grows per try). */
export const BUSY_RETRIES = 3;
export const BUSY_RETRY_MS = 1500;

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("aborted"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new Error("aborted"));
      },
      { once: true }
    );
  });

/**
 * POST a bundle to `/replay`. Returns the expansion on success, or a
 * human-readable message on any failure (typed server rejection, network error,
 * or a non-JSON response). Never throws.
 */
export async function fetchReplayExpansion(
  bundle: ReplayBundle,
  opts: { wsUrl?: string; signal?: AbortSignal } = {},
): Promise<ReplayFetchResult> {
  const url = `${replayHttpBase(opts.wsUrl)}/replay`;
  let res: Response;
  let body: ReplayResponse | null = null;
  // The server expands one replay at a time and answers a second with 503 BUSY
  // (engine #1110): wait a few seconds and ask again instead of failing the first
  // time two replays overlap (#1731).
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(bundle),
        signal: opts.signal,
      });
    } catch (e) {
      return { ok: false, message: `Could not reach the replay server (${(e as Error).message}). Is it running?` };
    }
    try {
      body = (await res.json()) as ReplayResponse;
    } catch {
      return { ok: false, message: `Replay server returned a non-JSON response (HTTP ${res.status}).` };
    }
    const busy = res.status === 503 && !!body && !body.ok && body.code === "BUSY";
    if (!busy || attempt >= BUSY_RETRIES) break;
    try {
      await sleep(BUSY_RETRY_MS * (attempt + 1), opts.signal);
    } catch {
      return { ok: false, message: "Replay request cancelled." };
    }
  }
  if (body && body.ok) return { ok: true, expansion: body };
  return {
    ok: false,
    message: body?.message ?? `Replay rejected (HTTP ${res.status}).`,
    code: body?.code,
  };
}
