// Giữ "vỏ" ứng dụng (trang và mã chạy) trong bộ nhớ máy để mở lại được ngay cả khi mạng chậm hoặc đứt.
// Không chạm vào /api và /ws: dữ liệu phòng chơi luôn lấy trực tiếp từ máy chủ.
const CACHE = "pgame-shell-v1";
const SHELL = "/__shell";
const NET_TIMEOUT_MS = 3500; // mạng chậm hơn mức này thì mở bản đã lưu (bản mới vẫn tải ngầm cho lần sau)
const MAX_ASSETS = 120;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/ws/")) return;
  if (req.mode === "navigate" && !/\.[a-z0-9]+$/i.test(url.pathname)) return void event.respondWith(page(req));
  if (url.pathname.startsWith("/assets/")) return void event.respondWith(asset(req));
});

/** Trang: ưu tiên bản mới từ mạng; mạng đứt hoặc chậm quá thì dùng bản đã lưu. */
async function page(req) {
  const cache = await caches.open(CACHE);
  const net = fetch(req).then(async (res) => {
    if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) await cache.put(SHELL, res.clone());
    return res;
  });
  net.catch(() => {});
  const cached = await cache.match(SHELL);
  if (!cached) return net; // lần đầu vào: chưa có gì để dùng thay
  try {
    return await Promise.race([net, new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), NET_TIMEOUT_MS))]);
  } catch {
    return cached;
  }
}

/** Tệp trong /assets có mã băm trong tên nên không bao giờ đổi: lấy từ bộ nhớ trước, thiếu mới tải. */
async function asset(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await cache.put(req, res.clone());
    const keys = await cache.keys();
    if (keys.length > MAX_ASSETS) for (const k of keys.slice(0, 40)) if (new URL(k.url).pathname !== SHELL) await cache.delete(k);
  }
  return res;
}
