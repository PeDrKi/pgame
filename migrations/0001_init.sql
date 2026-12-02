-- Schema D1 (SQLite) cho bản hiện tại: kho bộ đề + lịch sử buổi chơi + báo cáo.
-- Thời gian: Unix mili giây (integer). JSON: text. ID: text (crypto.randomUUID()).
-- owner_id: hiện là 'teacher' (một giáo viên dùng mã HOST_SECRET). Khi thêm đăng nhập Google thì
-- owner_id = id người dùng; các câu truy vấn đã lọc theo owner_id nên không cần đổi cấu trúc.

CREATE TABLE quizzes (
  id             TEXT PRIMARY KEY,
  owner_id       TEXT NOT NULL DEFAULT 'teacher',
  title          TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  questions      TEXT NOT NULL,                 -- JSON: toàn bộ câu hỏi, gồm đáp án đúng (chỉ giáo viên đọc được)
  question_count INTEGER NOT NULL,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);
CREATE INDEX quizzes_owner_idx ON quizzes(owner_id, updated_at DESC);

-- Một buổi chơi. quiz_snapshot giữ nguyên đề lúc chơi, nên sửa/xóa đề trong kho không làm hỏng báo cáo cũ.
CREATE TABLE sessions (
  id             TEXT PRIMARY KEY,
  owner_id       TEXT NOT NULL DEFAULT 'teacher',
  quiz_id        TEXT,                          -- đề trong kho (có thể đã bị xóa)
  title          TEXT NOT NULL,
  pin            TEXT NOT NULL,
  settings       TEXT NOT NULL DEFAULT '{}',
  quiz_snapshot  TEXT NOT NULL,
  question_count INTEGER NOT NULL,           -- tổng số câu của đề
  played_count   INTEGER NOT NULL DEFAULT 0, -- số câu đã chơi thật sự (kết thúc sớm thì ít hơn)
  player_count   INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  started_at     INTEGER,
  finished_at    INTEGER NOT NULL
);
CREATE INDEX sessions_owner_idx ON sessions(owner_id, finished_at DESC);

-- Mỗi người chơi một dòng; đáp án từng câu gộp trong cột answers (JSON) để mỗi buổi chỉ cần vài lệnh ghi
-- (D1 gói miễn phí giới hạn số lệnh mỗi lần gọi). Phần thống kê theo câu được tính khi xem báo cáo.
CREATE TABLE players (
  id           TEXT PRIMARY KEY,
  session_id   TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  nickname     TEXT NOT NULL,
  score        INTEGER NOT NULL DEFAULT 0,
  rank         INTEGER NOT NULL,
  best_streak  INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  answers      TEXT NOT NULL DEFAULT '[]'        -- JSON, phần tử thứ i ứng với câu i: null (không trả lời) hoặc {"r":["a"],"c":1,"ms":5230,"p":138}
);
CREATE INDEX players_session_idx ON players(session_id, rank);
