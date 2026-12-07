-- Họ tên thật và mã sinh viên của người chơi (bắt buộc với buổi chơi mới).
-- Cột `nickname` giờ chỉ là biệt danh tùy chọn (có thể rỗng). Dòng cũ: student_name rỗng => báo cáo dùng nickname làm tên.
ALTER TABLE players ADD COLUMN student_name TEXT NOT NULL DEFAULT '';
ALTER TABLE players ADD COLUMN student_id   TEXT NOT NULL DEFAULT '';
