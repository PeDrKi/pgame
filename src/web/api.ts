// Gọi API giảng viên với mã HOST_SECRET, có hạn chờ để mạng yếu không treo giao diện.
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// Khi máy chủ báo phiên hết hạn (401), trang giảng viên tự quay về màn hình đăng nhập
let unauthorizedHandler: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => { unauthorizedHandler = fn; };
export const notifyUnauthorized = () => unauthorizedHandler?.();

export async function api<T>(path: string, key: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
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
