import { BUSY_RETRIES, BUSY_RETRY_MS, fetchReplayExpansion } from "./replayApi";
import type { ReplayBundle } from "./protocol";

const bundle = {} as ReplayBundle;
const json = (status: number, body: unknown) => ({ status, json: async () => body }) as Response;
const busy = () => json(503, { ok: false, code: "BUSY", message: "busy" });
const expansion = { ok: true, steps: [] };

describe("fetchReplayExpansion — 503 BUSY (#1731 ↔ engine #1110)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("retries a BUSY answer after a wait and returns the expansion", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(json(200, expansion));
    global.fetch = fetchMock as unknown as typeof fetch;
    const p = fetchReplayExpansion(bundle, { wsUrl: "ws://x" });
    await jest.advanceTimersByTimeAsync(BUSY_RETRY_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(BUSY_RETRY_MS * 2);
    await expect(p).resolves.toMatchObject({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives up after BUSY_RETRIES retries with the server's own message", async () => {
    const fetchMock = jest.fn().mockImplementation(async () => busy());
    global.fetch = fetchMock as unknown as typeof fetch;
    const p = fetchReplayExpansion(bundle, { wsUrl: "ws://x" });
    await jest.advanceTimersByTimeAsync(60_000);
    await expect(p).resolves.toMatchObject({ ok: false, code: "BUSY" });
    expect(fetchMock).toHaveBeenCalledTimes(BUSY_RETRIES + 1);
  });

  it("does not retry any other rejection", async () => {
    const fetchMock = jest.fn().mockResolvedValue(json(422, { ok: false, code: "ILLEGAL_ACTION", message: "no" }));
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(fetchReplayExpansion(bundle, { wsUrl: "ws://x" })).resolves.toMatchObject({ ok: false, code: "ILLEGAL_ACTION" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
