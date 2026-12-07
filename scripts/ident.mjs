// Kịch bản kiểm thử vào phòng phải gửi họ tên thật + MSSV. Từ biệt danh cũ tạo ra bộ ba hợp lệ:
// biệt danh giữ nguyên (nên tên hiển thị không đổi), MSSV khác nhau cho mỗi biệt danh, họ tên chỉ gồm chữ cái.
export function who(nick) {
  const sid = "SV" + Buffer.from(String(nick)).toString("hex").toUpperCase().slice(0, 18);
  const name = "Hoc Sinh " + (String(nick).replace(/[^\p{L}]/gu, "") || "X");
  return { name, sid, nickname: nick };
}
