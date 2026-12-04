// Gọi API giảng viên với mã HOST_SECRET, có hạn chờ để mạng yếu không treo giao diện.
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// Khi máy chủ báo phiên hết hạn (401), trang giảng viên tự quay về màn hình đăng nhập
let unauthorizedHandler: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => { unauthorizedHandler = fn; };
export const notifyUnauthorized = () => unauthorizedHandler?.();

type ApiInit = { method?: string; body?: unknown; timeoutMs?: number };

/** Yêu cầu chỉ đọc (GET) bị đứt hoặc chậm do mạng yếu thì tự thử lại tối đa 2 lần; yêu cầu ghi (POST/PUT/...) không tự lặp để khỏi tạo trùng. */
export async function api<T>(path: string, key: string, init: ApiInit = {}): Promise<T> {
  const retriable = (init.method ?? "GET") === "GET";
  const waits = retriable ? [700, 1800] : [];
  for (let attempt = 0; ; attempt++) {
    try {
      return await apiOnce<T>(path, key, init);
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      const transient = status === 0 || status === 502 || status === 504;
      if (!transient || attempt >= waits.length) throw e;
      await new Promise((r) => setTimeout(r, waits[attempt]));
    }
  }
}

async function apiOnce<T>(path: string, key: string, init: ApiInit): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), init.timeoutMs ?? 20000);
  try {
    const res = await fetch(path, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${key}`, ...(init.body !== undefined ? { "content-type": "application/json" } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: ctl.signal,
    });
    if (res.status === 401) { notifyUnauthorized(); throw new ApiError(401, "Phiên đăng nhập đã hết hạn."); }
    if (res.status === 503) throw new ApiError(503, "Máy chủ chưa cấu hình cơ sở dữ liệu (D1), nên chưa lưu được.");
    if (!res.ok) throw new ApiError(res.status, `Lỗi ${res.status}`);
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, ctl.signal.aborted ? "Mạng chậm quá, chưa nhận được phản hồi. Hãy thử lại." : "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
  } finally {
    clearTimeout(timer);
  }
}
