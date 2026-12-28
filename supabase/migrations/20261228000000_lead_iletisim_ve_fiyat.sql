-- =====================================================================
-- Lead: kişi iletişim alanları + teklif benzeri fiyat seçenekleri
--
-- 1) contacts.city  — kişinin ili (e-posta zaten vardı, sadece forma eklendi)
-- 2) lead_price_options — lead'e verilebilecek fiyat SEÇENEKLERİ
--
-- Satırlar birbirinin alternatifidir, toplanmaz: okul bunlardan birini
-- seçer. Teklif PDF'lerindeki tablo da böyle kurulu ("5 Eğitim 3.000 TL"
-- ile "10 Eğitim 5.000 TL" aynı anda satın alınan iki kalem değil, iki
-- ayrı seçenek). Bu yüzden lead'in tahmini değeri satırların toplamı
-- değil, is_selected işaretli satırdan hesaplanır.
-- =====================================================================

-- 1) Kişinin ili ------------------------------------------------------
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS city TEXT;

COMMENT ON COLUMN contacts.city IS
  'Kişinin ili. Arayüzde 81 il listesinden seçilir; yazım birliği için serbest metin girişi yok.';

-- 2) Fiyat seçenekleri ------------------------------------------------
CREATE TABLE IF NOT EXISTS lead_price_options (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id        UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  name           TEXT NOT NULL,
  user_count     TEXT,
  content_count  INTEGER,
  list_price     NUMERIC(12, 2),
  discount_price NUMERIC(12, 2),
  is_selected    BOOLEAN NOT NULL DEFAULT false,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE lead_price_options IS
  'Lead''e verilebilecek fiyat seçenekleri. Satırlar ALTERNATİFTİR, toplanmaz.';
COMMENT ON COLUMN lead_price_options.name IS
  'Paket adı, teklifteki "Ürün veya Hizmet" sütununun karşılığı.';
COMMENT ON COLUMN lead_price_options.user_count IS
  'Metin, çünkü tekliflerde "160" kadar "120 + 25" de yazılabiliyor.';
COMMENT ON COLUMN lead_price_options.list_price IS
  'Teklifteki üstü çizili "Birim Fiyat". Kullanıcı başına fiyattır, paket toplamı değil.';
COMMENT ON COLUMN lead_price_options.discount_price IS
  'Teklifteki "İndirimli Birim Fiyat". Boşsa indirim yok, liste fiyatı geçerli.';
COMMENT ON COLUMN lead_price_options.is_selected IS
  'Okulun yöneldiği seçenek. leads.estimated_value bu satırdan hesaplanır.';

CREATE INDEX IF NOT EXISTS lead_price_options_lead_idx
  ON lead_price_options(lead_id, sort_order);

-- Bir lead'de en fazla bir seçenek işaretli olabilir.
CREATE UNIQUE INDEX IF NOT EXISTS lead_price_options_tek_secim_idx
  ON lead_price_options(lead_id) WHERE is_selected;

-- 3) RLS: görünürlük tamamen lead'e devredilir --------------------------
-- leads üzerinde RLS açık olduğu için alt sorgu zaten kullanıcının
-- görebildiği lead'lere iniyor. Politikayı burada tekrar yazmak yerine
-- devretmek, leads politikası değiştiğinde (ör. operasyon departmanının
-- teklif aşamalarını görmesi) bu tablonun sessizce geride kalmasını önler.
ALTER TABLE lead_price_options ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lead_price_options_select ON lead_price_options;
CREATE POLICY lead_price_options_select ON lead_price_options
  FOR SELECT USING (lead_id IN (SELECT id FROM leads));

DROP POLICY IF EXISTS lead_price_options_insert ON lead_price_options;
CREATE POLICY lead_price_options_insert ON lead_price_options
  FOR INSERT WITH CHECK (
    get_my_role() IN ('admin', 'member') AND lead_id IN (SELECT id FROM leads)
  );

DROP POLICY IF EXISTS lead_price_options_update ON lead_price_options;
CREATE POLICY lead_price_options_update ON lead_price_options
  FOR UPDATE USING (
    get_my_role() IN ('admin', 'member') AND lead_id IN (SELECT id FROM leads)
  );

DROP POLICY IF EXISTS lead_price_options_delete ON lead_price_options;
CREATE POLICY lead_price_options_delete ON lead_price_options
  FOR DELETE USING (
    get_my_role() IN ('admin', 'member') AND lead_id IN (SELECT id FROM leads)
  );
