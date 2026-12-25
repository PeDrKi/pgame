// Watermark: mặc định theo shield nếu không đặt (tương thích cũ), đặt riêng được, giảng viên bật/tắt khi đang chơi, học sinh không tự tắt được.
import WebSocket from "ws";
import { who } from "./ident.mjs";
const HTTP = process.argv[2] ?? process.env.BASE ?? "http://localhost:8787";
const WS = HTTP.replace(/^http/, "ws");
const SECRET = process.env.HOST_SECRET ?? "dev-secret";
const problems = []; const check = (c, m) => { if (!c) { problems.push(m); console.log("  ✗", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tok = () => Buffer.from(Array.from({ length: 24 }, () => Math.floor(Math.random() * 256))).toString("base64url");
const quiz = [{ type: "single", prompt: "Q", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correct: ["a"], timeLimitSec: 20 }];
const open = (pin) => new Promise((res, rej) => { const w = new WebSocket(`${WS}/ws/${pin}`); w.once("open", () => res(w)); w.once("error", rej); });
async function room(settings) {
  const { pin } = await (await fetch(`${HTTP}/api/rooms`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, "content-type": "application/json" }, body: JSON.stringify({ quiz, title: "wm", settings }) })).json();
  const host = await open(pin); const hm = []; host.on("message", (d) => hm.push(JSON.parse(d.toString())));
  host.send(JSON.stringify({ type: "hostAuth", key: SECRET })); await sleep(300);
  const ws = await open(pin); const pm = []; ws.on("message", (d) => pm.push(JSON.parse(d.toString())));
  const t = tok(); ws.send(JSON.stringify({ type: "join", ...who("WmP"), token: t })); await sleep(500);
  return { pin, host, hm, ws, pm, t, joined: pm.find((m) => m.type === "joined") };
}
let r = await room({ shield: true });
check(r.joined?.watermark === true, "không đặt watermark mà shield bật: phải bật (tương thích cũ)");
check(r.hm.find((m) => m.type === "hostReady")?.watermark === true, "hostReady phải có watermark=true");
r.host.send(JSON.stringify({ type: "watermark", on: false })); await sleep(400);
check(r.pm.some((m) => m.type === "watermark" && m.on === false), "học sinh phải nhận lệnh tắt watermark");
check(r.hm.some((m) => m.type === "watermark" && m.on === false), "các cửa sổ giảng viên phải nhận cập nhật");
// học sinh vào lại sau khi tắt: giữ trạng thái tắt
const ws2 = await open(r.pin); const pm2 = []; ws2.on("message", (d) => pm2.push(JSON.parse(d.toString())));
ws2.send(JSON.stringify({ type: "join", ...who("WmP"), token: r.t })); await sleep(500);
const back = pm2.find((m) => m.type === "rejoined" || m.type === "joined");
check(back && back.watermark === false, "vào lại phải thấy watermark=false: " + JSON.stringify(back && back.watermark));
// học sinh không tự bật/tắt được
ws2.send(JSON.stringify({ type: "watermark", on: true })); await sleep(400);
const check2 = new Promise((res) => { const w = ws2; const a = []; w.on("message", (d) => a.push(JSON.parse(d.toString()))); setTimeout(() => res(a), 300); });
r.host.send(JSON.stringify({ type: "watermark", on: false })); await sleep(100);
r.host.send(JSON.stringify({ type: "lock", locked: false })); await sleep(100);
const another = await open(r.pin); const am = []; another.on("message", (d) => am.push(JSON.parse(d.toString())));
another.send(JSON.stringify({ type: "join", ...who("WmQ"), token: tok() })); await sleep(500);
check(am.find((m) => m.type === "joined")?.watermark === false, "học sinh gửi lệnh watermark không được làm đổi trạng thái");
await check2;
[r.host, r.ws, ws2, another].forEach((w) => w.close());

r = await room({ shield: false });
check(r.joined?.watermark === false, "không đặt watermark, shield tắt: phải tắt");
r.host.close(); r.ws.close();
r = await room({ shield: false, watermark: true });
check(r.joined?.watermark === true, "watermark bật riêng, shield tắt: phải bật");
r.host.send(JSON.stringify({ type: "start" })); await sleep(600);
check(r.pm.find((m) => m.type === "question") !== undefined, "đang chơi vẫn bình thường");
r.host.close(); r.ws.close();
r = await room({ shield: true, watermark: false });
check(r.joined?.watermark === false && r.joined?.shield === true, "shield bật nhưng watermark tắt: hai tùy chọn độc lập");
r.host.close(); r.ws.close();
// lời nhắc AI tách khỏi watermark: đặt riêng được, phòng không đặt thì theo watermark lúc tạo nhưng tắt watermark không kéo theo
r = await room({ watermark: true, aiNote: false });
check(r.joined?.watermark === true && r.joined?.aiNote === false, "watermark bật, nhắc AI tắt: phải độc lập");
r.host.send(JSON.stringify({ type: "aiNote", on: true })); await sleep(400);
check(r.pm.some((m) => m.type === "aiNote" && m.on === true) && !r.pm.some((m) => m.type === "watermark"), "bật nhắc AI: học sinh nhận đúng một lệnh aiNote");
r.ws.send(JSON.stringify({ type: "aiNote", on: false })); await sleep(300);
check(!r.pm.some((m) => m.type === "aiNote" && m.on === false), "học sinh không được tự tắt lời nhắc AI");
r.host.close(); r.ws.close();
r = await room({ watermark: true });
check(r.joined?.aiNote === true, "không đặt aiNote: theo watermark");
r.host.send(JSON.stringify({ type: "watermark", on: false })); await sleep(300);
const ws3 = await open(r.pin); const pm3 = []; ws3.on("message", (d) => pm3.push(JSON.parse(d.toString())));
ws3.send(JSON.stringify({ type: "join", ...who("WmP"), token: r.t })); await sleep(500);
const b3 = pm3.find((m) => m.type === "rejoined" || m.type === "joined");
check(b3?.watermark === false && b3?.aiNote === true, "tắt watermark không được tắt theo lời nhắc AI: " + JSON.stringify(b3 && [b3.watermark, b3.aiNote]));
[r.host, r.ws, ws3].forEach((w) => w.close());
console.log(problems.length ? "Vấn đề: " + problems.join("; ") : "Tất cả kiểm tra đạt");
process.exit(problems.length ? 1 : 0);
