-- Đánh dấu buổi chơi đã được ẩn danh (xóa họ tên, MSSV, biệt danh) để báo cáo hiện rõ.
ALTER TABLE sessions ADD COLUMN anonymized INTEGER NOT NULL DEFAULT 0;
