// Kiểm tra kho đề: thẻ, tìm trong nội dung (không dấu), thùng rác/khôi phục/xóa vĩnh viễn, nhân bản, lập chỉ mục đề cũ, giới hạn.
// Cần: `npm run dev` đang chạy (đã áp dụng migration 0005), .dev.vars có HOST_SECRET (và HOST_SECRET_2 cho phần tách biệt).
import { execSync } from "node:child_process";
// Khi chạy qua `npm run e2e`, dữ liệu thử nằm ở thư mục riêng (E2E_STATE); chạy tay với `npm run dev` thì dùng dữ liệu mặc định.
const PERSIST = process.env.E2E_STATE ? ` --persist-to "${process.env.E2E_STATE}"` : "";
const HTTP = process.env.BASE ?? "http://localhost:8787";
const K1 = process.env.HOST_SECRET ?? "dev-secret";
const K2 = process.env.HOST_SECRET_2 ?? "dev-secret-2";
const problems = [];
const check = (c, m) => { if (!c) problems.push(m); };
const call = (key, path, method = "GET", body) =>
  fetch(HTTP + path, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const J = async (r) => r.json();
const O = [{ id: "a", text: "x" }, { id: "b", text: "y" }];
const Q = (prompt, extra = {}) => ({ prompt, options: O, correct: ["a"], timeLimitSec: 10, ...extra });

// dọn kho của GV1 trước khi thử
for (const r of (await J(await call(K1, "/api/quizzes"))).quizzes) {
  await call(K1, `/api/quizzes/${r.id}`, "DELETE"); await call(K1, `/api/quizzes/${r.id}?purge=1`, "DELETE");
}
await call(K1, "/api/trash/empty", "POST", {});

// 1. Tạo đề có thẻ; thẻ được chuẩn hóa (bỏ #, trùng không dấu/hoa thường, tối đa 8)
const a = (await J(await call(K1, "/api/quizzes", "POST", { title: "Ôn tập Đạo hàm", category: "Toán", tags: ["#Giữa kỳ", "giua ky", "  Lớp   12 ", "", 5, "x".repeat(40)], questions: [Q("Đạo hàm của sin x là gì?"), Q("Tích phân từ 0 đến 1")] }))).id;
const b = (await J(await call(K1, "/api/quizzes", "POST", { title: "Tiếng Anh unit 3", category: "Anh", tags: ["giữa kỳ"], questions: [Q("Choose the correct verb: She ___ to school", { explanation: "Thì hiện tại đơn" })] }))).id;
const c = (await J(await call(K1, "/api/quizzes", "POST", { title: "Đề không thẻ", questions: [Q("100% đúng_sai")] }))).id;
check(a && b && c, "tạo đề thất bại");
let list = (await J(await call(K1, "/api/quizzes"))).quizzes;
const la = list.find((r) => r.id === a);
const tagsA = typeof la.tags === "string" ? JSON.parse(la.tags) : la.tags;
check(tagsA.length === 3 && tagsA[0] === "Giữa kỳ" && tagsA.includes("Lớp 12") && tagsA.some((t) => t.length === 24), "thẻ chưa chuẩn hóa: " + JSON.stringify(tagsA));
check(!list.some((r) => r.nx), "đề mới tạo không được ở trạng thái chưa lập chỉ mục");

// 2. Tìm trong nội dung
const search = async (q, key = K1) => (await J(await call(key, "/api/quizzes/search?q=" + encodeURIComponent(q)))).ids;
check((await search("dao ham")).join() === a, "tìm 'dao ham' (không dấu) phải ra đề đạo hàm");
check((await search("ĐẠO HÀM sin")).join() === a, "tìm nhiều từ có dấu/hoa");
check((await search("hien tai don")).join() === b, "tìm trong lời giải thích");
check((await search("giua ky")).sort().join() === [a, b].sort().join(), "tìm theo thẻ");
check((await search("toan")).join() === a, "tìm theo danh mục");
check((await search("x")).length === 0, "1 ký tự không được tìm");
check((await search("100%")).join() === c, "ký tự % phải được xem là chữ thường");
check((await search("%%")).length === 0 && (await search("c_r")).length === 0 && (await search("ch%se")).length === 0, "ký tự đại diện LIKE bị rò rỉ");
check((await search("khong co tu nay")).length === 0, "tìm từ không có phải rỗng");
check((await search("dao ham", K2)).length === 0, "GV2 không được thấy đề của GV1");

// 3. Sửa thẻ/danh mục bằng PATCH rồi lập chỉ mục lại
check((await call(K1, `/api/quizzes/${b}`, "PATCH", { tags: ["Kiểm tra 15p"] })).status === 200, "PATCH thẻ lỗi");
list = (await J(await call(K1, "/api/quizzes"))).quizzes;
check(list.find((r) => r.id === b).nx, "PATCH phải đánh dấu cần lập chỉ mục lại");
check((await search("kiem tra 15p")).length === 0, "chưa lập chỉ mục thì chưa tìm thấy (đề chưa có chỉ mục bị bỏ qua)");
let rem = 99, n = 0;
while (rem > 0 && n++ < 10) rem = (await J(await call(K1, "/api/quizzes/reindex", "POST", {}))).remaining;
check(rem === 0, "reindex không về 0");
check((await search("kiem tra 15p")).join() === b, "sau reindex phải tìm thấy thẻ mới");
check((await call(K1, `/api/quizzes/${b}`, "PATCH", {})).status === 400, "PATCH rỗng phải 400");
check((await call(K1, `/api/quizzes/${b}`, "PATCH", { category: 5 })).status === 400, "PATCH danh mục sai kiểu phải 400");

// 4. Đề cũ (search_text rỗng) được lập chỉ mục theo lô 8
for (let i = 0; i < 11; i++) await call(K1, "/api/quizzes", "POST", { title: "Đề cũ " + i, questions: [Q("Câu về quang hợp " + i)] });
execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --command "UPDATE quizzes SET search_text='' WHERE title LIKE 'Đề cũ%'"`, { stdio: "pipe" });
list = (await J(await call(K1, "/api/quizzes"))).quizzes;
check(list.filter((r) => r.nx).length === 11, "đề cũ phải ở trạng thái nx: " + list.filter((r) => r.nx).length);
const r1 = (await J(await call(K1, "/api/quizzes/reindex", "POST", {}))).remaining;
check(r1 === 3, "lô đầu phải xử lý 8 đề, còn 3, nhận " + r1);
check((await J(await call(K1, "/api/quizzes/reindex", "POST", {}))).remaining === 0, "lô hai phải xong");
check((await search("quang hop")).length === 11, "tìm 'quang hop' phải ra 11 đề");

// 5. Thùng rác
check((await call(K1, `/api/quizzes/${c}`, "DELETE")).status === 200, "xóa mềm lỗi");
check((await call(K1, `/api/quizzes/${c}`)).status === 404, "đề trong thùng rác không được đọc như đề thường");
check((await search("100%")).length === 0, "đề trong thùng rác không được tìm thấy");
list = (await J(await call(K1, "/api/quizzes"))).quizzes;
const tr = list.find((r) => r.id === c);
check(tr && tr.deleted_at > 0, "đề đã xóa phải còn trong danh sách kèm deleted_at");
check((await call(K1, `/api/quizzes/${c}`, "PUT", { title: "x", questions: [Q("q")] })).status === 404, "không được sửa đề trong thùng rác");
check((await call(K1, `/api/quizzes/${c}/copy`, "POST", {})).status === 404, "không được nhân bản đề trong thùng rác");
check((await call(K2, `/api/quizzes/${c}/restore`, "POST", {})).status === 404, "GV2 khôi phục được đề của GV1");
check((await call(K1, `/api/quizzes/${a}?purge=1`, "DELETE")).status === 200, "purge trả 200");
check((await call(K1, `/api/quizzes/${a}`)).status === 200, "purge không được xóa đề đang dùng");
check((await call(K1, `/api/quizzes/${c}/restore`, "POST", {})).status === 200, "khôi phục lỗi");
check((await call(K1, `/api/quizzes/${c}`)).status === 200, "đề đã khôi phục phải đọc được");
check((await search("100%")).join() === c, "đề đã khôi phục phải tìm lại được");
check((await call(K1, `/api/quizzes/${c}/restore`, "POST", {})).status === 404, "khôi phục đề không nằm trong thùng rác phải 404");
await call(K1, `/api/quizzes/${c}`, "DELETE");
check((await call(K1, `/api/quizzes/${c}?purge=1`, "DELETE")).status === 200, "purge đề trong thùng rác lỗi");
list = (await J(await call(K1, "/api/quizzes"))).quizzes;
check(!list.some((r) => r.id === c), "đề đã xóa vĩnh viễn vẫn còn");
// hết hạn 30 ngày: tự dọn khi xóa mềm lần sau
const d = (await J(await call(K1, "/api/quizzes", "POST", { title: "Hết hạn", questions: [Q("q")] }))).id;
await call(K1, `/api/quizzes/${d}`, "DELETE");
execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --command "UPDATE quizzes SET deleted_at=${Date.now() - 31 * 86400000} WHERE id='${d}'"`, { stdio: "pipe" });
list = (await J(await call(K1, "/api/quizzes"))).quizzes;
check(!list.some((r) => r.id === d), "đề quá 30 ngày không được hiện trong thùng rác");
const e = (await J(await call(K1, "/api/quizzes", "POST", { title: "Xóa để dọn", questions: [Q("q")] }))).id;
await call(K1, `/api/quizzes/${e}`, "DELETE");
const rows = JSON.parse(execSync(`npx wrangler d1 execute quiz-db --local${PERSIST} --json --command "SELECT id FROM quizzes WHERE id='${d}'"`, { stdio: "pipe" }).toString())[0].results;
check(rows.length === 0, "đề quá hạn phải bị dọn khi xóa mềm lần sau");
// dọn sạch
const emp = await J(await call(K1, "/api/trash/empty", "POST", {}));
check(emp.removed >= 1, "dọn sạch phải xóa ít nhất 1 đề");
list = (await J(await call(K1, "/api/quizzes"))).quizzes;
check(!list.some((r) => r.deleted_at), "sau dọn sạch không còn đề trong thùng rác");

// 6. Nhân bản
const cp = await J(await call(K1, `/api/quizzes/${b}/copy`, "POST", {}));
check(cp.id && cp.id !== b, "nhân bản lỗi");
const orig = await J(await call(K1, `/api/quizzes/${b}`));
const copy = await J(await call(K1, `/api/quizzes/${cp.id}`));
check(copy.title === orig.title + " (bản sao)" && copy.category === orig.category && JSON.stringify(copy.tags) === JSON.stringify(orig.tags) && JSON.stringify(copy.questions) === JSON.stringify(orig.questions), "bản sao không giống bản gốc");
check((await search("hien tai don")).sort().join() === [b, cp.id].sort().join(), "bản sao phải tìm được");
const longT = (await J(await call(K1, "/api/quizzes", "POST", { title: "T".repeat(200), questions: [Q("q")] }))).id;
const lc = await J(await call(K1, `/api/quizzes/${(await J(await call(K1, `/api/quizzes/${longT}/copy`, "POST", {}))).id}`));
check(lc.title.length <= 120 && lc.title.endsWith(" (bản sao)"), "tên bản sao vượt 120 ký tự: " + lc.title.length);

// 7. Sửa đề (PUT) cập nhật chỉ mục; đổi tên danh mục
check((await call(K1, `/api/quizzes/${b}`, "PUT", { title: "Tiếng Anh unit 3", category: "Anh", tags: ["a"], questions: [Q("Một câu hoàn toàn mới về lượng giác")] })).status === 200, "PUT lỗi");
check((await search("luong giac")).join() === b, "PUT phải cập nhật chỉ mục");
check((await search("hien tai don")).join() === cp.id, "nội dung cũ không còn khớp sau PUT");
check((await call(K1, "/api/categories/rename", "POST", { from: "Anh", to: "Ngoại ngữ" })).status === 200, "đổi tên danh mục lỗi");
list = (await J(await call(K1, "/api/quizzes"))).quizzes;
check(list.find((r) => r.id === b).category === "Ngoại ngữ", "danh mục chưa đổi");

// 8. Giới hạn số đề
const before = (await J(await call(K1, "/api/quizzes"))).quizzes.filter((r) => !r.deleted_at).length;
console.log("số đề đang có:", before, "(giới hạn 500 được kiểm tra bằng đọc mã, không tạo 500 đề)");

// dọn
for (const r of (await J(await call(K1, "/api/quizzes"))).quizzes) await call(K1, `/api/quizzes/${r.id}`, "DELETE");
await call(K1, "/api/trash/empty", "POST", {});

if (problems.length) { console.log("LỖI:\n- " + problems.filter(Boolean).join("\n- ")); process.exit(1); }
console.log("OK: kho đề (thẻ, tìm nội dung, thùng rác, nhân bản, chỉ mục) đạt");
