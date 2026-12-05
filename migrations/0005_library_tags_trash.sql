-- Kho bộ đề: thẻ (tag), thùng rác (xóa mềm, giữ 30 ngày) và cột tìm trong nội dung đề.
-- tags: JSON mảng chuỗi. deleted_at: NULL = đang dùng; có giá trị = đang trong thùng rác.
-- search_text: tên + danh mục + thẻ + câu hỏi + đáp án đã bỏ dấu, chữ thường (rỗng = chưa lập chỉ mục, sẽ được lập dần khi mở kho).
ALTER TABLE quizzes ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
ALTER TABLE quizzes ADD COLUMN deleted_at INTEGER;
ALTER TABLE quizzes ADD COLUMN search_text TEXT NOT NULL DEFAULT '';
