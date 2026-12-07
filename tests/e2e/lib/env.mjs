// Môi trường dùng chung cho các kịch bản kiểm thử trình duyệt.
import puppeteer from "puppeteer-core";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const BASE = process.env.E2E_BASE ?? "http://localhost:8787";
/** Thư mục lưu dữ liệu giả lập của máy chủ thử (tách khỏi dữ liệu `npm run dev` của bạn). */
export const STATE = process.env.E2E_STATE ?? "";
/** Lệnh chạy SQL trên D1 cục bộ của máy chủ thử. Dùng: execSync(`${D1} --command "SELECT 1"`). */
export const D1 = `cd "${ROOT}" && npx wrangler d1 execute quiz-db --local${STATE ? ` --persist-to "${STATE}"` : ""}`;

export function findChrome() {
  const env = process.env.CHROME_PATH;
  if (env && existsSync(env)) return env;
  const c = [
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].find(existsSync);
  if (!c) throw new Error("Không tìm thấy Chrome/Edge. Cài Chrome hoặc đặt biến môi trường CHROME_PATH trỏ tới file chạy của trình duyệt.");
  return c;
}

export function launchBrowser(extra = {}) {
  return puppeteer.launch({ executablePath: findChrome(), headless: "new", args: ["--no-sandbox", "--disable-dev-shm-usage"], ...extra });
}
