-- ============================================================
-- Atanan kişi listesine hesapsız üye eklenebilsin
-- ============================================================
-- Leadler'deki "Atanan kişi" listesi team_members'tan geliyor, ama
-- team_members.id → auth.users(id) olduğu için bir ismi listeye koymanın
-- tek yolu o kişiye Supabase Auth hesabı açmaktı. Ekipte henüz hesabı
-- olmayan ama lead sorumlusu olarak seçilmesi gereken kişiler var.
--
-- GÜVENLİK: RLS'in tamamı `id = auth.uid()` eşleşmesine dayanıyor
-- (get_my_role, get_my_department, leads_select...). Hesapsız satırın id'si
-- hiçbir oturumun auth.uid()'siyle eşleşmediği için normal kullanımda o
-- satırın `role` değeri kimseye yetki vermez — yerelde ölçüldü: member
-- yalnız kendi lead'ini, admin hepsini görüyor, hesapsız satır bunu
-- değiştirmiyor.
--
-- AMA MUTLAK DEĞİL: Supabase Admin API hesap yaratırken id SEÇİLEBİLİYOR.
-- Biri hesapsız bir satırın id'siyle hesap açarsa o satırın rolünü devralır.
-- Bu yalnız admin'in yapabileceği bir şey, yani yetki yükseltme yolu değil;
-- yine de hesapsız üyeler EN DÜŞÜK rolle ('viewer') açılmalı ki o senaryoda
-- bile bir şey kazandırmasın. Yer tutucunun rolü zaten hiçbir yerde
-- kullanılmıyor: atama listesi sadece is_active'e bakıyor.
--
-- SONUÇ (bilinerek kabul ediliyor): Hesapsız birine atanan lead,
-- leads_select gereği yalnızca admin'lere ve teklif aşamasındaki
-- operasyon departmanına görünür. Kişinin kendisi giriş yapamadığı için
-- zaten göremez. Hesabı açıldığında lead'leri yeniden atamak gerekir.
--
-- İLERİSİ İÇİN UYARI: Bu kişilerden birine sonradan gerçek Auth hesabı
-- açılırsa handle_new_user AYRI bir team_members satırı yazar ve listede
-- aynı isim iki kez görünür. O gün iki satırı elle birleştirmek gerekir
-- (lead/aktivite referanslarını yeni id'ye taşıyıp eskisini silmek).
-- Otomatik devralma denenmedi: referans veren FK'lar ON UPDATE CASCADE
-- taşımadığı için satırın id'si yerinde değiştirilemiyor.

-- 1) auth.users bağını kaldır.
--    Kısıt adını tahmin etmiyoruz: `DROP CONSTRAINT IF EXISTS <yanlış ad>`
--    sessizce başarılı olur ve migrasyon hiçbir şey yapmadan geçerdi.
--    Katalogdan buluyor, sonra gerçekten gittiğini doğruluyoruz.
DO $$
DECLARE kisit text;
BEGIN
  SELECT conname INTO kisit
  FROM pg_constraint
  WHERE conrelid = 'team_members'::regclass
    AND contype  = 'f'
    AND confrelid = 'auth.users'::regclass;

  IF kisit IS NOT NULL THEN
    EXECUTE format('ALTER TABLE team_members DROP CONSTRAINT %I', kisit);
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'team_members'::regclass
      AND contype  = 'f'
      AND confrelid = 'auth.users'::regclass
  ) THEN
    RAISE EXCEPTION 'team_members → auth.users bağı kaldırılamadı.';
  END IF;
END $$;

-- 2) Hesapsız üyenin e-postası olmaz. UNIQUE kısıtı duruyor; Postgres'te
--    NULL'lar birbirine eşit sayılmadığı için birden çok hesapsız üye olabilir.
ALTER TABLE team_members ALTER COLUMN email DROP NOT NULL;

COMMENT ON TABLE team_members IS
  'Ekip üyesi. Auth hesabı ŞART DEĞİL: email NULL olan satır yalnızca '
  'atama listesinde seçilebilen bir isimdir, giriş yapamaz ve rolü yetki vermez.';

COMMENT ON COLUMN team_members.email IS
  'NULL ise bu üyenin Auth hesabı yok — sadece atama listesinde görünür.';
