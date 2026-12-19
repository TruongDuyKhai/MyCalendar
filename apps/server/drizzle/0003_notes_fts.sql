-- Chỉ mục tìm kiếm toàn văn cho ghi chú (FTS5), rowid = notes.id.
-- notes.service ghi nội dung ĐÃ GẬP DẤU (foldVi: chữ thường, bỏ dấu, đ → d) vì tokenizer
-- unicode61 không gập "đ". Bảng ảo nên không khai báo trong schema Drizzle.
CREATE VIRTUAL TABLE `notes_fts` USING fts5(title, body, tags, tokenize = 'unicode61 remove_diacritics 2');
