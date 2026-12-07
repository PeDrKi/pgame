-- Chỉ mục để thống kê theo từng đề (số lần đã chơi, lần chơi gần nhất, tỉ lệ đúng) không phải quét cả bảng sessions.
CREATE INDEX IF NOT EXISTS sessions_quiz_idx ON sessions(owner_id, quiz_id, finished_at DESC);
