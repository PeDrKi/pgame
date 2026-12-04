export type Msg = { type: string; [k: string]: any };

export interface SocketHandlers {
  onOpen: () => void;
  onMsg: (m: Msg) => void;
  onClose: (code: number, everOpened: boolean) => void;
  /** Độ trễ khứ hồi (ping → pong) đo được, tính bằng mili giây. */
  onRtt?: (ms: number) => void;
}

const NO_RECONNECT = [1000, 1008, 4000]; // bị thay thế bởi thiết bị khác / vi phạm giới hạn / bị loại: không nối lại
const PING_MS = 5000; // gửi "ping" mỗi 5 giây
const DEAD_MS = 12000; // quá 12 giây không nhận được gì (kể cả "pong") thì coi là kết nối đã treo
const CONNECT_TIMEOUT_MS = 10000; // 10 giây chưa mở được thì thử lại

/**
 * WebSocket cho mạng yếu:
 * - nhịp tim ping/pong để phát hiện kết nối "treo" (đổi wifi/4G, mất sóng) mà trình duyệt không báo;
 * - nối lại với thời gian chờ tăng dần, ngẫu nhiên hóa để 70 máy không cùng nối lại một lúc;
 * - nối lại ngay khi có mạng trở lại hoặc khi mở lại màn hình;
 * - không bao giờ bỏ cuộc, trừ khi bị loại hoặc bị thay thế.
 */
export function openSocket(pin: string, h: SocketHandlers) {
  let ws: WebSocket | null = null;
  let stopped = false;
  let retry = 0;
  let everOpened = false;
  let lastRecv = 0;
  let pingAt = 0; // lúc gửi "ping" gần nhất, để đo độ trễ
  let timer: ReturnType<typeof setTimeout> | undefined;
  let beat: ReturnType<typeof setInterval> | undefined;

  const stopBeat = () => { if (beat) clearInterval(beat); beat = undefined; };

  const schedule = (fast = false) => {
    if (stopped) return;
    clearTimeout(timer);
    const base = fast ? 300 : Math.min(5000, 500 * 2 ** retry);
    retry++;
    timer = setTimeout(connect, base * (0.5 + Math.random())); // ngẫu nhiên hóa 50%-150%
  };

  /** Bỏ kết nối này ngay (không chờ trình duyệt, vì kết nối treo có thể mất rất lâu mới báo đóng) và nối lại. */
  const drop = (sock: WebSocket, code: number) => {
    sock.onopen = sock.onmessage = sock.onclose = sock.onerror = null;
    try { sock.close(); } catch { /* bỏ qua */ }
    if (ws !== sock) return;
    ws = null;
    stopBeat();
    h.onClose(code, everOpened);
    schedule(true);
  };

  /** Kiểm tra kết nối còn sống không: gửi ping và chờ phản hồi trong 3 giây. */
  const probe = (sock: WebSocket) => {
    const t = Date.now();
    try { pingAt = Date.now(); sock.send("ping"); } catch { return drop(sock, 4001); }
    setTimeout(() => { if (ws === sock && lastRecv < t) drop(sock, 4001); }, 3000);
  };

  function connect() {
    if (stopped) return;
    if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const sock = new WebSocket(`${proto}://${location.host}/ws/${pin}`);
    ws = sock;
    const openTimeout = setTimeout(() => { if (sock.readyState === WebSocket.CONNECTING) drop(sock, 4002); }, CONNECT_TIMEOUT_MS);
    sock.onopen = () => {
      clearTimeout(openTimeout);
      retry = 0;
      everOpened = true;
      lastRecv = Date.now();
      stopBeat();
      beat = setInterval(() => {
        if (ws !== sock) return;
        if (Date.now() - lastRecv > DEAD_MS) return drop(sock, 4001);
        try { pingAt = Date.now(); sock.send("ping"); } catch { drop(sock, 4001); }
      }, PING_MS);
      h.onOpen();
    };
    sock.onmessage = (e) => {
      lastRecv = Date.now();
      if (e.data === "pong") { if (pingAt) h.onRtt?.(Date.now() - pingAt); return; }
      try { h.onMsg(JSON.parse(String(e.data))); } catch { /* bỏ qua tin hỏng */ }
    };
    sock.onerror = () => { /* onclose sẽ được gọi ngay sau */ };
    sock.onclose = (e) => {
      clearTimeout(openTimeout);
      if (ws !== sock) return;
      ws = null;
      stopBeat();
      h.onClose(e.code, everOpened);
      if (!stopped && !NO_RECONNECT.includes(e.code)) schedule();
    };
  }

  // Có mạng trở lại / mở lại màn hình: nối lại ngay thay vì chờ hết thời gian chờ
  const wake = () => {
    if (stopped) return;
    if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      clearTimeout(timer);
      retry = 0;
      ws = null;
      connect();
    } else if (ws.readyState === WebSocket.OPEN) probe(ws);
  };
  const onVisible = () => { if (document.visibilityState === "visible") wake(); };
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", onVisible);

  connect();

  return {
    /** Trả về true nếu tin đã được đưa vào kết nối đang mở; false nếu đang mất kết nối (người gọi phải tự gửi lại). */
    send(obj: unknown): boolean {
      if (ws?.readyState !== WebSocket.OPEN) return false;
      try { ws.send(JSON.stringify(obj)); return true; } catch { return false; }
    },
    isOpen: () => ws?.readyState === WebSocket.OPEN,
    close() {
      stopped = true;
      clearTimeout(timer);
      stopBeat();
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", onVisible);
      ws?.close();
    },
  };
}
