-- Danh mục (ví dụ theo môn học) cho đề trong kho. Rỗng = chưa phân loại.
ALTER TABLE quizzes ADD COLUMN category TEXT NOT NULL DEFAULT '';
