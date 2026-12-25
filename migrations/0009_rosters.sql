-- Danh sách lớp (MSSV + họ tên) của giảng viên, dùng để chỉ cho đúng sinh viên trong lớp vào phòng và để biết ai vắng.
CREATE TABLE IF NOT EXISTS rosters (
  id            TEXT PRIMARY KEY,
  owner_id      TEXT NOT NULL,
  name          TEXT NOT NULL,
  students      TEXT NOT NULL,          -- JSON: [{"sid":"…","name":"…"}] (tối đa 500)
  student_count INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rosters_owner ON rosters (owner_id, updated_at DESC);

-- Buổi chơi lưu lại bản chụp danh sách lớp tại thời điểm chơi (để báo cáo biết ai vắng dù danh sách sau đó có sửa).
ALTER TABLE sessions ADD COLUMN roster_name TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN roster_snapshot TEXT NOT NULL DEFAULT '';
