-- Tín hiệu chống gian lận của từng người chơi trong một buổi (JSON: away = [số lần rời màn hình, tổng giây, các câu], fast = số câu đúng quá nhanh)
ALTER TABLE players ADD COLUMN flags TEXT NOT NULL DEFAULT '{}';
