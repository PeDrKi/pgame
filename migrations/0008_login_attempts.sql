-- Đếm lần nhập sai mã giảng viên theo địa chỉ (đã băm, không lưu IP thật) để chặn dò mật khẩu.
CREATE TABLE IF NOT EXISTS login_attempts (
  ip_hash      TEXT PRIMARY KEY,
  fails        INTEGER NOT NULL DEFAULT 0,
  first_at     INTEGER NOT NULL,          -- giây (epoch) của lần sai đầu tiên trong cửa sổ hiện tại
  locked_until INTEGER NOT NULL DEFAULT 0 -- giây (epoch); 0 = không khóa
);
