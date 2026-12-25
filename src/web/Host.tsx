import { SrAnnouncer, plain, type Notice } from "./announce";
import { useEffect, useRef, useState } from "react";
import { openSocket, type Msg } from "./lib";
import { api, ApiError, setUnauthorizedHandler } from "./api";
import { Library } from "./Library";
import { Reports } from "./Reports";
import { CreateRoom, emptyDraft, type Draft } from "./CreateRoom";
import { blankEditor, type EditorState } from "./Editor";
import { Icon, type IconName } from "./icons";
import { Dashboard, type Dash, type DashRow } from "./Dashboard";
import { endLiveText, endSelfText } from "./endWarning";
import { ThemeButton } from "./theme";
import { Leaderboard, Options, personLabel, Podium, stampQuestion, Timer, Who, type PublicQuestion, type RevealInfo } from "./ui";
import { Rich } from "./Math";
import { CopyLink, JoinQr, QrOverlay } from "./JoinQr";
import { Dots } from "./Waiting";
import { HotkeyHelp, STUDENT_KEYS, useHotkeys, type HelpGroup } from "./hotkeys";
import { UsageBanner } from "./Usage";
import { Confetti } from "./Confetti";

const KEY_STORE = "quiz:hostKey"; // bản cũ lưu thẳng mã giảng viên; giờ chỉ dùng để tự chuyển sang phiên đăng nhập
const SESSION_STORE = "quiz:hostSession";

const PIN_STORE = "quiz:hostPin";
const readStore = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

async function requestLogin(key: string): Promise<{ token?: string; error?: string }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const res = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }), signal: ctl.signal });
    if (res.status === 401) return { error: "Sai mã giảng viên." };
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after")) || 900;
      return { error: `Nhập sai quá nhiều lần nên tạm khóa. Hãy thử lại sau ${wait >= 90 ? `${Math.ceil(wait / 60)} phút` : `${wait} giây`}.` };
    }
    if (!res.ok) return { error: "Máy chủ chưa sẵn sàng, hãy thử lại sau ít phút." };
    return { token: ((await res.json()) as { token: string }).token };
  } catch {
    return { error: ctl.signal.aborted ? "Mạng chậm quá nên chưa đăng nhập được. Hãy bấm lại." : "Không kết nối được máy chủ. Kiểm tra mạng rồi bấm lại." };
  } finally {
    clearTimeout(timer);
  }
}

const dropStore = (...ks: string[]) => { for (const k of ks) { try { localStorage.removeItem(k); } catch { /* bỏ qua */ } } };

function Login(props: { message: string; onLogin: (key: string) => Promise<string | null> }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function submit(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (!key || busy) return;
    setBusy(true);
    setErr((await props.onLogin(key)) ?? "");
    setBusy(false);
  }
  return (
    <main className="screen center">
      <form className="card login" onSubmit={submit}>
        <div className="brand big"><span className="logo">P</span> PGame</div>
        <h1>Đăng nhập giảng viên</h1>
        {props.message ? <p className="warn" role="status">{props.message}</p> : null}
        <label className="field">
          <span className="label">Mã giảng viên</span>
          <input type="password" autoComplete="current-password" autoFocus value={key} onChange={(e) => setKey(e.target.value)} />
        </label>
        {err ? <p className="error" role="alert">{err}</p> : null}
        <button className="btn primary big" type="submit" disabled={!key || busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</button>
        <p className="muted small">Chỉ cần nhập một lần; trình duyệt này sẽ nhớ cho đến khi bạn chọn đăng xuất.</p>
      </form>
    </main>
  );
}

export function Host() {
  // Nhớ phòng đang chạy: giảng viên tải lại trang hoặc rớt mạng vẫn quay lại đúng phòng
  const [pin, setPin] = useState<string | null>(() => readStore(PIN_STORE));
  const [token, setToken] = useState(() => readStore(SESSION_STORE) ?? "");
  const [auth, setAuth] = useState<"checking" | "out" | "in">(() => (readStore(SESSION_STORE) || readStore(KEY_STORE) ? "checking" : "out"));
  const [loginMsg, setLoginMsg] = useState("");
  const [tab, setTab] = useState<Tab>("create");
  const created = (p: string) => { try { localStorage.setItem(PIN_STORE, p); } catch { /* bỏ qua */ } setPin(p); };
  const leave = (t?: "reports") => { dropStore(PIN_STORE); setPin(null); if (t) setTab(t); };
  // Đề đang chọn để tạo phòng và đề đang soạn nằm ở đây để chuyển tab qua lại không mất
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const createRoomWith = (d: { id: string | null; title: string; text: string }) => {
    setDraft((cur) => ({ ...cur, text: d.text, title: d.title, quizId: d.id }));
    setTab("create");
  };

  const signOut = (msg = "") => {
    dropStore(SESSION_STORE, KEY_STORE, PIN_STORE);
    setToken("");
    setPin(null);
    setEditor(null);
    setDraft(emptyDraft());
    setAuth("out");
    setLoginMsg(msg);
  };

  async function login(key: string): Promise<string | null> {
    const r = await requestLogin(key);
    if (!r.token) return r.error ?? "Không đăng nhập được.";
    try { localStorage.setItem(SESSION_STORE, r.token); } catch { /* bỏ qua */ }
    dropStore(KEY_STORE);
    setToken(r.token);
    setLoginMsg("");
    setAuth("in");
    return null;
  }

  useEffect(() => {
    setUnauthorizedHandler(() => signOut("Phiên đăng nhập đã hết hạn, hãy nhập lại mã."));
    return () => setUnauthorizedHandler(null);
  }, []);

  // Mở trang: kiểm tra phiên đã lưu. Chỉ khi máy chủ nói "không hợp lệ" mới đăng xuất; mạng yếu thì cứ vào, các lệnh sau sẽ tự thử lại.
  useEffect(() => {
    if (auth !== "checking") return;
    if (token) {
      api("/api/me", token, { timeoutMs: 8000 }).then(
        () => setAuth("in"),
        (e) => { if (!(e instanceof ApiError && e.status === 401)) setAuth("in"); },
      );
      return;
    }
    // Bản cũ lưu thẳng mã giảng viên trong trình duyệt: đổi một lần sang phiên đăng nhập rồi xóa mã đó đi
    const legacy = readStore(KEY_STORE);
    if (!legacy) return setAuth("out");
    login(legacy).then((err) => { if (err) { dropStore(KEY_STORE); setAuth("out"); } });
  }, []);

  // Phím tắt ở màn hình quản lý: Shift+1/2/3 chuyển mục, Shift+/ xem bảng phím tắt
  const [help, setHelp] = useState(false);
  useHotkeys({
    "shift+1": () => setTab("create"), "shift+2": () => setTab("library"), "shift+3": () => setTab("reports"),
    "shift+/": () => setHelp((h) => !h),
  }, auth === "in" && !pin);

  if (auth === "checking") return <main className="screen center"><p className="muted">Đang kiểm tra đăng nhập…</p></main>;
  if (auth === "out") return <Login message={loginMsg} onLogin={login} />;
  if (pin) return <HostRoom pin={pin} hostKey={token} onLeave={leave} onAuthFail={() => signOut("Phiên đăng nhập không còn hợp lệ, hãy nhập lại mã.")} />;
  return (
    <div className="tapp">
      <header className="thead">
        <div className="thead-in">
          <h1 className="brand"><span className="logo">P</span> PGame <span className="role">Giảng viên</span></h1>
          <nav className="tnav" aria-label="Chức năng">
            {TABS.map(([k, label, icon]) => (
              <button key={k} aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}>
                <Icon name={icon} size={20} /><span>{label}</span>
              </button>
            ))}
          </nav>
          <button className="btn sm ghost hkbtn" onClick={() => setHelp(true)} aria-label="Bảng phím tắt" title="Phím tắt (Shift + /)"><kbd className="kbd">?</kbd></button>
          <ThemeButton className="btn sm ghost" />
          <button className="btn sm ghost signout" onClick={() => confirm("Đăng xuất khỏi trình duyệt này?") && signOut()}><Icon name="logout" size={18} /><span>Đăng xuất</span></button>
        </div>
      </header>
      <main className="tmain">
        {tab === "create" ? <CreateRoom hostKey={token} draft={draft} setDraft={setDraft} onCreated={created} onCompose={() => { setEditor((e) => e ?? blankEditor()); setTab("library"); }} /> : null}
        {tab === "library" ? <Library hostKey={token} editor={editor} setEditor={setEditor} onCreateRoom={createRoomWith} /> : null}
        {tab === "reports" ? <Reports hostKey={token} /> : null}
      </main>
      {help ? <HotkeyHelp groups={ALL_KEYS} onClose={() => setHelp(false)} /> : null}
    </div>
  );
}

type Tab = "create" | "library" | "reports";
const MAIN_KEYS: HelpGroup[] = [{ title: "Giảng viên · chung", rows: [["Shift+1", "Tạo phòng"], ["Shift+2", "Kho bộ đề"], ["Shift+3", "Báo cáo"], ["Shift+/", "Mở/đóng bảng phím tắt"]] }];
const CREATE_KEYS: HelpGroup[] = [{ title: "Giảng viên · Tạo phòng", rows: [["Ctrl+Enter", "Tạo phòng (khi đã chọn đề)"], ["Shift+P", "Chạy thử đề đang chọn (làm thử như học sinh)"]] }];
const LIBRARY_KEYS: HelpGroup[] = [{ title: "Giảng viên · Kho bộ đề", rows: [["/", "Tìm đề"], ["Shift+N", "Soạn đề mới"], ["Esc", "Đóng menu ⋯"]] }];
const EDITOR_KEYS: HelpGroup[] = [{ title: "Giảng viên · Soạn đề", rows: [["Ctrl+S", "Lưu vào kho / cập nhật đề"], ["Ctrl+Enter", "Lưu và tạo phòng"]] }];
const ROOM_KEYS: HelpGroup[] = [{ title: "Giảng viên · Điều khiển phòng", rows: [["Space hoặc Ctrl+Enter", "Bắt đầu / Câu tiếp / Xem kết quả"], ["Ctrl+Enter", "Kết thúc câu đang chạy (cần giữ Ctrl để khỏi bấm nhầm)"], ["Shift+L", "Khóa / mở phòng"], ["Shift+Q", "Phóng to mã QR"], ["Shift+E", "Kết thúc buổi"], ["Shift+/", "Mở/đóng bảng phím tắt"], ["Esc", "Đóng cửa sổ đang mở"]] }];

/** Giảng viên xem được toàn bộ phím tắt, gồm cả của học sinh (để hướng dẫn lớp). */
const ALL_KEYS: HelpGroup[] = [...MAIN_KEYS, ...CREATE_KEYS, ...LIBRARY_KEYS, ...EDITOR_KEYS, ...ROOM_KEYS, ...STUDENT_KEYS];

const TABS: readonly (readonly [Tab, string, IconName])[] = [["create", "Tạo phòng", "play"], ["library", "Kho bộ đề", "book"], ["reports", "Báo cáo", "chart"]];

interface RosterPlayer { id: string; nick: string; name?: string; sid?: string; alias?: string; connected: boolean; answered: boolean; away?: number; fast?: number; shots?: number }

/** Danh sách người chơi của host, có nút loại. Ở phòng chờ hiện dạng thẻ tên; khi đang chơi hiện thêm trạng thái đã trả lời. */
function Roster(props: { players: RosterPlayer[]; showAnswered: boolean; onKick: (p: RosterPlayer) => void }) {
  if (props.players.length === 0) return <p className="muted">Chưa có ai vào phòng<Dots /></p>;
  return (
    <ul className="roster" aria-label="Danh sách người chơi">
      {props.players.map((p) => (
        <li key={p.id} className={p.connected ? "" : "off"}>
          <span className="nick">
            {props.showAnswered ? (p.answered ? "✓ " : "… ") : ""}
            <Who p={p} />
            {p.connected ? "" : " (mất kết nối)"}
            {p.away ? <span className="flag" title={`Đã rời màn hình làm bài ${p.away} lần`}>⚠ rời {p.away}</span> : null}
            {p.fast && p.fast >= 3 ? <span className="flag" title={`${p.fast} câu đúng trong dưới 1 giây`}>⚡ {p.fast}</span> : null}
            {p.shots ? <span className="flag" title={`${p.shots} lần bấm phím chụp màn hình / in trang`}>📷 {p.shots}</span> : null}
          </span>
          <button className="x" aria-label={`Loại ${personLabel(p)}`} title={`Loại ${personLabel(p)}`} onClick={() => props.onKick(p)}>×</button>
        </li>
      ))}
    </ul>
  );
}

type Stage = "connecting" | "lobby" | "question" | "reveal" | "running" | "finished";

function HostRoom({ pin, hostKey, onLeave, onAuthFail }: { pin: string; hostKey: string; onLeave: (tab?: "reports") => void; onAuthFail: () => void }) {
  const [stage, setStage] = useState<Stage>("connecting");
  const [count, setCount] = useState(0);
  const [rosterInfo, setRosterInfo] = useState<{ name: string; total: number } | null>(null); // danh sách lớp của phòng (nếu có)
  const [locked, setLocked] = useState(false);
  const [q, setQ] = useState<PublicQuestion | null>(null);
  const [rev, setRev] = useState<RevealInfo | null>(null);
  const [podium, setPodium] = useState<{ nick: string; score: number; timeMs: number }[]>([]);
  const [authErr, setAuthErr] = useState(false);
  const [roster, setRoster] = useState<RosterPlayer[]>([]);
  const [progress, setProgress] = useState({ answered: 0, total: 0 });
  const sock = useRef<ReturnType<typeof openSocket> | null>(null);
  const failsRef = useRef(0);
  const [online, setOnline] = useState(false);
  const [mode, setMode] = useState<"live" | "self">("live");
  const [shuffleO, setShuffleO] = useState(false);
  const [shuffleQ, setShuffleQ] = useState(false);
  const [track, setTrack] = useState(false);
  const [shield, setShield] = useState(false);
  const [watermark, setWatermark] = useState(false);
  const [aiNote, setAiNote] = useState(false);
  const [showAns, setShowAns] = useState<"now" | "end" | "never">("now");
  const [dash, setDash] = useState<Dash | null>(null);
  const [prompts, setPrompts] = useState<string[]>([]);

  useEffect(() => {
    const s = openSocket(pin, {
      onOpen: () => { failsRef.current = 0; setOnline(true); s.send({ type: "hostAuth", key: hostKey }); },
      onClose: (code, everOpened) => {
        setOnline(false);
        if (code === 1008) setAuthErr(true);
        else if (!everOpened && ++failsRef.current >= 3) {
          // Chưa vào được lần nào: hỏi máy chủ xem phòng còn không. Chỉ khi máy chủ nói "không còn" mới quay về màn tạo phòng;
          // nếu chỉ là mạng yếu (không trả lời được) thì ở lại và tiếp tục thử, không làm mất phòng đang chạy.
          fetch(`/api/rooms/${pin}/status`, { headers: { authorization: `Bearer ${hostKey}` } }).then((r) => { if (r.status === 404) onLeave(); }).catch(() => {});
        }
      },
      onMsg: (m: Msg) => {
        switch (m.type) {
          case "hostReady":
            setCount(m.count);
            setRosterInfo(m.roster ?? null);
            setLocked(m.locked);
            setMode(m.mode === "self" ? "self" : "live");
            setShuffleO(!!m.shuffleO);
            setShuffleQ(!!m.shuffleQ);
            setTrack(!!m.track);
            setShield(!!m.shield);
            setWatermark(!!m.watermark);
            setAiNote(!!m.aiNote);
            setShowAns(m.showAns === "end" || m.showAns === "never" ? m.showAns : "now");
            if (Array.isArray(m.prompts)) setPrompts(m.prompts);
            if (m.status === "lobby") setStage("lobby");
            else if (m.status === "running") setStage("running");
            else if (m.status === "question" && m.question) { setQ(stampQuestion(m.question)); setRev(null); setProgress((p) => ({ answered: 0, total: p.total })); setStage("question"); }
            else if (m.status === "finished") { setPodium(m.podium ?? []); setStage("finished"); }
            else {
              if (m.question) setQ(stampQuestion(m.question));
              setRev((m.reveal as RevealInfo | null) ?? null);
              setStage("reveal");
            }
            break;
          case "lobby": setCount(m.count); break;
          case "watermark": setWatermark(!!m.on); break;
          case "aiNote": setAiNote(!!m.on); break;
          case "dash":
            setDash(m as unknown as Dash);
            setCount(m.count);
            setStage((st) => (st === "finished" ? st : "running"));
            break;
          case "roster":
            setRoster(m.players);
            setProgress({ answered: m.answered, total: m.total });
            setCount(m.players.length);
            break;
          case "question": setQ(stampQuestion(m)); setRev(null); setProgress((p) => ({ answered: 0, total: p.total })); setStage("question"); break;
          case "reveal": setRev(m as unknown as RevealInfo); setStage("reveal"); break;
          case "final": setPodium(m.podium); setCount(m.count); setStage("finished"); break;
        }
      },
    });
    sock.current = s;
    return () => s.close();
  }, [pin, hostKey]);

  const send = (type: string, extra: object = {}) => sock.current?.send({ type, ...extra });
  const qpos = q?.pos; // lệnh next/skip kèm số câu hiện tại để gửi lại hay đến muộn cũng không nhảy câu hai lần
  const joinUrl = `${location.origin}/p/${pin}`;
  const [showQr, setShowQr] = useState(false);
  const kickRow = (r: DashRow) => { if (online && confirm(`Loại "${personLabel(r)}" khỏi phòng?`)) send("kick", { playerId: r.id }); };
  const kick = (p: RosterPlayer) => { if (online && confirm(`Loại "${personLabel(p)}" khỏi phòng?`)) send("kick", { playerId: p.id }); };

  // Thông báo cho trình đọc màn hình: mốc nửa lớp / cả lớp đã trả lời, lúc hiện đáp án, lúc kết thúc (không đọc từng người trả lời để khỏi ồn khi lớp đông)
  let notice: Notice | null = null;
  if (stage === "reveal" && rev && q) {
    const ans = q.options.map((o, i) => ({ o, i })).filter(({ o }) => rev.correct.includes(o.id)).map(({ o, i }) => `${"ABCDEFGH"[i]}, ${plain(o.text)}`).join("; ");
    notice = { key: `reveal-${q.pos}`, text: `Đã hiện đáp án câu ${q.pos + 1}. Đáp án đúng: ${ans}.${rev.top5?.[0] ? ` Dẫn đầu: ${rev.top5[0].nick}, ${rev.top5[0].score} điểm.` : ""}` };
  } else if (stage === "question" && q && progress.total > 0 && progress.answered > 0) {
    const level = progress.answered >= progress.total ? 2 : progress.answered * 2 >= progress.total ? 1 : 0;
    if (level) notice = { key: `ms-${q.pos}-${level}`, text: level === 2 ? `Cả ${progress.total} học sinh đã trả lời câu ${q.pos + 1}.` : `Một nửa lớp đã trả lời: ${progress.answered} trên ${progress.total}.` };
  } else if (stage === "finished") {
    notice = { key: "finished", text: podium[0] ? `Kết thúc. Hạng nhất: ${podium[0].nick}, ${podium[0].score} điểm.` : "Kết thúc." };
  }

  // Phím tắt trong phòng. Chuyển bước có khoảng chờ 0,7 giây để lỡ bấm đúp không nhảy hai câu; lệnh next/skip còn kèm số câu hiện tại.
  const [help, setHelp] = useState(false);
  const stageAt = useRef(0);
  useEffect(() => { stageAt.current = Date.now(); }, [stage, qpos]);
  const settled = () => Date.now() - stageAt.current > 700;
  const lockToggle = () => { if (!online || (stage !== "lobby" && stage !== "running")) return false; setLocked(!locked); send("lock", { locked: !locked }); };
  const endNow = () => {
    if (!online || stage === "finished" || stage === "connecting") return false;
    const text = mode === "self"
      ? (stage === "running" ? endSelfText(dash) : "Kết thúc buổi làm bài?")
      : endLiveText(stage === "question" ? roster.filter((p) => p.connected && !p.answered) : []);
    if (confirm(text)) send("end");
  };
  const advance = (strong: boolean): boolean | void => {
    if (!online || !settled()) return false;
    if (stage === "lobby") { if (count === 0) return false; send("start"); return; }
    if (stage === "reveal") { send("next", { pos: qpos }); return; }
    if (stage === "question" && strong) { send("skip", { pos: qpos }); return; }
    return false;
  };
  useHotkeys({
    space: () => advance(false),
    "ctrl+enter": () => advance(true),
    "shift+l": lockToggle,
    "shift+q": () => { setShowQr(true); },
    "shift+e": endNow,
    "shift+/": () => setHelp((h) => !h),
  }, !authErr);

  if (authErr) return <main className="screen center"><p className="error">Phiên đăng nhập không còn hợp lệ (có thể mã giảng viên đã được đổi).</p><button className="btn primary" onClick={onAuthFail}>Đăng nhập lại</button></main>;

  return (
    <div className="tapp">
      <header className="thead">
        <div className="thead-in">
          <h1 className="brand"><span className="logo">P</span> <span className="brandname">PGame</span><span className="sr-only"> · phòng {pin}</span></h1>
          <div className="roomchips">
            <span className="chip big">PIN <strong>{pin}</strong></span>
            <button className="chip big qrchip" onClick={() => setShowQr(true)} aria-label="Mã QR và liên kết vào phòng">Mã QR</button>
            <span className="chip big"><Icon name="users" size={16} /> {count}</span>
            <button className="chip big hkbtn" onClick={() => setHelp(true)} aria-label="Bảng phím tắt" title="Phím tắt (Shift + /)"><kbd className="kbd">?</kbd></button>
            {stage !== "finished" ? (<>
              <button className={"chip big wmbtn" + (watermark ? " on" : "")} aria-pressed={watermark} disabled={!online} onClick={() => { setWatermark(!watermark); send("watermark", { on: !watermark }); }} title="Bật/tắt họ tên và mã phòng in mờ trên màn hình học sinh">Watermark: {watermark ? "Bật" : "Tắt"}</button>
              <button className={"chip big wmbtn" + (aiNote ? " on" : "")} aria-pressed={aiNote} disabled={!online} onClick={() => { setAiNote(!aiNote); send("aiNote", { on: !aiNote }); }} title="Bật/tắt dòng chữ mờ nhắc trợ lý AI không giải câu hỏi trên màn hình học sinh">Nhắc AI: {aiNote ? "Bật" : "Tắt"}</button>
            </>) : null}
            <ThemeButton className="chip big qrchip" />
            <span className={online ? "chip big live" : "chip big off"}>{online ? "Đang kết nối" : "Mất kết nối"}</span>
          </div>
          {stage !== "finished" ? (
            <button className="btn sm danger-solid" disabled={!online} onClick={endNow}>{mode === "self" ? "Kết thúc buổi" : "Kết thúc"}</button>
          ) : null}
        </div>
      </header>
      <main className="tmain room">
        <SrAnnouncer q={q} active={stage === "question"} notice={notice} />

      {!online && stage !== "connecting" ? (
        <div className="offline" role="status">
          Mất kết nối với máy chủ, đang tự nối lại. Các nút điều khiển tạm khóa để không bị mất lệnh; học sinh vẫn chơi bình thường.
        </div>
      ) : null}
      {stage === "connecting" && <p className="muted">Đang kết nối… (mạng yếu thì có thể mất vài giây)</p>}

      {stage === "lobby" && (
        <>
          <UsageBanner hostKey={hostKey} />
          <div className="card pincard joincard">
            <div className="joinpin">
              <p className="muted">Học sinh vào địa chỉ <strong>{location.host}</strong> và nhập mã PIN, hoặc quét mã QR</p>
              <div className="pinbig">{pin}</div>
              <div className="row" style={{ justifyContent: "center" }}>
                <CopyLink url={joinUrl} />
                <button className="btn" onClick={() => setShowQr(true)}>Phóng to mã QR</button>
              </div>
              <p className="muted small joinurl">{joinUrl}</p>
              {rosterInfo ? <p className="rosterbadge" role="status">Danh sách lớp <strong>{rosterInfo.name}</strong>: đã vào <strong>{count}</strong>/{rosterInfo.total} sinh viên. Chỉ sinh viên trong danh sách vào được.</p> : null}
            </div>
            <button className="qrbtn" onClick={() => setShowQr(true)} aria-label="Quét để vào phòng. Bấm để phóng to mã QR chiếu lên màn hình">
              <JoinQr url={joinUrl} size={190} />
              <span className="muted small">Quét để vào phòng</span>
            </button>
          </div>
          <div className="card row spread">
            <div className="row" style={{ alignItems: "baseline" }}><div key={count} className="bignum wait-num" style={{ fontSize: 48 }}>{count}</div><div className="muted">người chơi</div></div>
          </div>
          {shuffleQ || shuffleO || track || shield ? (
            <p className="muted small">
              Chống gian lận đang bật: {[shuffleQ ? (mode === "self" ? "mỗi học sinh một thứ tự câu hỏi" : "đảo thứ tự câu hỏi") : "", shuffleO ? "đảo thứ tự đáp án riêng từng học sinh" : "", track ? "ghi lại việc rời màn hình" : "", shield ? "hạn chế chụp màn hình" : ""].filter(Boolean).join(", ")}.
            </p>
          ) : null}
          {mode === "self" && showAns !== "now" ? (
            <p className="muted small">Đáp án đúng: {showAns === "end" ? "học sinh chỉ thấy sau khi làm xong bài" : "ẩn với học sinh, chỉ giảng viên xem được (trong báo cáo)"}.</p>
          ) : null}
          <div className="card">
            <h2 className="h3like" style={{ marginBottom: 8 }}>Người chơi</h2>
            <Roster players={roster} showAnswered={false} onKick={kick} />
          </div>
          <div className="hostact">
            <button className="btn" disabled={!online} onClick={() => { setLocked(!locked); send("lock", { locked: !locked }); }}>
              {locked ? "Mở phòng" : "Khóa phòng"}
            </button>
            <button className="btn primary big" disabled={count === 0 || !online} onClick={() => send("start")}>{mode === "self" ? "Bắt đầu làm bài" : "Bắt đầu"}</button>
          </div>
        </>
      )}

      {stage === "running" && (
        <>
          <div className="row">
            <button className="btn" disabled={!online} onClick={() => { setLocked(!locked); send("lock", { locked: !locked }); }}>
              {locked ? "Mở phòng (cho vào muộn)" : "Khóa phòng"}
            </button>
            <span className="muted">Học sinh vào muộn vẫn làm được từ câu 1 nếu phòng đang mở.</span>
          </div>
          {shuffleQ || shuffleO || track || shield ? (
            <p className="muted small">
              Chống gian lận đang bật: {[shuffleQ ? "mỗi học sinh một thứ tự câu hỏi" : "", shuffleO ? "đảo thứ tự đáp án" : "", track ? "ghi lại việc rời màn hình (cột ⚠)" : "", shield ? "hạn chế chụp màn hình (📷)" : ""].filter(Boolean).join(", ")}.
            </p>
          ) : null}
          {dash ? <Dashboard d={dash} prompts={prompts} online={online} onKick={kickRow} /> : <p className="muted">Đang tải bảng theo dõi…</p>}
        </>
      )}

      {stage === "question" && q && (
        <>
          <div className="row spread">
            <span className="muted">Câu {q.pos + 1}/{q.total}</span>
            <Timer q={q} />
          </div>
          <h2 className="prompt"><Rich text={q.prompt} /></h2>
          {q.qtype === "multi" ? <p className="muted">Câu có nhiều đáp án đúng: học sinh chọn tất cả rồi bấm Gửi.</p> : null}
          {shuffleO ? <p className="muted small">Mỗi học sinh thấy thứ tự đáp án khác nhau: hãy đọc nội dung đáp án, đừng đọc theo chữ cái A/B/C/D.</p> : null}
          <Options options={q.options} />
          <div className="card">
            <div className="row spread">
              <strong>Đã trả lời {progress.answered}/{progress.total}</strong>
              {progress.total > progress.answered ? <span className="muted">còn {progress.total - progress.answered} người</span> : <span className="muted">đã đủ</span>}
            </div>
            <div className="bar" style={{ marginTop: 8 }} aria-hidden>
              <div style={{ width: `${progress.total ? (100 * progress.answered) / progress.total : 0}%` }} />
            </div>
          </div>
          {q.timeLimitSec === null ? <p className="muted">Câu không giới hạn thời gian: tự kết thúc khi mọi người đã trả lời.</p> : null}
          <details>
            <summary>Người chơi ({roster.length}) — loại người chơi</summary>
            <Roster players={roster} showAnswered onKick={kick} />
          </details>
          <div className="hostact">
            <button className="btn primary big" disabled={!online} onClick={() => send("skip", { pos: qpos })}>Kết thúc câu</button>
          </div>
        </>
      )}

      {stage === "reveal" && rev && q && (
        <>
          <div className="row spread">
            <span className="muted">Câu {q.pos + 1}/{q.total}</span>
          </div>
          <h2 className="prompt"><Rich text={q.prompt} /></h2>
          <Options options={q.options} reveal={{ correct: rev.correct, stats: rev.stats }} />
          {shuffleO ? <p className="muted small">Chữ cái ở đây là thứ tự trong đề gốc; học sinh thấy thứ tự khác nhau, hãy nói theo nội dung đáp án.</p> : null}
          {rev.explanation ? <div className="card"><Rich text={rev.explanation} /></div> : null}
          <h2 className="h3like">Top 5</h2>
          <Leaderboard rows={rev.top5 ?? []} />
          <details>
            <summary>Người chơi ({roster.length}) — loại người chơi</summary>
            <Roster players={roster} showAnswered={false} onKick={kick} />
          </details>
          <div className="hostact">
            <button className="btn primary big" disabled={!online} onClick={() => send("next", { pos: qpos })}>{q.pos + 1 >= q.total ? "Xem kết quả" : "Câu tiếp"}</button>
          </div>
        </>
      )}

      {stage === "reveal" && !(rev && q) && (
        <div className="card row spread">
          <span className="muted">Đã tải lại trang giữa chừng. Bấm để sang câu tiếp theo.</span>
          <button className="btn primary" disabled={!online} onClick={() => send("next", { pos: qpos })}>Câu tiếp</button>
        </div>
      )}

      {stage === "finished" && (
        <>
          <Confetti fire={podium.length ? 1 : 0} power="big" />
          <h1 style={{ textAlign: "center" }}>Kết thúc</h1>
          <Podium rows={podium} />
          <p className="muted" style={{ textAlign: "center" }}>{count} người chơi. Báo cáo buổi này được lưu tự động (có thể mất vài giây).</p>
          <div className="row" style={{ justifyContent: "center" }}>
            <button className="btn primary" onClick={() => onLeave("reports")}>Xem báo cáo</button>
            <button className="btn" onClick={() => onLeave()}>Tạo phòng mới</button>
          </div>
        </>
      )}
      {showQr ? <QrOverlay url={joinUrl} pin={pin} onClose={() => setShowQr(false)} /> : null}
      {help ? <HotkeyHelp groups={ALL_KEYS} onClose={() => setHelp(false)} /> : null}
      </main>
    </div>
  );
}
