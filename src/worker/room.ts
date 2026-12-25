import { DurableObject } from "cloudflare:workers";
import {
  computeScore,
  isWithinDeadline,
  judge,
  GRACE_MS,
  OFFLINE_COMP_PER_Q_MS,
  OFFLINE_COMP_TOTAL_MS,
  OFFLINE_MIN_GAP_MS,
  MAX_COMPENSATION_MS,
  creditedElapsed,
  FAST_ANSWER_MS,
} from "../shared/scoring";
import { cleanAlias, cleanName, cleanSid, displayName, nameKey } from "../shared/identity";
import { fold } from "../shared/text";
import { matchRoster, rosterToMap, type RosterStudent } from "../shared/roster";
import { optionsFor, permutation, shuffled } from "../shared/shuffle";
import { ownerOf } from "./teachers";
import { maxFromEnv, netOf, recordFail, retryAfter, type Attempt } from "../shared/ratelimit";
import { validateQuiz, type QuizQuestion } from "../shared/quiz";
import type { Env } from "./index";

// ---------- Kiểu dữ liệu ----------


interface PlayerState {
  id: string;
  /** Tên hiển thị công khai (biệt danh nếu có, không thì họ tên): dùng cho bảng xếp hạng và phòng chờ. */
  nick: string;
  /** Họ tên thật và MSSV: chỉ giảng viên và báo cáo thấy. Buổi cũ (trước khi có trường này) có thể thiếu. */
  name?: string;
  sid?: string;
  alias?: string;
  tokenHash: string;
  net?: string; // băm của địa chỉ mạng lúc vào (hạt giống riêng từng phòng): chỉ để đếm số người vào từ một mạng
  score: number;
  streak: number;
  bestStreak: number;
  kicked: boolean;
  timeMs?: number; // tổng thời gian làm bài: tiêu chí xếp hạng phụ (bằng điểm thì ít thời gian hơn xếp trên)
  // Chỉ dùng ở chế độ tự làm bài (mỗi học sinh có tiến độ riêng)
  pq?: number; // câu đang làm (-1: chưa được giao câu nào)
  pStart?: number; // lúc SERVER giao câu pq cho người này
  closed?: number; // câu đã chốt (hết giờ hoặc đáp án đến quá muộn), không nhận đáp án nữa
  done?: boolean; // đã làm xong cả đề
  // Tín hiệu chống gian lận (chỉ để tham khảo, không trừ điểm)
  awayN?: number; // số lần rời màn hình làm bài (do máy học sinh báo)
  awayMs?: number; // tổng thời gian rời màn hình
  awayQs?: number[]; // các câu (số thứ tự trong đề) mà học sinh đã rời màn hình
  fast?: number; // số câu trả lời đúng nhanh hơn FAST_ANSWER_MS (do SERVER đo)
  goneAt?: number; // lúc kết nối của người này bị đóng (xóa khi nối lại)
  offN?: number; // số lần mất kết nối từ 2 giây trở lên khi đang làm bài (tự làm)
  offMs?: number; // tổng thời gian mất kết nối đó
  compQ?: number; // thời gian đã bù cho câu hiện tại
  compTotal?: number; // thời gian đã bù cả buổi
  shots?: number; // số lần máy học sinh báo có phím chụp màn hình / in (chỉ để tham khảo)
}

interface AnswerRec {
  response: string[];
  elapsedMs: number;
  points: number;
  base: number;
  timeBonus: number;
  streakBonus: number;
  correct: boolean;
  /** Chế độ cả lớp: ảnh chụp điểm/chuỗi của người này ngay sau đáp án, để nạp lại đúng sau khi phòng "ngủ" mà không phải ghi lại cả trạng thái phòng mỗi lần có người trả lời. */
  ps?: { score: number; streak: number; bestStreak: number; timeMs: number; fast: number };
}

/** Thông tin để ghi vào D1 khi kết thúc (do Worker cấp lúc tạo phòng). */
interface RoomMeta {
  sessionId: string;
  ownerId?: string; // giảng viên tạo phòng; chỉ người này điều khiển phòng và nhận báo cáo
  quizId: string | null;
  title: string;
  pin: string;
  createdAt: number;
}

interface RoomState {
  meta?: RoomMeta;
  firstStartedAt?: number; // lúc bắt đầu câu đầu tiên
  reportSaved?: boolean;
  reportTries?: number;
  mode?: "live" | "self"; // live: cả lớp cùng làm, giảng viên điều khiển; self: học sinh tự làm theo tốc độ riêng
  status: "lobby" | "question" | "reveal" | "running" | "finished";
  locked: boolean;
  quiz: QuizQuestion[];
  pos: number; // -1 trước khi bắt đầu
  startedAt: number;
  endsAt: number | null; // null khi câu không giới hạn thời gian
  timeBonus: boolean;
  streakBonus: boolean;
  shuffleQ?: boolean; // đảo thứ tự câu hỏi (cả lớp cùng làm: một thứ tự chung cho cả phòng; tự làm: mỗi học sinh một thứ tự)
  shuffleO?: boolean; // đảo thứ tự đáp án riêng cho từng học sinh
  track?: boolean; // ghi lại việc rời màn hình làm bài
  watermark?: boolean; // in tên + mã phòng mờ lên màn hình câu hỏi của học sinh; giảng viên bật/tắt được cả khi đang chơi (chưa đặt: theo shield như bản cũ)
  aiNote?: boolean; // lời nhắc trợ lý AI đừng giải, trên màn hình câu hỏi; bật/tắt được khi đang chơi (chưa đặt: theo watermark như bản cũ)
  shield?: boolean; // hạn chế chụp màn hình: watermark tên, ẩn nội dung khi mất focus, bắt phím chụp ảnh
  reveal?: "now" | "end" | "never"; // chế độ tự làm: khi nào học sinh thấy đáp án đúng và điểm (ngay sau khi chọn / sau khi làm xong / không bao giờ)
  autoNext?: number; // chế độ tự làm: tự chuyển câu sau N giây kể từ khi có kết quả (0 = tắt, 1–10)
  seed?: string; // hạt giống để đảo (cố định theo phòng nên học sinh nối lại vẫn thấy đúng thứ tự cũ)
  players: Record<string, PlayerState>;
}

type Attachment = { role: "anon" } | { role: "host" } | { role: "player"; playerId: string; at?: number }; // at: lần cuối nhận được tín hiệu từ máy khách này (để ước lượng lúc mất mạng khi chưa kịp có "ping")

/** Watermark đang bật? Phòng cũ chưa có trường này thì theo shield như trước. */
const wmOn = (s: { watermark?: boolean; shield?: boolean }): boolean => s.watermark ?? !!s.shield;
const aiOn = (s: { aiNote?: boolean; watermark?: boolean; shield?: boolean }): boolean => s.aiNote ?? wmOn(s);
const MAX_PLAYERS = 300;
const MAX_PER_NET = MAX_PLAYERS / 2; // phòng KHÔNG có danh sách lớp: số người tối đa vào từ một mạng, để một máy giả danh hàng loạt không chiếm hết phòng
const MAX_SOCKETS_PER_NET = 600; // kết nối cùng lúc từ một mạng (đủ cho 300 máy chung wifi nối lại khi kết nối cũ chưa kịp đóng)
const ROOM_KEEP_MS = 24 * 3600 * 1000; // phòng đã kết thúc (có họ tên, MSSV) tự xóa sau ngần này; học sinh vẫn kịp xem lại bài
const ROOM_IDLE_MS = 30 * 24 * 3600 * 1000; // phòng chưa kết thúc mà không còn ai kết nối ngần này thì coi là bỏ quên: tự kết thúc (có lưu báo cáo), rồi tự xóa như trên
const ROSTER_BIG_ROOM = 80; // từ ngần này người trở lên, bảng theo dõi của giảng viên được gộp cập nhật (mỗi tin gửi cả danh sách nên gửi theo từng lượt trả lời sẽ tăng theo bình phương)
const ROSTER_MIN_GAP_MS = 500;
const LOBBY_NAMES_MAX = 60; // phòng chờ chỉ liệt kê tối đa ngần này tên cho học sinh (còn lại hiện qua tổng số), để phòng đông không phải gửi hàng trăm tên cho hàng trăm máy mỗi giây
const MAX_MSG_BYTES = 4096;
const MAX_MSGS_PER_SEC = 20; // quá mức này thì bỏ qua tin (không ngắt kết nối, để học sinh mạng chập chờn gửi lại dồn dập không bị văng)
const ABUSE_MSGS_PER_SEC = 200; // quá mức rất cao mới ngắt kết nối
const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/; // mã vào lại do máy học sinh tự tạo

// ---------- Tiện ích ----------

/** Gửi tin an toàn: bỏ qua kết nối đang đóng (ví dụ người vừa bị loại hoặc vừa rớt mạng) thay vì làm hỏng cả lượt gửi. */
function safeSend(ws: WebSocket, data: string): void {
  try {
    if (ws.readyState === 1) ws.send(data);
  } catch {
    /* kết nối đã đóng giữa chừng */
  }
}



async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}


// ---------- Durable Object: một phòng chơi ----------

export class Room extends DurableObject<Env> {
  private s: RoomState | null = null;
  private answers = new Map<string, AnswerRec>(); // đáp án của câu hiện tại, theo playerId
  private rate = new WeakMap<WebSocket, { sec: number; n: number }>();
  private lobbyDirty = false;
  private rosterAt = 0;
  private rosterTimer: ReturnType<typeof setTimeout> | null = null;
  private legacyAns: string[] = []; // khóa `ans:<id>` của bản cũ cần xóa một lần
  private selfAns = new Map<string, (AnswerRec | null)[]>(); // chế độ tự làm: đáp án của từng người, theo số thứ tự câu TRONG ĐỀ (không phải thứ tự người đó làm)
  private ord = new Map<string, number[]>(); // chế độ tự làm + đảo câu: thứ tự câu của từng người (tính lại từ hạt giống nên không cần lưu)

  private idle = false; // không còn ai kết nối, đang chờ tới hạn bỏ quên (có lưu; đang bật thì báo thức duy nhất của phòng là báo thức này)
  private roster: { id: string; name: string; students: RosterStudent[] } | null = null; // danh sách lớp (nếu giảng viên chọn): chỉ sinh viên trong danh sách mới vào được
  private rosterMap: Map<string, string> | null = null;
  private hostFails: Attempt | null = null; // đếm lần nhập sai mã giảng viên qua WebSocket của phòng này (lưu lại, vì phòng "ngủ" là mất bộ nhớ)

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Nhịp tim: máy khách gửi "ping", server trả "pong" mà không đánh thức Durable Object (không tốn thêm tài nguyên).
    // Nhờ đó máy khách phát hiện kết nối "treo" (mạng yếu, đổi wifi/4G) và tự nối lại.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    // Hibernation có thể xóa bộ nhớ: nạp lại trạng thái từ storage
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get<RoomState>("state")) ?? null;
      this.roster = (await ctx.storage.get<{ id: string; name: string; students: RosterStudent[] }>("roster")) ?? null; // lưu riêng, không làm phình "state"
      this.rosterMap = this.roster ? rosterToMap(this.roster.students) : null;
      this.hostFails = (await ctx.storage.get<Attempt>("hostFails")) ?? null;
      this.idle = (await ctx.storage.get<boolean>("idle")) ?? false;
      // Đáp án câu hiện tại: gộp một dòng (mỗi lượt trả lời chỉ tốn 1 lượt ghi). Bản cũ lưu mỗi người một dòng `ans:<id>`: vẫn nạp được.
      const blob = await ctx.storage.get<Record<string, AnswerRec>>("ans");
      if (blob) for (const [id, r] of Object.entries(blob)) this.answers.set(id, r);
      const legacy = await ctx.storage.list<AnswerRec>({ prefix: "ans:" });
      for (const [k, v] of legacy) {
        this.answers.set(k.slice(4), v);
        this.legacyAns.push(k);
      }
      if (this.s && this.s.mode !== "self" && (this.s.status === "question" || this.s.status === "reveal")) {
        for (const [id, r] of this.answers) {
          const pl = this.s.players[id];
          if (pl && r.ps) Object.assign(pl, { score: r.ps.score, streak: r.ps.streak, bestStreak: r.ps.bestStreak, timeMs: r.ps.timeMs, fast: r.ps.fast });
        }
      }
      // Chế độ tự làm: tiến độ từng người lưu riêng (mỗi lần trả lời chỉ ghi một dòng nhỏ, không ghi lại cả đề)
      const pls = await ctx.storage.list<{ p: PlayerState; a: (AnswerRec | null)[] }>({ prefix: "pl:" });
      for (const [, v] of pls) {
        if (this.s) this.s.players[v.p.id] = v.p;
        this.selfAns.set(v.p.id, v.a);
      }
    });
  }

  private async save(): Promise<void> {
    if (this.s) await this.ctx.storage.put("state", this.s);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === "/init" && req.method === "POST") {
      if (this.s && this.s.status !== "finished") return new Response("pin in use", { status: 409 });
      const body = (await req.json()) as { roster?: { id: string; name: string; students: RosterStudent[] } | null; quiz?: unknown; settings?: { timeBonus?: boolean; streakBonus?: boolean; mode?: string; shuffleQuestions?: boolean; shuffleOptions?: boolean; trackAway?: boolean; autoNext?: number; shield?: boolean; watermark?: boolean; aiNote?: boolean; reveal?: string }; meta?: RoomMeta };
      let quiz = validateQuiz(body.quiz);
      if (!quiz) return new Response("invalid quiz", { status: 400 });
      const mode = body.settings?.mode === "self" ? "self" : "live";
      const seed = crypto.randomUUID();
      const shuffleQ = body.settings?.shuffleQuestions === true;
      // Cả lớp cùng làm: đảo một lần cho cả phòng (mọi người, kể cả giảng viên, cùng thấy một thứ tự). Tự làm: đảo riêng từng học sinh khi giao câu.
      if (shuffleQ && mode === "live") quiz = shuffled(quiz, `${seed}|quiz`);
      this.hostFails = null;
      await this.ctx.storage.deleteAlarm(); // lịch tự xóa của buổi cũ dùng cùng PIN
      await this.ctx.storage.deleteAll();
      const ro = body.roster && Array.isArray(body.roster.students) && body.roster.students.length ? body.roster : null;
      this.roster = ro;
      this.rosterMap = ro ? rosterToMap(ro.students) : null;
      if (ro) await this.ctx.storage.put("roster", ro);
      this.answers.clear();
      this.selfAns.clear();
      this.ord.clear();
      this.s = {
        meta: body.meta,
        mode,
        shuffleQ,
        shuffleO: body.settings?.shuffleOptions === true,
        track: body.settings?.trackAway === true,
        shield: body.settings?.shield === true,
        watermark: typeof body.settings?.watermark === "boolean" ? body.settings.watermark : body.settings?.shield === true,
        aiNote: typeof body.settings?.aiNote === "boolean" ? body.settings.aiNote : undefined,
        autoNext: mode === "self" ? Math.min(10, Math.max(0, Math.round(Number(body.settings?.autoNext) || 0))) : 0,
        reveal: mode === "self" && (body.settings?.reveal === "end" || body.settings?.reveal === "never") ? body.settings.reveal : "now",
        seed,
        status: "lobby",
        locked: false,
        quiz,
        pos: -1,
        startedAt: 0,
        endsAt: 0,
        timeBonus: body.settings?.timeBonus ?? true,
        streakBonus: body.settings?.streakBonus ?? true,
        players: {},
      };
      await this.save();
      this.idle = false;
      await this.armIdle(); // tạo xong mà không ai vào cũng được dọn
      return new Response("ok");
    }

    // Giảng viên ẩn danh hoặc xóa báo cáo: xóa luôn bản trong phòng (chỉ gọi được từ Worker). PIN có thể đã sang buổi khác nên phải khớp sessionId.
    if (url.pathname === "/forget" && req.method === "POST") {
      if (this.s?.status === "finished" && this.s.meta?.sessionId === (await req.text())) await this.wipe();
      return new Response("ok");
    }

    if (url.pathname === "/status") {
      if (!this.s) return new Response(JSON.stringify({ exists: false }), { status: 404 });
      return new Response(JSON.stringify({ exists: true, status: this.s.status }));
    }

    if (req.headers.get("upgrade") === "websocket") {
      if (!this.s) return new Response("room not found", { status: 404 });
      const net = (await sha256Hex(`${this.s.seed}|${netOf(req.headers.get("cf-connecting-ip") ?? "local")}`)).slice(0, 16);
      if (this.ctx.getWebSockets(net).length >= MAX_SOCKETS_PER_NET) return new Response("too many connections", { status: 429 });
      if (this.idle && this.s.status !== "finished") { // phòng đã kết thúc thì báo thức là lịch xóa 24 giờ: không được hủy
        this.idle = false;
        await this.ctx.storage.deleteAlarm();
        await this.ctx.storage.delete("idle");
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server, [net]);
      server.serializeAttachment({ role: "anon" } satisfies Attachment);
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response("not found", { status: 404 });
  }

  // ---------- Nhận tin nhắn ----------

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (!this.s) return;
    if (typeof raw !== "string" || raw.length > MAX_MSG_BYTES) return;

    const sec = Math.floor(Date.now() / 1000);
    const r = this.rate.get(ws);
    if (!r || r.sec !== sec) this.rate.set(ws, { sec, n: 1 });
    else if (++r.n > MAX_MSGS_PER_SEC) {
      if (r.n > ABUSE_MSGS_PER_SEC) ws.close(1008, "rate limit");
      return;
    }

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const att = ws.deserializeAttachment() as Attachment;

    if (att.role === "anon") return this.onAnon(ws, msg);
    if (att.role === "host") return this.onHost(ws, msg);
    if (att.at === undefined || Date.now() - att.at > 2000) ws.serializeAttachment({ ...att, at: Date.now() } satisfies Attachment);
    return this.onPlayer(ws, att.playerId, msg);
  }

  async webSocketClose(ws?: WebSocket): Promise<void> {
    try {
      const a = ws?.deserializeAttachment() as Attachment | null;
      const p = a?.role === "player" ? this.s?.players[a.playerId] : undefined;
      // Chỉ ghi nhận khi người này không còn kết nối nào khác (kết nối cũ bị thay bằng kết nối mới thì không tính)
      if (p && this.s?.mode === "self" && this.s.status === "running" && !this.connectedPlayerIds().includes(p.id)) {
        // Máy khách tự đóng kết nối sau ~12 giây không nghe gì: lúc thật sự mất mạng là lúc nhận tín hiệu cuối cùng, không phải lúc đóng
        const now = Date.now();
        const last = Math.max(a && "at" in a ? a.at ?? 0 : 0, ws ? this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0 : 0);
        p.goneAt = last && now - last > 8000 ? last + 5000 : now;
        await this.savePlayer(p);
      }
    } catch { /* không ghi được thì thôi, chỉ mất phần bù thời gian */ }
    this.rosterChanged();
    await this.maybeRevealEarly();
    await this.armIdle();
  }

  /**
   * Không còn ai kết nối thì hẹn giờ dọn phòng bỏ quên. Mỗi phòng chỉ có một báo thức: nếu đang chờ việc khác (hết giờ câu, gộp cập nhật)
   * thì để yên, việc đó chạy xong sẽ gọi lại hàm này.
   */
  private async armIdle(): Promise<void> {
    if (!this.s || this.s.status === "finished" || this.idle || this.ctx.getWebSockets().some((w) => w.readyState === 1)) return;
    if ((await this.ctx.storage.getAlarm()) !== null) return;
    this.idle = true;
    await this.ctx.storage.put("idle", true);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_IDLE_MS);
  }

  // ---------- Chưa xác thực ----------

  private async onAnon(ws: WebSocket, msg: Record<string, unknown>): Promise<void> {
    const s = this.s!;
    if (msg.type === "hostAuth") {
      // Chỉ giảng viên tạo phòng mới điều khiển được phòng đó (giảng viên kia nhập đúng mã của mình vẫn bị từ chối)
      // Chống dò mã gốc: chỉ áp cho mã gốc (công cụ dòng lệnh). Phiên "v1." có chữ ký không đoán được, nên giảng viên đang dùng trình duyệt
      // không bao giờ bị khóa ra khỏi phòng của mình dù học sinh (biết PIN) cố tình gửi mã sai.
      const now = Math.floor(Date.now() / 1000);
      const raw = typeof msg.key === "string" && !msg.key.startsWith("v1.");
      if (raw) {
        if (retryAfter(this.hostFails, now) > 0) return void ws.close(1008, "too_many_attempts");
        this.hostFails = recordFail(this.hostFails, now, maxFromEnv(this.env.LOGIN_MAX_FAILS)); // tính trước khi so mã: gửi dồn cùng lúc không lách được
        await this.ctx.storage.put("hostFails", this.hostFails);
      }
      const who = await ownerOf(this.env, msg.key);
      if (!who || who !== (s.meta?.ownerId ?? "teacher")) return void ws.close(1008, "unauthorized");
      if (raw) {
        this.hostFails = null;
        await this.ctx.storage.delete("hostFails");
      }
      ws.serializeAttachment({ role: "host" } satisfies Attachment);
      safeSend(ws, 
        JSON.stringify({
          type: "hostReady",
          ...this.publicState(),
          // Gửi đủ dữ liệu để host nối lại giữa chừng vẫn thấy đúng màn hình (đang hỏi / kết quả / kết thúc)
          question: s.status === "question" || s.status === "reveal" ? this.publicQuestion() : null,
          reveal: s.status === "reveal" ? this.revealData().forHost : null,
          podium: s.status === "finished" ? this.podium() : null,
          mode: s.mode ?? "live",
          prompts: s.mode === "self" ? s.quiz.map((q) => q.prompt.slice(0, 80)) : undefined, // để bảng theo dõi ghi tên câu (chỉ gửi cho giảng viên, một lần)
        }),
      );
      if (s.mode === "self" && s.status === "running") this.sendDash(ws);
      else this.sendRoster(ws);
      return;
    }

    if (msg.type === "join") {
      // Mã vào lại do MÁY HỌC SINH tự tạo và gửi kèm: gửi "join" lại nhiều lần (mạng đứt giữa chừng) không tạo thêm người chơi
      const token = typeof msg.token === "string" && TOKEN_RE.test(msg.token) ? msg.token : null;
      if (!token) return void safeSend(ws, JSON.stringify({ type: "error", code: "bad_request" }));
      const h = await sha256Hex(token);
      // Từ đây đến lúc thêm người chơi không có await: hai tin "join" đến sát nhau không tạo trùng người hoặc trùng tên.
      const existing = Object.values(s.players).find((x) => x.tokenHash === h);
      if (existing) return this.resume(ws, existing);

      // Họ tên thật và MSSV bắt buộc; biệt danh tùy chọn (nếu có thì dùng làm tên hiển thị công khai)
      const name0 = cleanName(msg.name);
      const sid = cleanSid(msg.sid);
      const alias = cleanAlias(msg.nickname);
      if (!name0) return void safeSend(ws, JSON.stringify({ type: "error", code: "bad_name" }));
      if (!sid) return void safeSend(ws, JSON.stringify({ type: "error", code: "bad_sid" }));
      if (alias === null) return void safeSend(ws, JSON.stringify({ type: "error", code: "bad_nickname" }));
      // Có danh sách lớp: MSSV phải có trong danh sách và họ tên phải khớp (không phân biệt dấu/hoa thường/thứ tự từ).
      // Dùng chung một mã lỗi cho cả hai trường hợp để người ngoài không dò được MSSV nào có trong lớp.
      let name = name0;
      if (this.rosterMap) {
        const canon = matchRoster(this.rosterMap, sid, name0);
        if (!canon) return void safeSend(ws, JSON.stringify({ type: "error", code: "roster_mismatch" }));
        name = canon; // ghi họ tên đúng như trong danh sách lớp
      }
      const players = this.activePlayers(); // người đã bị loại không chiếm tên, MSSV hay chỗ

      // Một MSSV một người chơi. Người cũ đã mất kết nối (đổi máy, hết pin) được nhận lại bằng MSSV + đúng họ tên, kể cả khi phòng đã bắt đầu.
      const same = players.find((x) => (x.sid ?? "") === sid);
      if (same) {
        if (this.connectedPlayerIds().includes(same.id)) return void safeSend(ws, JSON.stringify({ type: "error", code: "sid_taken" }));
        if (fold(same.name ?? same.nick) !== fold(name)) return void safeSend(ws, JSON.stringify({ type: "error", code: "sid_mismatch" }));
        same.tokenHash = h;
        await this.save();
        if (s.mode === "self") await this.savePlayer(same);
        return this.resume(ws, same);
      }

      const open = s.status === "lobby" || (s.mode === "self" && s.status === "running"); // tự làm: vào muộn được
      if (!open || s.locked) return void safeSend(ws, JSON.stringify({ type: "error", code: "closed" }));
      if (players.length >= MAX_PLAYERS) return void safeSend(ws, JSON.stringify({ type: "error", code: "full" }));
      const net = this.ctx.getTags(ws)[0];
      if (!this.rosterMap && players.filter((x) => x.net === net).length >= MAX_PER_NET) return void safeSend(ws, JSON.stringify({ type: "error", code: "net_full" }));
      const nick = displayName(name, alias);
      if (players.some((x) => nameKey(x.nick) === nameKey(nick))) {
        return void safeSend(ws, JSON.stringify({ type: "error", code: alias ? "nickname_taken" : "name_taken" }));
      }
      const p: PlayerState = {
        id: crypto.randomUUID(),
        nick,
        name,
        sid,
        alias,
        tokenHash: h,
        net,
        score: 0,
        streak: 0,
        bestStreak: 0,
        kicked: false,
      };
      s.players[p.id] = p;
      ws.serializeAttachment({ role: "player", playerId: p.id, at: Date.now() } satisfies Attachment);
      await this.save();
      if (s.mode === "self") await this.savePlayer(p);
      safeSend(ws, JSON.stringify({ type: "joined", playerId: p.id, nickname: nick, name, sid, track: !!s.track, shield: !!s.shield, watermark: wmOn(s), aiNote: aiOn(s), autoNext: s.autoNext ?? 0, showAns: s.reveal ?? "now", flat: !s.timeBonus && !s.streakBonus, count: players.length + 1, names: this.lobbyNames() }));
      if (s.mode === "self" && s.status === "running") await this.issue(p, 0); // vào muộn: được giao câu 1 ngay
      this.rosterChanged();
      return;
    }

    if (msg.type === "rejoin") {
      if (typeof msg.token !== "string" || !TOKEN_RE.test(msg.token)) {
        return void safeSend(ws, JSON.stringify({ type: "error", code: "invalid_token" }));
      }
      const h = await sha256Hex(msg.token);
      const p = Object.values(s.players).find((x) => x.tokenHash === h);
      if (!p) return void safeSend(ws, JSON.stringify({ type: "error", code: "invalid_token" }));
      return this.resume(ws, p);
    }
  }

  /** Gắn kết nối này với một người chơi đã có (vào lại, hoặc "join" lặp lại cùng mã) và gửi đủ trạng thái hiện tại. */
  private resume(ws: WebSocket, p: PlayerState): void {
    if (p.kicked) return void safeSend(ws, JSON.stringify({ type: "error", code: "invalid_token" }));
    const comp = this.compensateOffline(p, ws);
    // Một người một kết nối: đóng kết nối cũ
    for (const other of this.ctx.getWebSockets()) {
      const a = other.deserializeAttachment() as Attachment;
      if (a.role === "player" && a.playerId === p.id && other !== ws) other.close(1000, "replaced");
    }
    ws.serializeAttachment({ role: "player", playerId: p.id, at: Date.now() } satisfies Attachment);
    const s = this.s!;
    // Tự làm: người chưa được giao câu nào (mất mạng lúc bắt đầu) được giao câu 1 ngay khi nối lại; đồng hồ tính từ lúc này
    if (s.mode === "self" && s.status === "running" && (p.pq ?? -1) < 0 && !p.done) {
      p.pq = 0;
      p.pStart = Date.now();
      void this.savePlayer(p);
    }
    safeSend(ws, JSON.stringify({ type: "rejoined", playerId: p.id, nickname: p.nick, name: p.name ?? p.nick, sid: p.sid ?? "", comp: comp || undefined, ...this.playerState(p), names: s.status === "lobby" ? this.lobbyNames() : undefined }));
    this.rosterChanged();
  }

  /**
   * Lúc người này bắt đầu mất mạng, nếu biết: lúc kết nối bị đóng, hoặc (kết nối "treo" mà server chưa biết)
   * lúc server nhận "ping" cuối cùng cộng một nhịp. Trả về null nếu vẫn đang kết nối bình thường.
   */
  private goneSince(p: PlayerState, now: number, skip?: WebSocket): number | null {
    if (p.goneAt !== undefined) return p.goneAt;
    let last = 0;
    let open = false;
    for (const w of this.ctx.getWebSockets()) {
      if (w === skip || w.readyState !== 1) continue;
      const a = w.deserializeAttachment() as Attachment | null;
      if (a?.role !== "player" || a.playerId !== p.id) continue;
      open = true;
      last = Math.max(last, a.at ?? 0, this.ctx.getWebSocketAutoResponseTimestamp(w)?.getTime() ?? 0);
    }
    return open && last && now - last > 8000 ? last + 5000 : null; // máy khách ping mỗi 5 giây: im quá 8 giây là kết nối đã treo
  }

  /** Thời gian được trả lại cho câu hiện tại, tính đến lúc `now` (0 nếu không đủ điều kiện). */
  private offlineGrant(p: PlayerState, now: number, skip?: WebSocket): number {
    const s = this.s!;
    const i = p.pq ?? -1;
    if (s.mode !== "self" || s.status !== "running" || p.done || i < 0 || p.closed === i || this.ansOf(p.id)[this.qi(p, i)]) return 0;
    const lim = this.limitMs(this.qi(p, i));
    const start = this.goneSince(p, now, skip);
    if (lim === null || start === null) return 0;
    const from = Math.max(start, p.pStart ?? now);
    if (from >= (p.pStart ?? now) + lim || now - from < OFFLINE_MIN_GAP_MS) return 0; // mất mạng sau khi hết giờ, hoặc quá ngắn
    return Math.max(0, Math.min(now - from, OFFLINE_COMP_PER_Q_MS - (p.compQ ?? 0), OFFLINE_COMP_TOTAL_MS - (p.compTotal ?? 0)));
  }

  /** Khi nối lại: ghi nhận lần mất mạng và trả lại thời gian đã trôi của câu đang làm. Trả về số mili giây được bù. */
  private compensateOffline(p: PlayerState, ws: WebSocket): number {
    const s = this.s!;
    const now = Date.now();
    const start = s.mode === "self" && s.status === "running" ? this.goneSince(p, now, ws) : null;
    const grant = this.offlineGrant(p, now, ws);
    p.goneAt = undefined;
    if (start === null || now - start < OFFLINE_MIN_GAP_MS) return 0;
    p.offN = (p.offN ?? 0) + 1;
    p.offMs = (p.offMs ?? 0) + (now - start);
    if (grant > 0) {
      p.pStart = (p.pStart ?? now) + grant;
      p.compQ = (p.compQ ?? 0) + grant;
      p.compTotal = (p.compTotal ?? 0) + grant;
    }
    void this.savePlayer(p);
    this.markDashDirty();
    return grant;
  }

  // ---------- Host ----------

  private async onHost(ws: WebSocket, msg: Record<string, unknown>): Promise<void> {
    const s = this.s!;
    switch (msg.type) {
      case "start":
        if (s.status === "lobby" && Object.keys(s.players).length > 0) {
          if (s.mode === "self") await this.startSelf();
          else await this.nextQuestion();
        }
        break;
      // Lệnh kèm số câu hiện tại: gửi lại hoặc đến muộn (mạng chậm) cũng không làm nhảy câu hai lần
      case "next":
        if (s.status === "reveal" && (msg.pos === undefined || msg.pos === s.pos)) await this.nextQuestion();
        break;
      case "skip":
        if (s.status === "question" && (msg.pos === undefined || msg.pos === s.pos)) await this.reveal();
        break;
      case "end":
        if (s.status !== "finished") await this.finish();
        break;
      case "watermark":
        s.aiNote = aiOn(s); // phòng chưa đặt riêng thì chốt lại trước, để tắt watermark không kéo theo lời nhắc AI
        s.watermark = !!msg.on;
        await this.save();
        this.broadcast({ type: "watermark", on: s.watermark }); // học sinh và mọi cửa sổ giảng viên đang mở đều cập nhật ngay
        break;
      case "aiNote":
        s.aiNote = !!msg.on;
        await this.save();
        this.broadcast({ type: "aiNote", on: s.aiNote });
        break;
      case "lock":
        s.locked = !!msg.locked;
        await this.save();
        break;
      case "kick": {
        const p = typeof msg.playerId === "string" ? s.players[msg.playerId] : undefined;
        if (!p) break;
        p.kicked = true;
        await this.save();
        if (s.mode === "self") await this.savePlayer(p);
        for (const other of this.ctx.getWebSockets()) {
          const a = other.deserializeAttachment() as Attachment;
          if (a.role === "player" && a.playerId === p.id) other.close(4000, "kicked");
        }
        this.rosterChanged();
        await this.maybeRevealEarly(); // người bị loại chưa trả lời không được làm kẹt câu hỏi
        break;
      }
    }
  }

  // ---------- Người chơi ----------

  private async onPlayer(ws: WebSocket, playerId: string, msg: Record<string, unknown>): Promise<void> {
    const s = this.s!;
    const p = s.players[playerId];
    if (!p || p.kicked) return void ws.close(4000, "kicked");
    if (msg.type === "away") return this.onAway(p, msg);
    if (msg.type === "shot") return this.onShot(p);
    if (msg.type === "review") return this.onReview(ws, p);
    if (s.mode === "self") return this.onSelfPlayer(ws, p, msg);
    if (msg.type !== "answer") return; // mọi tin khác từ học sinh bị bỏ qua

    const now = Date.now();
    if (s.status !== "question" || msg.pos !== s.pos) return;
    // Chỉ nhận đáp án đầu tiên, nhưng báo nhận lại: tin "ack" lần trước có thể đã bị mất do mạng yếu
    if (this.answers.has(playerId)) return void safeSend(ws, JSON.stringify({ type: "ack", pos: s.pos }));
    if (!Array.isArray(msg.response) || msg.response.length > 8) return;
    if (!msg.response.every((x) => typeof x === "string" && x.length <= 100)) return;

    const q = s.quiz[s.pos];
    // Đồng hồ của SERVER, có bù độ trễ mạng tối đa MAX_COMPENSATION_MS theo số do máy học sinh báo (xem creditedElapsed)
    const elapsedMs = creditedElapsed(now - s.startedAt, msg.clientMs);
    const limitMs = q.timeLimitSec === null ? null : q.timeLimitSec * 1000;
    if (!isWithinDeadline(elapsedMs, limitMs)) {
      return void safeSend(ws, JSON.stringify({ type: "late", pos: s.pos }));
    }
    const isCorrect = judge(msg.response as string[], q.correct);
    const res = computeScore({
      isCorrect,
      basePoints: q.points,
      timeLimitMs: limitMs,
      elapsedMs,
      streakBefore: p.streak,
      timeBonus: s.timeBonus,
      streakBonus: s.streakBonus,
    });
    const rec: AnswerRec = {
      response: msg.response as string[],
      elapsedMs,
      points: res.points,
      base: res.base,
      timeBonus: res.timeBonus,
      streakBonus: res.streakBonus,
      correct: isCorrect,
    };
    this.answers.set(playerId, rec);
    if (isCorrect && elapsedMs < FAST_ANSWER_MS) p.fast = (p.fast ?? 0) + 1;
    p.score += res.points;
    p.timeMs = (p.timeMs ?? 0) + elapsedMs;
    p.streak = res.streakAfter;
    p.bestStreak = Math.max(p.bestStreak, p.streak);
    rec.ps = { score: p.score, streak: p.streak, bestStreak: p.bestStreak, timeMs: p.timeMs ?? 0, fast: p.fast ?? 0 };
    await this.persistAnswers(); // 1 lượt ghi; không ghi lại cả trạng thái phòng (điểm đã nằm trong `ps`)

    // ack không tiết lộ đúng/sai
    safeSend(ws, JSON.stringify({ type: "ack", pos: s.pos }));

    this.sendRosterSoon(); // host thấy "đã trả lời x/N"
    // Nếu mọi người đang kết nối đều đã trả lời thì lộ đáp án sớm
    await this.maybeRevealEarly();
  }

  // ---------- Máy trạng thái ----------

  private async persistAnswers(): Promise<void> {
    await this.ctx.storage.put("ans", Object.fromEntries(this.answers));
  }

  private async nextQuestion(): Promise<void> {
    const s = this.s!;
    if (s.pos + 1 >= s.quiz.length) return this.finish();
    if (this.legacyAns.length) {
      await this.ctx.storage.delete(this.legacyAns);
      this.legacyAns = [];
    }
    if (this.answers.size) {
      this.answers.clear();
      await this.persistAnswers();
    }

    s.pos += 1;
    s.status = "question";
    s.startedAt = Date.now();
    if (s.pos === 0) s.firstStartedAt = s.startedAt;
    const limit = s.quiz[s.pos].timeLimitSec;
    s.endsAt = limit === null ? null : s.startedAt + limit * 1000;
    await this.save();
    // Câu không giới hạn thời gian: không đặt báo thức; kết thúc khi mọi người đã trả lời hoặc host bấm "Kết thúc câu"
    if (s.endsAt === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(s.endsAt + GRACE_MS + MAX_COMPENSATION_MS); // chờ thêm để nhận đáp án đến muộn do mạng yếu
    this.sendQuestionAll();
    this.sendRoster();
  }

  private async reveal(): Promise<void> {
    const s = this.s!;
    if (s.status !== "question") return;
    const q = s.quiz[s.pos];
    s.status = "reveal";

    // Người không trả lời: chuỗi về 0
    // và bị tính đủ thời gian giới hạn của câu (câu không giới hạn thời gian thì không tính), để bỏ câu không thành lợi thế khi xếp hạng
    const limit = q.timeLimitSec === null ? 0 : q.timeLimitSec * 1000;
    for (const p of Object.values(s.players)) {
      if (this.answers.has(p.id)) continue;
      p.streak = 0;
      p.timeMs = (p.timeMs ?? 0) + limit;
    }
    await this.save();
    await this.logAnswers(); // lưu đáp án câu này để cuối buổi ghi báo cáo vào D1
    await this.ctx.storage.deleteAlarm();

    // Host: đáp án + thống kê + top 5. Học sinh: chỉ đáp án và giải thích (thứ hạng riêng của mình nằm trong tin "result").
    const d = this.revealData();
    const forHost = JSON.stringify(d.forHost);
    const forPlayers = JSON.stringify(d.forPlayers);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment;
      if (a.role === "host") safeSend(ws, forHost);
      else if (a.role === "player") safeSend(ws, forPlayers);
    }
    // Kết quả riêng từng người (tin đi xuống miễn phí trên Durable Object)
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment;
      if (a.role !== "player") continue;
      const p = s.players[a.playerId];
      if (p) safeSend(ws, JSON.stringify(d.resultFor(p)));
    }
  }

  /** Dữ liệu màn kết quả của câu hiện tại. Tính lại từ đáp án đã lưu nên người nối lại giữa chừng cũng nhận đủ. */
  private revealData() {
    const s = this.s!;
    const q = s.quiz[s.pos];
    const stats: Record<string, number> = {};
    for (const a of this.answers.values()) for (const r of a.response) stats[r] = (stats[r] ?? 0) + 1;
    const ranked = this.ranking();
    const rankOf = new Map(ranked.map((p, i) => [p.id, i + 1]));
    const base = { type: "reveal", pos: s.pos, correct: q.correct, explanation: q.explanation ?? null, count: ranked.length };
    return {
      forHost: { ...base, stats, top5: ranked.slice(0, 5).map((p) => ({ nick: p.nick, score: p.score, timeMs: p.timeMs ?? 0 })) },
      forPlayers: { ...base, stats: {} as Record<string, number> },
      resultFor: (p: PlayerState) => {
        const rec = this.answers.get(p.id);
        return {
          type: "result",
          correct: rec?.correct ?? false,
          answered: !!rec,
          points: rec?.points ?? 0,
          base: rec?.base ?? 0,
          timeBonus: rec?.timeBonus ?? 0,
          streakBonus: rec?.streakBonus ?? 0,
          streak: p.streak,
          score: p.score,
          rank: rankOf.get(p.id) ?? null,
        };
      },
    };
  }

  private podium() {
    return this.ranking().slice(0, 3).map((p) => ({ nick: p.nick, score: p.score, timeMs: p.timeMs ?? 0 }));
  }

  private async finish(): Promise<void> {
    const s = this.s!;
    // Kết thúc sớm: câu chưa xong cũng tính đủ thời gian giới hạn, để người bỏ dở không đứng trên người làm đủ khi bằng điểm
    if (s.mode === "self" && s.status === "running") {
      for (const p of this.activePlayers()) {
        if (p.done) continue;
        const from = this.completed(p);
        for (let i = from; i < s.quiz.length; i++) p.timeMs = (p.timeMs ?? 0) + (this.limitMs(this.qi(p, i)) ?? 0);
        await this.savePlayer(p);
      }
    } else if (s.status === "question") {
      const lim = (s.quiz[s.pos].timeLimitSec ?? 0) * 1000;
      for (const p of this.activePlayers()) if (!this.answers.has(p.id)) p.timeMs = (p.timeMs ?? 0) + lim;
    }
    s.status = "finished";
    await this.logAnswers(); // câu đang chơi dở khi bấm "Kết thúc" cũng được ghi
    await this.save();
    await this.ctx.storage.deleteAlarm();
    {
      const podium = this.podium();
      const ranked = this.ranking();
      const count = ranked.length;
      for (const ws of this.ctx.getWebSockets()) {
        const a = ws.deserializeAttachment() as Attachment;
        if (a.role === "host") safeSend(ws, JSON.stringify({ type: "final", podium, count }));
        else if (a.role === "player") {
          const i = ranked.findIndex((x) => x.id === a.playerId);
          // Mỗi người nhận thêm hạng và điểm của riêng mình (chế độ tự làm: học sinh đang làm dở cũng thấy kết quả cuối)
          safeSend(ws, JSON.stringify({ type: "final", podium, count, rank: i >= 0 ? i + 1 : null, score: i >= 0 ? ranked[i].score : 0, timeMs: i >= 0 ? ranked[i].timeMs ?? 0 : 0 }));
        }
      }
    }
    // Ghi báo cáo sau khi đã báo kết quả cho mọi người: D1 chậm hay lỗi cũng không làm chậm lớp học
    await this.saveReport();
  }

  /** Ghi báo cáo; ghi được rồi mới hẹn giờ xóa phòng, để báo cáo chưa lưu không bị mất theo. */
  private async saveReport(): Promise<void> {
    if (await this.persistReport()) await this.ctx.storage.setAlarm(Date.now() + ROOM_KEEP_MS);
    else await this.scheduleReportRetry();
  }

  /** Xóa mọi dữ liệu của phòng (họ tên, MSSV, đáp án, danh sách lớp). Sau đó PIN này như chưa từng có phòng. */
  private async wipe(): Promise<void> {
    this.s = null;
    this.roster = null;
    this.rosterMap = null;
    this.answers.clear();
    this.selfAns.clear();
    this.ord.clear();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, "room closed");
  }

  private async logAnswers(): Promise<void> {
    const s = this.s!;
    if (s.pos < 0) return;
    await this.ctx.storage.put(`log:${s.pos}`, [...this.answers.entries()].map(([id, { ps: _ps, ...r }]) => [id, r]));
  }

  /** Ghi buổi chơi vào D1 (kho báo cáo). Ghi lại nhiều lần vẫn ra cùng kết quả. Trả về false nếu lỗi để thử lại. */
  private async persistReport(): Promise<boolean> {
    const s = this.s!;
    const db = this.env.DB;
    const self = s.mode === "self";
    // Số câu đã chơi: cả lớp cùng làm = câu hiện tại; tự làm = câu xa nhất mà có người đã được giao
    // (tự làm + đảo câu: mỗi người làm một thứ tự khác nhau nên tính cả đề, câu chưa ai tới thì ghi là chưa trả lời)
    const started = Math.max(-1, ...Object.values(s.players).map((p) => p.pq ?? -1)) + 1;
    const played = self ? (s.shuffleQ ? (started > 0 ? s.quiz.length : 0) : started) : s.pos + 1;
    if (!db || !s.meta || played <= 0) { s.reportSaved = true; await this.save(); return true; } // không có D1 hoặc chưa chơi câu nào
    try {
      const perQ: (Map<string, AnswerRec> | null)[] = [];
      if (!self) {
        const logs = await this.ctx.storage.list<[string, AnswerRec][]>({ prefix: "log:" });
        for (let i = 0; i < played; i++) perQ.push(logs.has(`log:${i}`) ? new Map(logs.get(`log:${i}`)!) : null);
      }
      const ranked = this.ranking();
      const m = s.meta;
      const now = Date.now();
      const stmts: D1PreparedStatement[] = [
        db.prepare("DELETE FROM sessions WHERE id = ?").bind(m.sessionId),
        db
          .prepare(
            "INSERT INTO sessions (id, owner_id, quiz_id, title, pin, settings, quiz_snapshot, question_count, played_count, player_count, created_at, started_at, finished_at, roster_name, roster_snapshot) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          )
          .bind(m.sessionId, m.ownerId ?? "teacher", m.quizId, m.title, m.pin, JSON.stringify({ watermark: wmOn(s), aiNote: aiOn(s), timeBonus: s.timeBonus, streakBonus: s.streakBonus, mode: s.mode ?? "live", shuffleQuestions: !!s.shuffleQ, shuffleOptions: !!s.shuffleO, trackAway: !!s.track, shield: !!s.shield, autoNext: s.autoNext ?? 0, reveal: s.reveal ?? "now" }), JSON.stringify(s.quiz), s.quiz.length, played, ranked.length, m.createdAt, s.firstStartedAt ?? null, now, this.roster?.name ?? "", this.roster ? JSON.stringify(this.roster.students) : ""),
      ];
      // Nhiều người chơi trong một lệnh
      const rows = ranked.map((p, i) => {
        const answers = Array.from({ length: played }, (_, i) => {
          const a = self ? this.selfAns.get(p.id)?.[i] : perQ[i]?.get(p.id);
          return a ? { r: a.response, c: a.correct ? 1 : 0, ms: a.elapsedMs, p: a.points } : null;
        });
        const correctCount = answers.filter((a) => a?.c).length;
        const flags: Record<string, unknown> = {};
        if (p.awayN) flags.away = [p.awayN, Math.round((p.awayMs ?? 0) / 1000), [...(p.awayQs ?? [])].sort((a, b) => a - b)]; // [số lần, tổng giây, các câu]
        if (p.fast) flags.fast = p.fast;
        if (p.shots) flags.shot = p.shots;
        if (p.offN) flags.off = [p.offN, Math.round((p.offMs ?? 0) / 1000)];
        return [p.id, m.sessionId, p.alias ?? (p.name ? "" : p.nick), p.name ?? "", p.sid ?? "", p.score, i + 1, p.bestStreak, correctCount, JSON.stringify(answers), Math.round(p.timeMs ?? 0), JSON.stringify(flags)];
      });
      for (let i = 0; i < rows.length; i += 8) {
        const chunk = rows.slice(i, i + 8); // 12 tham số mỗi người, giới hạn 100 tham số mỗi lệnh => 8 người/lệnh
        stmts.push(
          db
            .prepare(`INSERT INTO players (id, session_id, nickname, student_name, student_id, score, rank, best_streak, correct_count, answers, time_ms, flags) VALUES ${chunk.map(() => "(?,?,?,?,?,?,?,?,?,?,?,?)").join(",")}`)
            .bind(...chunk.flat()),
        );
      }
      await db.batch(stmts);
      s.reportSaved = true;
      await this.save();
      return true;
    } catch (e) {
      console.error("ghi báo cáo vào D1 lỗi", e);
      return false;
    }
  }

  private async scheduleReportRetry(): Promise<void> {
    const s = this.s!;
    s.reportTries = (s.reportTries ?? 0) + 1;
    await this.save();
    // Thử lại thưa dần (5 giây → tối đa 5 phút/lần, khoảng 2 giờ) để D1 trục trặc tạm thời không làm mất báo cáo
    if (s.reportTries <= 30) await this.ctx.storage.setAlarm(Date.now() + Math.min(300_000, 5_000 * s.reportTries));
  }

  async alarm(): Promise<void> {
    const s = this.s;
    if (!s) return;
    if (s.status === "finished") {
      return s.reportSaved ? this.wipe() : this.saveReport();
    }
    if (this.idle) return this.finish(); // bỏ quên
    if (s.status === "question") await this.reveal();
    else if (s.status === "running") this.sendDash(); // tự làm: báo thức chỉ để gộp cập nhật bảng theo dõi (mỗi giây một lần)
    else if (s.status === "lobby" && this.lobbyDirty) {
      this.lobbyDirty = false;
      this.broadcast({ type: "lobby", count: this.activePlayers().length, names: this.lobbyNames() });
      this.sendRoster();
    }
    await this.armIdle();
  }

  // ---------- Hỗ trợ ----------

  private markLobbyDirty(): void {
    // Gộp cập nhật phòng chờ: tối đa ~1 tin chung mỗi giây
    if (this.s?.status !== "lobby" || this.lobbyDirty) return;
    this.lobbyDirty = true;
    void this.ctx.storage.setAlarm(Date.now() + 1000); // gộp: tối đa ~1 tin danh sách mỗi giây dù nhiều người vào cùng lúc
  }

  /** Danh sách người chơi cho host: tên, đang kết nối không, đã trả lời câu hiện tại chưa. */
  private sendRoster(target?: WebSocket): void {
    if (!this.s) return;
    const online = new Set(this.connectedPlayerIds());
    const players = this.activePlayers()
      .sort((a, b) => a.nick.localeCompare(b.nick))
      .map((p) => ({ id: p.id, nick: p.nick, name: p.name ?? p.nick, sid: p.sid ?? "", alias: p.alias ?? "", connected: online.has(p.id), answered: this.answers.has(p.id), away: p.awayN ?? 0, fast: p.fast ?? 0, shots: p.shots ?? 0 }));
    const text = JSON.stringify({
      type: "roster",
      players,
      answered: players.filter((p) => p.connected && p.answered).length,
      total: players.filter((p) => p.connected).length,
    });
    if (target) return void safeSend(target, text);
    this.rosterAt = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      if ((ws.deserializeAttachment() as Attachment).role === "host") safeSend(ws, text);
    }
  }

  /**
   * Như sendRoster nhưng phòng đông (từ ROSTER_BIG_ROOM người) thì gửi tối đa 2 lần mỗi giây, lần cuối luôn được gửi bù.
   * Phòng nhỏ giữ nguyên: gửi ngay mỗi lần (cập nhật tức thì "đã trả lời x/N").
   */
  private sendRosterSoon(): void {
    if (!this.s) return;
    const wait = this.activePlayers().length < ROSTER_BIG_ROOM ? 0 : ROSTER_MIN_GAP_MS - (Date.now() - this.rosterAt);
    if (wait <= 0 && !this.rosterTimer) return this.sendRoster();
    if (this.rosterTimer) return;
    this.rosterTimer = setTimeout(() => { this.rosterTimer = null; this.sendRoster(); }, Math.max(0, wait));
  }

  /** Người chơi vào/ra/bị loại: ở phòng chờ gộp mỗi giây một lần, các giai đoạn khác gửi ngay. */
  private rosterChanged(): void {
    if (this.s?.status === "lobby") this.markLobbyDirty();
    else if (this.s?.status === "running") this.markDashDirty();
    else this.sendRosterSoon();
  }

  /** Lộ đáp án sớm khi mọi người còn kết nối đều đã trả lời (có ít nhất một người). */
  private async maybeRevealEarly(): Promise<void> {
    if (this.s?.status !== "question") return;
    const ids = this.connectedPlayerIds();
    if (ids.length > 0 && ids.every((id) => this.answers.has(id))) await this.reveal();
  }

  /** Tên những người đang trong phòng (theo thứ tự vào) để học sinh thấy ai cùng chờ ở sảnh. Chỉ gửi tên, không gửi mã người chơi. */
  private lobbyNames(): string[] {
    return this.activePlayers().slice(0, LOBBY_NAMES_MAX).map((p) => p.nick);
  }

  private activePlayers(): PlayerState[] {
    return Object.values(this.s!.players).filter((p) => !p.kicked);
  }

  private ranking(): PlayerState[] {
    // Điểm cao hơn xếp trên; bằng điểm thì ai dùng ít thời gian hơn xếp trên; bằng cả hai thì theo tên
    return this.activePlayers().sort((a, b) => b.score - a.score || (a.timeMs ?? 0) - (b.timeMs ?? 0) || a.nick.localeCompare(b.nick));
  }

  private connectedPlayerIds(): string[] {
    const ids = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== 1) continue; // chỉ tính kết nối đang mở (không tính đang đóng)
      const a = ws.deserializeAttachment() as Attachment;
      if (a.role === "player" && !this.s!.players[a.playerId]?.kicked) ids.add(a.playerId);
    }
    return [...ids];
  }

  private broadcast(obj: unknown): void {
    const text = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment;
      if (a.role !== "anon") safeSend(ws, text);
    }
  }

  /** Câu hỏi gửi xuống client: KHÔNG có đáp án đúng. */
  private publicQuestion(p?: PlayerState) {
    const s = this.s!;
    const q = s.quiz[s.pos];
    return {
      pos: s.pos,
      total: s.quiz.length,
      qtype: q.type,
      prompt: q.prompt,
      options: p ? this.optsFor(p, s.pos) : q.options, // giảng viên luôn thấy thứ tự gốc; mỗi học sinh có thể thấy thứ tự riêng
      timeLimitSec: q.timeLimitSec,
      endsAt: s.endsAt,
      serverNow: Date.now(),
    };
  }

  /** Đáp án của câu qi theo thứ tự riêng của học sinh p (id đáp án giữ nguyên, chỉ đổi vị trí). */
  private optsFor(p: PlayerState, qi: number) {
    const s = this.s!;
    return optionsFor(s.quiz[qi], !!s.shuffleO, `${s.seed}|${p.id}|${qi}`);
  }

  /** Gửi câu hỏi hiện tại: giảng viên thấy thứ tự gốc, mỗi học sinh thấy thứ tự đáp án riêng (nếu bật đảo). */
  private sendQuestionAll(): void {
    const s = this.s!;
    if (!s.shuffleO) return this.broadcast({ type: "question", ...this.publicQuestion() });
    const host = JSON.stringify({ type: "question", ...this.publicQuestion() });
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment;
      if (a.role === "host") safeSend(ws, host);
      else if (a.role === "player") {
        const p = s.players[a.playerId];
        if (p) safeSend(ws, JSON.stringify({ type: "question", ...this.publicQuestion(p) }));
      }
    }
  }

  /** Số thứ tự câu trong đề mà học sinh p làm ở bước step (tự làm + đảo câu: mỗi người một thứ tự). */
  private qi(p: PlayerState, step: number): number {
    const s = this.s!;
    if (!s.shuffleQ || s.mode !== "self") return step;
    let o = this.ord.get(p.id);
    if (!o) this.ord.set(p.id, (o = permutation(s.quiz.length, `${s.seed}|${p.id}|q`)));
    return o[step] ?? step;
  }

  private publicState() {
    const s = this.s!;
    return {
      status: s.status,
      locked: s.locked,
      track: !!s.track,
      shield: !!s.shield,
      watermark: wmOn(s),
      aiNote: aiOn(s),
      autoNext: s.autoNext ?? 0,
      flat: !s.timeBonus && !s.streakBonus, // điểm cố định: mỗi câu đúng chỉ được điểm cơ bản của câu
      showAns: s.reveal ?? "now", // (không đặt tên "reveal": trùng với dữ liệu hiện đáp án trong tin hostReady/rejoined)
      shuffleQ: !!s.shuffleQ,
      shuffleO: !!s.shuffleO,
      pos: s.pos,
      total: s.quiz.length,
      count: this.activePlayers().length,
      roster: this.roster ? { name: this.roster.name, total: this.roster.students.length } : null,
      mode: s.mode ?? "live",
    };
  }

  private playerState(p: PlayerState) {
    const s = this.s!;
    if (s.mode === "self") return this.selfPlayerState(p);
    const ranked = this.ranking();
    const d = s.status === "reveal" ? this.revealData() : null;
    return {
      ...this.publicState(),
      score: p.score,
      timeMs: p.timeMs ?? 0,
      streak: p.streak,
      rank: ranked.findIndex((x) => x.id === p.id) + 1,
      answered: this.answers.has(p.id),
      // Gửi đủ để vào lại giữa chừng thấy đúng màn hình: câu hỏi, kết quả câu vừa xong, hoặc bục vinh danh
      question: s.status === "question" || s.status === "reveal" ? this.publicQuestion(p) : null,
      reveal: d ? d.forPlayers : null,
      result: d ? d.resultFor(p) : null,
      podium: s.status === "finished" ? this.podium() : null,
    };
  }

  /** Học sinh báo vừa rời màn hình làm bài ms mili giây (chuyển tab, mở ứng dụng khác...). Chỉ ghi nhận, không trừ điểm. */
  private async onAway(p: PlayerState, msg: Record<string, unknown>): Promise<void> {
    const s = this.s!;
    if (!s.track) return;
    const ms = typeof msg.ms === "number" && Number.isFinite(msg.ms) ? Math.min(Math.max(0, Math.round(msg.ms)), 3_600_000) : 0;
    if (ms < 1000) return;
    let qi: number;
    if (s.mode === "self") {
      if (s.status !== "running" || p.done || (p.pq ?? -1) < 0) return;
      qi = this.qi(p, p.pq!);
    } else {
      if (s.status !== "question" && s.status !== "reveal") return; // quay lại sau khi hết giờ vẫn được tính cho câu vừa rồi
      qi = s.pos;
    }
    p.awayN = (p.awayN ?? 0) + 1;
    p.awayMs = (p.awayMs ?? 0) + ms;
    const qs = (p.awayQs ??= []);
    if (!qs.includes(qi) && qs.length < 200) qs.push(qi);
    // Chỉ là tín hiệu tham khảo: không ghi storage ngay (mỗi lần chuyển tab sẽ tốn một lượt ghi, 70 người nhân lên rất nhanh).
    // Giá trị nằm trong bộ nhớ và được ghi cùng lượt lưu kế tiếp (trả lời/giao câu/hiện đáp án).
    if (s.mode === "self") this.markDashDirty();
    else this.sendRosterSoon();
  }

  /** Máy học sinh báo vừa bấm phím chụp màn hình / in trang khi đang xem câu hỏi. Chỉ ghi nhận, không trừ điểm. */
  private async onShot(p: PlayerState): Promise<void> {
    const s = this.s!;
    if (!s.shield) return;
    if (s.mode === "self") {
      if (s.status !== "running" || p.done || (p.pq ?? -1) < 0) return;
    } else if (s.status !== "question" && s.status !== "reveal") return;
    if ((p.shots ?? 0) >= 99) return;
    p.shots = (p.shots ?? 0) + 1;
    if (s.mode === "self") this.markDashDirty();
    else this.sendRosterSoon();
  }

  // =====================================================================
  // Chế độ tự làm bài: mỗi học sinh có câu hiện tại, đồng hồ và đáp án riêng.
  // Server giao từng câu khi học sinh bấm "Câu tiếp"; đáp án đúng chỉ gửi sau khi người đó đã trả lời hoặc hết giờ.
  // =====================================================================

  private ansOf(id: string): (AnswerRec | null)[] {
    let a = this.selfAns.get(id);
    if (!a) this.selfAns.set(id, (a = []));
    return a;
  }

  private async savePlayer(p: PlayerState): Promise<void> {
    await this.ctx.storage.put(`pl:${p.id}`, { p, a: this.ansOf(p.id) });
  }

  private limitMs(i: number): number | null {
    const t = this.s!.quiz[i].timeLimitSec;
    return t === null ? null : t * 1000;
  }

  /** Câu hiện tại của người này đã xong phần làm chưa (đã trả lời, đã chốt, hoặc đã quá hạn nhận đáp án). */
  private settled(p: PlayerState): boolean {
    const i = p.pq ?? -1;
    if (i < 0 || p.done) return false;
    if (this.ansOf(p.id)[this.qi(p, i)] || p.closed === i) return true;
    const lim = this.limitMs(this.qi(p, i));
    if (lim !== null && Date.now() > (p.pStart ?? 0) + lim + GRACE_MS + MAX_COMPENSATION_MS + this.offlineGrant(p, Date.now())) {
      this.closeQuestion(p, i); // bỏ qua: chuỗi đúng về 0, tính đủ thời gian giới hạn
      return true;
    }
    return false;
  }

  /** Chốt câu i của người này mà không có đáp án được tính (hết giờ hoặc đáp án đến quá muộn). Chỉ chốt một lần. */
  private closeQuestion(p: PlayerState, i: number): void {
    if (p.closed === i) return;
    p.closed = i;
    p.streak = 0;
    const lim = this.limitMs(this.qi(p, i));
    if (lim !== null) p.timeMs = (p.timeMs ?? 0) + lim;
  }

  private completed(p: PlayerState): number {
    if (p.done) return this.s!.quiz.length;
    const i = p.pq ?? -1;
    return i < 0 ? 0 : i + (this.settled(p) ? 1 : 0);
  }

  private selfQuestion(p: PlayerState) {
    const s = this.s!;
    const i = p.pq!; // bước thứ i của người này (hiện "Câu i+1/N")
    const qi = this.qi(p, i); // câu thật trong đề
    const q = s.quiz[qi];
    const lim = this.limitMs(qi);
    return {
      pos: i,
      total: s.quiz.length,
      qtype: q.type,
      prompt: q.prompt,
      options: this.optsFor(p, qi),
      timeLimitSec: q.timeLimitSec,
      endsAt: lim === null ? null : (p.pStart ?? Date.now()) + lim,
      serverNow: Date.now(),
      self: true,
    };
  }

  private selfFeedback(p: PlayerState, i: number) {
    const s = this.s!;
    const qi = this.qi(p, i);
    const q = s.quiz[qi];
    const rec = this.ansOf(p.id)[qi] ?? null;
    const rank = this.ranking().findIndex((x) => x.id === p.id) + 1;
    if (this.hidesAnswers()) {
      // Giảng viên chọn không cho xem đáp án ngay: không gửi đáp án đúng, đúng/sai, điểm, chuỗi hay hạng (kể cả trong tin gửi cho máy học sinh)
      return {
        reveal: { type: "reveal", pos: i, hidden: true, correct: [], explanation: null, count: this.activePlayers().length, stats: {}, self: true },
        result: { type: "result", pos: i, hidden: true, answered: !!rec },
      };
    }
    return {
      reveal: { type: "reveal", pos: i, correct: q.correct, explanation: q.explanation ?? null, count: this.activePlayers().length, stats: {}, self: true },
      result: {
        type: "result",
        pos: i,
        correct: rec?.correct ?? false,
        answered: !!rec,
        points: rec?.points ?? 0,
        base: rec?.base ?? 0,
        timeBonus: rec?.timeBonus ?? 0,
        streakBonus: rec?.streakBonus ?? 0,
        streak: p.streak,
        score: p.score,
        rank: rank || null,
      },
    };
  }

  /** Chế độ tự làm và giảng viên chọn không hiện đáp án ngay: học sinh chưa làm xong thì chưa thấy đáp án, đúng/sai, điểm. */
  private hidesAnswers(): boolean {
    const s = this.s!;
    return s.mode === "self" && (s.reveal ?? "now") !== "now";
  }

  /** Xem lại bài: từng câu theo thứ tự học sinh đã làm, kèm đáp án đúng và giải thích. Chỉ khi đã làm xong (hoặc phòng đã kết thúc) và giảng viên cho phép. */
  private onReview(ws: WebSocket, p: PlayerState): void {
    const s = this.s!;
    if (s.mode !== "self" || (s.reveal ?? "now") === "never") return void safeSend(ws, JSON.stringify({ type: "review", items: null }));
    if (!p.done && s.status !== "finished") return void safeSend(ws, JSON.stringify({ type: "review", items: null }));
    const a = this.ansOf(p.id);
    const upto = p.done ? s.quiz.length : Math.min(s.quiz.length, this.completed(p));
    const items = [];
    for (let i = 0; i < upto; i++) {
      const qi = this.qi(p, i);
      const q = s.quiz[qi];
      const r = a[qi] ?? null;
      items.push({ n: i + 1, qtype: q.type, prompt: q.prompt, options: this.optsFor(p, qi), correct: q.correct, response: r?.response ?? null, ok: r?.correct ?? false, points: r?.points ?? 0, explanation: q.explanation ?? null });
    }
    safeSend(ws, JSON.stringify({ type: "review", items }));
  }

  private selfDone(p: PlayerState) {
    const ranked = this.ranking();
    const a = this.ansOf(p.id);
    return {
      type: "done",
      score: p.score,
      timeMs: p.timeMs ?? 0,
      rank: ranked.findIndex((x) => x.id === p.id) + 1 || null,
      correct: a.filter((r) => r?.correct).length,
      total: this.s!.quiz.length,
      count: ranked.length,
    };
  }

  private selfPlayerState(p: PlayerState) {
    const s = this.s!;
    const ranked = this.ranking();
    const mask = this.hidesAnswers() && !p.done && s.status === "running"; // chưa được xem điểm/hạng: không gửi
    const base = { ...this.publicState(), score: mask ? 0 : p.score, timeMs: mask ? 0 : p.timeMs ?? 0, streak: mask ? 0 : p.streak, rank: mask ? 0 : ranked.findIndex((x) => x.id === p.id) + 1, answered: false, podium: s.status === "finished" ? this.podium() : null };
    if (s.status !== "running") return { ...base, question: null, reveal: null, result: null, stage: s.status === "finished" ? "finished" : "waiting" };
    if (p.done) return { ...base, question: null, reveal: null, result: null, stage: "done", done: this.selfDone(p) };
    const i = p.pq ?? -1;
    if (i < 0) return { ...base, question: null, reveal: null, result: null, stage: "waiting" };
    if (this.settled(p)) {
      const f = this.selfFeedback(p, i);
      return { ...base, question: this.selfQuestion(p), reveal: f.reveal, result: f.result, stage: "feedback" };
    }
    return { ...base, question: this.selfQuestion(p), reveal: null, result: null, stage: "answering" };
  }

  private sendTo(playerId: string, obj: unknown): void {
    const text = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment;
      if (a.role === "player" && a.playerId === playerId) safeSend(ws, text);
    }
  }

  /** Giao câu idx cho một người; đồng hồ của người đó bắt đầu từ lúc này (đồng hồ của server). */
  private async issue(p: PlayerState, idx: number, send = true): Promise<void> {
    p.pq = idx;
    p.pStart = Date.now();
    p.compQ = 0;
    await this.savePlayer(p);
    if (send) this.sendTo(p.id, { type: "question", ...this.selfQuestion(p) });
    this.markDashDirty();
  }

  private async startSelf(): Promise<void> {
    const s = this.s!;
    s.status = "running";
    s.firstStartedAt = Date.now();
    await this.save();
    // Chỉ giao câu 1 cho người đang kết nối; người đang rớt mạng được giao khi nối lại (để giờ làm bài không trôi lúc họ offline)
    for (const id of this.connectedPlayerIds()) {
      const p = s.players[id];
      if (p) await this.issue(p, 0);
    }
    this.sendDash();
  }

  private async onSelfPlayer(ws: WebSocket, p: PlayerState, msg: Record<string, unknown>): Promise<void> {
    const s = this.s!;
    if (s.status !== "running") return;
    const now = Date.now();
    const i = p.pq ?? -1;
    const send = (o: unknown) => safeSend(ws, JSON.stringify(o));

    if (msg.type === "answer") {
      if (p.done || i < 0 || msg.pos !== i) return;
      const a = this.ansOf(p.id);
      const qi = this.qi(p, i);
      if (a[qi]) {
        // Báo nhận lại kèm kết quả: tin "ack"/kết quả trước có thể đã mất do mạng yếu
        send({ type: "ack", pos: i });
        const f = this.selfFeedback(p, i);
        send(f.reveal);
        return void send(f.result);
      }
      if (p.closed === i) return void send({ type: "late", pos: i });
      if (!Array.isArray(msg.response) || msg.response.length > 8) return;
      if (!msg.response.every((x) => typeof x === "string" && x.length <= 100)) return;
      const q = s.quiz[qi];
      const limitMs = this.limitMs(qi);
      const elapsedMs = creditedElapsed(now - (p.pStart ?? now), msg.clientMs);
      if (!isWithinDeadline(elapsedMs, limitMs)) {
        this.closeQuestion(p, i);
        await this.savePlayer(p);
        this.markDashDirty();
        return void send({ type: "late", pos: i });
      }
      const isCorrect = judge(msg.response as string[], q.correct);
      const res = computeScore({ isCorrect, basePoints: q.points, timeLimitMs: limitMs, elapsedMs, streakBefore: p.streak, timeBonus: s.timeBonus, streakBonus: s.streakBonus });
      p.timeMs = (p.timeMs ?? 0) + elapsedMs;
      a[qi] = { response: msg.response as string[], elapsedMs, points: res.points, base: res.base, timeBonus: res.timeBonus, streakBonus: res.streakBonus, correct: isCorrect };
      if (isCorrect && elapsedMs < FAST_ANSWER_MS) p.fast = (p.fast ?? 0) + 1;
      p.score += res.points;
      p.streak = res.streakAfter;
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      await this.savePlayer(p);
      send({ type: "ack", pos: i });
      const f = this.selfFeedback(p, i); // tự làm: biết đúng/sai ngay sau khi trả lời
      send(f.reveal);
      send(f.result);
      this.markDashDirty();
      return;
    }

    if (msg.type === "timeup") {
      if (p.done || i < 0 || msg.pos !== i) return;
      if (!this.ansOf(p.id)[this.qi(p, i)] && p.closed !== i) {
        const lim = this.limitMs(this.qi(p, i));
        // Chỉ chốt khi giờ của SERVER thật sự đã hết (cho lệch 0,3 giây)
        if (lim === null || now < (p.pStart ?? 0) + lim - 300) return;
        this.closeQuestion(p, i);
        await this.savePlayer(p);
        this.markDashDirty();
      }
      const f = this.selfFeedback(p, i);
      send(f.reveal);
      send(f.result);
      return;
    }

    if (msg.type === "next") {
      const pos = msg.pos;
      if (typeof pos !== "number") return;
      if (pos === i && !p.done && this.settled(p)) {
        if (i + 1 >= s.quiz.length) {
          p.done = true;
          await this.savePlayer(p);
          send(this.selfDone(p));
          this.markDashDirty();
        } else await this.issue(p, i + 1);
      } else if (p.done && pos === i) send(this.selfDone(p)); // "Câu tiếp" gửi lặp: gửi lại kết quả
      else if (pos + 1 === i) send({ type: "question", ...this.selfQuestion(p) }); // đã sang câu mới mà tin bị mất: gửi lại
    }
  }

  private markDashDirty(): void {
    if (this.s?.status !== "running") return;
    // Gộp cập nhật bảng theo dõi: tối đa khoảng một lần mỗi giây dù 70 học sinh làm cùng lúc
    if (this.dashTimer || !this.hostOnline()) return; // không có giảng viên xem thì không cần báo thức (mỗi lần đặt báo thức tốn một lượt ghi)
    this.dashTimer = true;
    void this.ctx.storage.setAlarm(Date.now() + 2000);
  }

  private dashTimer = false;

  private hostOnline(): boolean {
    return this.ctx.getWebSockets().some((w) => w.readyState === 1 && (w.deserializeAttachment() as Attachment | null)?.role === "host");
  }

  private dashData() {
    const s = this.s!;
    const online = new Set(this.connectedPlayerIds());
    const total = s.quiz.length;
    const perQ = Array.from({ length: total }, () => ({ answered: 0, correct: 0 }));
    const rows = this.ranking().map((p) => {
      let nAns = 0;
      let nOk = 0;
      this.ansOf(p.id).forEach((r, i) => {
        if (!r) return;
        nAns++;
        perQ[i].answered++;
        if (r.correct) {
          nOk++;
          perQ[i].correct++;
        }
      });
      const i = p.pq ?? -1;
      const stage = p.done ? "done" : i < 0 ? "waiting" : this.settled(p) ? "review" : "answering";
      return { id: p.id, nick: p.nick, name: p.name ?? p.nick, sid: p.sid ?? "", alias: p.alias ?? "", connected: online.has(p.id), q: i, completed: this.completed(p), answered: nAns, correct: nOk, score: p.score, timeMs: p.timeMs ?? 0, streak: p.streak, stage, away: p.awayN ?? 0, awaySec: Math.round((p.awayMs ?? 0) / 1000), fast: p.fast ?? 0, shots: p.shots ?? 0, offN: p.offN ?? 0, offSec: Math.round((p.offMs ?? 0) / 1000) };
    });
    return { type: "dash", total, rows, perQ, finished: rows.filter((r) => r.stage === "done").length, count: rows.length, connected: rows.filter((r) => r.connected).length };
  }

  private sendDash(target?: WebSocket): void {
    this.dashTimer = false;
    if (!this.s || this.s.status !== "running") return;
    const text = JSON.stringify(this.dashData());
    if (target) return void safeSend(target, text);
    for (const ws of this.ctx.getWebSockets()) {
      if ((ws.deserializeAttachment() as Attachment).role === "host") safeSend(ws, text);
    }
  }
}
