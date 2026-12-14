-- ============================================================
-- Lead'e ürün alanı: TeacherX / StudentX
-- ============================================================
-- Bir lead hangi ürünle ilgili? Şemada ürün kavramı hiç yoktu.
--
-- ÇOKLU: Bir okul ikisini birden konuşuyor olabilir, o yüzden tek değer
-- değil DİZİ. Üçüncü bir ürün çıkarsa enum'a değer eklemek yetiyor.
--
-- BOŞ BAŞLIYOR: Mevcut lead'lere varsayım yapılmıyor. `'{}'` = "ürün
-- seçilmemiş". NOT NULL + DEFAULT '{}' seçildi ki sorgularda NULL ile boş
-- dizi ayrımını her yerde ele almak gerekmesin; "seçilmemiş" tek bir şeyle
-- ifade edilsin.

CREATE TYPE urun_enum AS ENUM ('teacherx', 'studentx');

ALTER TABLE leads
  ADD COLUMN urunler urun_enum[] NOT NULL DEFAULT '{}';

-- Filtre `urunler && '{studentx}'` (overlaps) ile çalışıyor; dizi
-- operatörlerini indeksleyen GIN gerekiyor, B-tree işe yaramaz.
CREATE INDEX leads_urunler_idx ON leads USING GIN (urunler);

COMMENT ON COLUMN leads.urunler IS
  'Lead''in ilgili olduğu ürünler. Boş dizi = henüz seçilmemiş (NULL değil).';
