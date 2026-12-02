-- Tiêu chí xếp hạng phụ: tổng thời gian làm bài (mili giây). Bằng điểm thì ai dùng ít thời gian hơn xếp cao hơn.
ALTER TABLE players ADD COLUMN time_ms INTEGER NOT NULL DEFAULT 0;
