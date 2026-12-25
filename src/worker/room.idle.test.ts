import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));
import { Room } from "./room";

const HOUR = 3600_000, DAY = 24 * HOUR;
type Sock = { readyState: number; tag: string; att: unknown; send: (s: string) => void; close: () => void; serializeAttachment: (a: unknown) => void; deserializeAttachment: () => unknown };

/** Durable Object giả: storage trong bộ nhớ, một báo thức, danh sách kết nối. */
function world(batch = vi.fn(async (_: unknown[]) => [])) {
  const kv = new Map<string, unknown>(), socks: Sock[] = [];
  let alarm: number | null = null;
  let ready: Promise<void> = Promise.resolve();
  const storage = {
    get: async (k: string) => structuredClone(kv.get(k)), put: async (k: string, v: unknown) => void kv.set(k, structuredClone(v)),
    delete: async (k: string) => kv.delete(k), deleteAll: async () => kv.clear(),
    list: async ({ prefix }: { prefix: string }) => new Map([...kv].filter(([k]) => k.startsWith(prefix))),
    getAlarm: async () => alarm, setAlarm: async (t: number) => void (alarm = t), deleteAlarm: async () => void (alarm = null),
  };
  const ctx = {
    storage, blockConcurrencyWhile: (f: () => Promise<void>) => (ready = f()), setWebSocketAutoResponse() {}, getWebSocketAutoResponseTimestamp: () => null,
    acceptWebSocket: (w: Sock, tags: string[]) => { w.tag = tags[0]; socks.push(w); }, getWebSockets: (t?: string) => socks.filter((w) => t === undefined || w.tag === t), getTags: (w: Sock) => [w.tag],
  };
  const env = { HOST_SECRET: "k", DB: { prepare: () => ({ bind: () => ({}) }), batch } };
  const boot = () => new Room(ctx as never, env as never); // tạo lại = phòng vừa "ngủ" dậy, mất bộ nhớ
  const w = {
    kv, batch, room: boot(), alarmAt: () => alarm, sleep: async () => { w.room = boot(); await ready; },
    async advance(ms: number) { // chạy đồng hồ, báo thức tới hạn thì gọi
      const end = Date.now() + ms;
      while (alarm !== null && alarm <= end) { vi.setSystemTime(alarm); alarm = null; await w.room.alarm(); }
      vi.setSystemTime(end);
    },
    async open(first: object) {
      await w.room.fetch(new Request("https://room/ws/1", { headers: { upgrade: "websocket" } }));
      const s = socks.at(-1)!;
      await w.room.webSocketMessage(s as never, JSON.stringify(first));
      return s;
    },
    say: (s: Sock, m: object) => w.room.webSocketMessage(s as never, JSON.stringify(m)),
    async leave(s: Sock) { s.readyState = 3; await w.room.webSocketClose(s as never); },
    status: async () => (await w.room.fetch(new Request("https://room/status"))).status,
  };
  return w;
}
const mk = async (w: ReturnType<typeof world>, mode: string, timeLimitSec: number | null = 20) => {
  const q = { type: "single", prompt: "C", options: [{ id: "a", text: "x" }, { id: "b", text: "y" }], correct: ["a"], timeLimitSec, points: 100 };
  await w.sleep();
  await w.room.fetch(new Request("https://room/init", { method: "POST", body: JSON.stringify({ quiz: [q, q], settings: { mode }, meta: { sessionId: "s", quizId: null, title: "t", pin: "1", createdAt: Date.now() } }) }));
};
const student = { type: "join", name: "Lan Anh", sid: "SV0001", token: "t".repeat(40) };
const host = { type: "hostAuth", key: "k" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: 1_800_000_000_000 });
  vi.stubGlobal("WebSocketRequestResponsePair", class {});
  vi.stubGlobal("Response", class { status: number; constructor(public body: unknown, init?: { status?: number }) { this.status = init?.status ?? 200; } });
  vi.stubGlobal("WebSocketPair", class {
    0 = {};
    1: Sock = { readyState: 1, tag: "", att: null, send() {}, close() { this.readyState = 3; }, serializeAttachment(a) { this.att = a; }, deserializeAttachment() { return this.att; } };
  });
  const same = (a: ArrayBuffer, b: ArrayBuffer) => Buffer.from(a).equals(Buffer.from(b));
  Object.assign(crypto.subtle, { timingSafeEqual: same });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test("phòng tạo rồi không ai vào: sau 30 ngày tự kết thúc, thêm 24 giờ thì xóa sạch", async () => {
  const w = world();
  await mk(w, "live");
  await w.advance(30 * DAY - 1);
  expect(await w.status()).toBe(200);
  await w.advance(DAY + 1);
  expect(await w.status()).toBe(404);
  expect(w.kv.size).toBe(0);
  expect(w.batch).not.toHaveBeenCalled(); // chưa chơi câu nào thì không có báo cáo
});

test("bài tự làm bỏ dở: lưu báo cáo trước khi xóa; vào xem lại không hủy lịch xóa; phòng ngủ giữa chừng vẫn đúng", async () => {
  const w = world();
  await mk(w, "self");
  const h = await w.open(host), s = await w.open(student);
  await w.say(h, { type: "start" });
  await w.say(s, { type: "answer", pos: 0, response: ["a"] });
  await w.leave(s); await w.leave(h);
  await w.advance(HOUR); await w.sleep();
  await w.advance(29 * DAY);
  expect(w.batch).not.toHaveBeenCalled();
  await w.advance(DAY);
  expect(w.batch).toHaveBeenCalledTimes(1);
  await w.leave(await w.open({ type: "rejoin", token: student.token }));
  await w.advance(DAY);
  expect(await w.status()).toBe(404);
  expect(w.kv.size).toBe(0);
});

test("có người quay lại thì tính lại từ đầu, và không phá báo thức của câu đang hỏi", async () => {
  const w = world();
  await mk(w, "live", null);
  await w.advance(29 * DAY);
  const h = await w.open(host), s = await w.open(student);
  await w.advance(5 * DAY); // đang có người kết nối: không bao giờ tự kết thúc
  await w.say(h, { type: "start" });
  await w.leave(s); await w.leave(h);
  await w.advance(29 * DAY);
  expect(JSON.stringify(w.kv.get("state"))).toContain('"status":"question"');
  await w.advance(DAY);
  expect(JSON.stringify(w.kv.get("state"))).toContain('"status":"finished"');
});

test("mọi người rời đi giữa câu có giới hạn giờ: câu vẫn hết giờ đúng lúc, rồi mới hẹn dọn", async () => {
  const w = world();
  await mk(w, "live", 20);
  const h = await w.open(host), s = await w.open(student);
  await w.say(h, { type: "start" });
  await w.leave(s); await w.leave(h);
  await w.advance(60_000);
  expect(JSON.stringify(w.kv.get("state"))).toContain('"status":"reveal"');
  expect(w.alarmAt()! - Date.now()).toBeGreaterThan(29 * DAY);
});
