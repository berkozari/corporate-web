import { describe, expect, it, vi } from "vitest";
import type { MonitoringQueue } from "@corporate-web/contracts";
import {
  readSharedQueueObservations,
  type QueueObservationStore,
} from "../../src/modules/monitoring/queue-observation-cache.js";
const unavailable: MonitoringQueue[] = (["system", "media", "publication", "email"] as const).map(
  (name) => ({ name, counts: null, workers: null }),
);
const value: MonitoringQueue[] = unavailable.map((q) => ({
  ...q,
  workers: 1,
  counts: {
    waiting: 0,
    active: 0,
    delayed: 0,
    failed: 0,
    completed: 0,
    prioritized: 0,
    waitingChildren: 0,
  },
}));
function fixture() {
  let raw: string | null = null;
  let owner: string | null = null;
  const store: QueueObservationStore = {
    read: vi.fn(async () => raw),
    acquire: vi.fn(async (token: string) => {
      if (owner) return false;
      owner = token;
      return true;
    }),
    publish: vi.fn(async (token: string, data: string) => {
      if (owner === token) {
        raw = data;
        owner = null;
      }
    }),
    release: vi.fn(async (token: string) => {
      if (owner === token) owner = null;
    }),
  };
  return {
    store,
    setRaw: (data: string | null) => {
      raw = data;
    },
    setOwner: (token: string | null) => {
      owner = token;
    },
  };
}
describe("distributed queue observation cache", () => {
  it("loads once, then reads the shared observation", async () => {
    const { store } = fixture();
    const load = vi.fn(async () => value);
    expect(await readSharedQueueObservations(store, load, unavailable)).toEqual(value);
    expect(await readSharedQueueObservations(store, load, unavailable)).toEqual(value);
    expect(load).toHaveBeenCalledOnce();
  });
  it("rejects malformed or partial snapshots", async () => {
    const { store, setRaw } = fixture();
    const load = vi.fn(async () => value);
    setRaw(JSON.stringify(unavailable));
    expect(await readSharedQueueObservations(store, load, unavailable)).toEqual(value);
    setRaw("invalid json");
    expect(await readSharedQueueObservations(store, load, unavailable)).toEqual(value);
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("does not cache degraded probes", async () => {
    const { store } = fixture();
    const load = vi.fn(async () => unavailable);
    await readSharedQueueObservations(store, load, unavailable);
    expect(store.publish).not.toHaveBeenCalled();
    expect(store.release).toHaveBeenCalledOnce();
  });
  it("cooperates with a lease owner and waits for the shared value", async () => {
    const { store, setOwner, setRaw } = fixture();
    setOwner("other");
    const load = vi.fn(async () => value);
    const wait = vi.fn(async () => {
      setRaw(JSON.stringify(value));
    });
    expect(await readSharedQueueObservations(store, load, unavailable, wait)).toEqual(value);
    expect(load).not.toHaveBeenCalled();
    expect(wait).toHaveBeenCalledOnce();
  });
  it("bounds contention without initiating a second probe", async () => {
    const { store, setOwner } = fixture();
    setOwner("other");
    const load = vi.fn(async () => value);
    const wait = vi.fn(async () => undefined);
    expect(await readSharedQueueObservations(store, load, unavailable, wait)).toEqual(unavailable);
    expect(load).not.toHaveBeenCalled();
    expect(wait).toHaveBeenCalledTimes(10);
  });
  it("falls back to local probes on cache errors", async () => {
    const { store } = fixture();
    vi.mocked(store.read).mockRejectedValueOnce(new Error("unavailable"));
    const load = vi.fn(async () => value);
    expect(await readSharedQueueObservations(store, load, unavailable)).toEqual(value);
    expect(load).toHaveBeenCalledOnce();
  });
  it("returns live observations when publication fails", async () => {
    const { store } = fixture();
    vi.mocked(store.publish).mockRejectedValueOnce(new Error("unavailable"));
    const load = vi.fn(async () => value);
    expect(await readSharedQueueObservations(store, load, unavailable)).toEqual(value);
    expect(load).toHaveBeenCalledOnce();
    expect(store.release).toHaveBeenCalledOnce();
  });
});
