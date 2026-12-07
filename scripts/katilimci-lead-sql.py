#!/usr/bin/env python3
"""
Katılımcı listesinden (.docx) lead aktarım SQL'i üretir.

    python3 scripts/katilimci-lead-sql.py katılımcılar.docx > katilimcilar.sql

NEDEN PYTHON: kaynak bir Word dosyası. Projedeki diğer betikler .mjs ama
Node'da docx okumak için yeni bir bağımlılık gerekirdi; python-docx zaten
standart ve dosya bu makineden çıkmıyor.

BEKLENEN TABLO BİÇİMİ
    SAYI | OKUL ADI | TEMSİLCİSİ | GÖREVİ | GSM | İL
Bir satırda birden çok kişi olabilir (hücre içinde alt alta); ad, görev ve
GSM satır satır eşleşir.

ÜRETİLEN SQL'İN İLKELERİ
- Tek transaction; bir şey patlarsa hiçbiri yazılmaz
- TEKRAR ÇALIŞTIRILABİLİR: var olan okul/kişi/lead yeniden eklenmez
- Kişi telefonla tekilleştirilir: aynı kişi birden çok okulda görünüyorsa
  TEK kişi kaydı, okul başına AYRI lead açılır (doğru CRM şekli)
- Okul adı eşleşmesi normalleştirilmiş adla (projedeki Mektebim kuralı)
"""

import re
import sys
from pathlib import Path

try:
    import docx
except ImportError:
    sys.exit("python-docx gerekli:  pip3 install python-docx")

# Rapor/okul eşleştirmesinde kullanılan ayırt edici olmayan kelimeler.
# supabase/seed/beklenen-grup-mektebim.sql ile aynı liste.
GENEL = ("okullari|okulu|okul|koleji|kolej|egitim kurumlari|kurumlari|ozel"
         "|anadolu lisesi|lisesi|anaokulu|genel merkez")
TR_MAP = str.maketrans("İIıŞşĞğÜüÖöÇçÂâÎîÛû", "iiissgguuooccaaiiuu")

LEAD_KAYNAGI = "etkinlik"       # lead_source_enum
LEAD_ASAMASI = "yeni_baglanti"  # lead_stage_enum
KISI_TIPI = "potansiyel"        # contact_type_enum


def norm(ad: str) -> str:
    """CRM'deki okul adıyla karşılaştırmak için sadeleştirir."""
    s = ad.translate(TR_MAP).lower()
    s = re.sub(GENEL, "", s)
    return re.sub(r"[^a-z0-9]", "", s)


def parcala(hucre: str):
    return [x.strip() for x in re.split(r"[\n\r]+", hucre) if x.strip()]


def telefon(ham: str) -> str | None:
    """Rakamları ayıklar; 10 haneye inmiyorsa telefon değildir."""
    r = re.sub(r"\D", "", ham)
    if len(r) == 12 and r.startswith("90"):
        r = r[2:]
    if len(r) == 11 and r.startswith("0"):
        r = r[1:]
    return r if len(r) == 10 and r.startswith("5") else None


def baslik(s: str) -> str:
    """
    ANKARA → Ankara, ŞANLIURFA → Şanlıurfa.

    Sıra önemli: 'I' küçültülmeden ÖNCE 'ı'ya çevrilmeli. Python'un lower()'ı
    'I' → 'i' yapar; bu Türkçe'de yanlıştır ve "Şanliurfa" üretiyordu.
    """
    out = []
    for kelime in s.split():
        if not kelime:
            continue
        ilk = "I" if kelime[0] == "ı" else kelime[0].upper()
        govde = kelime[1:].replace("I", "ı").replace("İ", "i").lower()
        out.append(ilk + govde)
    return " ".join(out)


def ad_temizle(s: str) -> str:
    """Kaynak dosyada adların sonunda '-' gibi artıklar kalmış."""
    return re.sub(r"[\s\-–—.,;:]+$", "", s).strip()


def q(v) -> str:
    if v is None or v == "":
        return "null"
    return "'" + str(v).replace("'", "''") + "'"


def oku(yol: str):
    d = docx.Document(yol)
    kisiler, uyarilar = [], []
    for t in d.tables:
        for r in t.rows:
            c = [x.text.strip() for x in r.cells]
            if len(c) < 6 or not c[0].strip() or c[0].upper().startswith("SAYI"):
                continue
            okul, il = c[1].strip(), c[5].strip()
            adlar, gorevler, gsmler = parcala(c[2]), parcala(c[3]), parcala(c[4])
            for i, ad in enumerate(adlar):
                ham_gsm = gsmler[i] if i < len(gsmler) else ""
                tel = telefon(ham_gsm)
                if ham_gsm and not tel:
                    # Kaynak dosyada GSM sütununa metin yazılmış ("GENEL MERKEZ").
                    # Atmıyoruz: nota taşınıyor, kişi telefonsuz kaydediliyor.
                    uyarilar.append(f"{okul}: GSM yerine '{ham_gsm}' yazılmış — nota taşındı")
                kisiler.append({
                    "okul": okul,
                    "il": baslik(il.split("\n")[0]) if il else "",
                    "ad": ad_temizle(ad),
                    "gorev": gorevler[i] if i < len(gorevler) else "",
                    "tel": tel,
                    "gsm_notu": ham_gsm if (ham_gsm and not tel) else "",
                })
    return kisiler, uyarilar


# Kişi eşleştirme koşulu — contacts'a bağlanırken iki yerde kullanılıyor.
KISI_ESLES = ("(k.tel is not null and c.phone = k.tel)\n"
              "     or (k.tel is null and upper(c.full_name) = upper(k.ad))")

NOT_ONEKI = "Katılımcı listesi: "


def uret(kisiler, kaynak_dosya: str) -> str:
    # Kişi tekilleştirme: telefon varsa telefonla, yoksa ad+okul ile.
    # Aynı kişi birden çok okulda görünebiliyor; tek kişi, okul başına lead.
    kisi_anahtari = {}
    for k in kisiler:
        k["anahtar"] = k["tel"] or f"ad:{k['ad'].upper()}|{norm(k['okul'])}"
        kisi_anahtari.setdefault(k["anahtar"], k)

    okullar = {}
    for k in kisiler:
        okullar.setdefault(norm(k["okul"]), k)

    # Beklenen lead sayısı = farklı (kişi × okul) çifti
    beklenen_lead = len({(k["anahtar"], norm(k["okul"])) for k in kisiler})

    satirlar = ",\n".join(
        f"  ({q(k['okul'])}, {q(norm(k['okul']))}, {q(k['il'])}, "
        f"{q(k['ad'])}, {q(k['gorev'])}, {q(k['tel'])}, {q(k['gsm_notu'])})"
        for k in kisiler
    )
    # Supabase SQL Editor her ifadeyi KENDİ transaction'ında çalıştırıyor:
    # geçici tablo `on commit drop` ile anında düşüyor, `set_config(..., true)`
    # da bir sonraki ifadeye taşınmıyor. Bu yüzden veri her ifadeye yeniden
    # gömülüyor ve her ifade kendi başına yeniden çalıştırılabilir.
    cte = ("with katilimci (okul, norm_ad, il, ad, gorev, tel, gsm_notu) as (values\n"
           + satirlar + "\n)")

    kisi_kimlik = "coalesce(k.tel, 'ad:' || upper(k.ad) || '|' || k.norm_ad)"

    L = []
    A = L.append
    A("-- Katılımcı listesinden lead aktarımı")
    A(f"-- Kaynak: {Path(kaynak_dosya).name}")
    A(f"-- {len(kisiler)} katılımcı · {len(kisi_anahtari)} kişi · {len(okullar)} okul")
    A("--")
    A("-- Supabase SQL Editor sürümü: geçici tablo ve begin/commit YOK.")
    A("-- Editör her ifadeyi kendi transaction'ında çalıştırdığı için")
    A("-- geçici tablo hemen düşüyordu (42P01). Veri her ifadeye gömülü.")
    A("--")
    A("-- Adımlar bağımsız: her biri 'var olanı atla' kuralıyla çalışır,")
    A("-- yani tamamını ya da bir kısmını tekrar çalıştırmak güvenlidir.")
    A("-- Ortada bir adım patlarsa önceki adımlar yazılmış kalır; hatayı")
    A("-- düzeltip dosyayı baştan çalıştırmak yeterli, çift kayıt olmaz.")
    A("")

    # ── 0 ────────────────────────────────────────────────────────────────
    A("-- ── 0) Önkoşul: aktiviteyi sahiplenecek bir admin olmalı ──────────────")
    A("-- leads üzerindeki lead_stage_change trigger'ı her lead için bir")
    A("-- activities satırı yazıyor; created_by = COALESCE(auth.uid(),")
    A("-- NEW.assigned_to) ve bu kolon NOT NULL. SQL Editor'de auth.uid()")
    A("-- NULL döndüğü için lead'leri geçici olarak admin'e atıyoruz (adım 3),")
    A("-- sonra atamayı kaldırıyoruz (adım 4). Lead'ler ATANMAMIŞ kalır.")
    A("do $$ begin")
    A("  if not exists (select 1 from team_members where role = 'admin') then")
    A("    raise exception 'team_members içinde role = admin olan kayıt yok: "
      "aktivite kaydı sahipsiz kalacağı için aktarım durduruldu.';")
    A("  end if;")
    A("end $$;")
    A("")

    # ── 1 ────────────────────────────────────────────────────────────────
    A("-- ── 1) Eşleşmeyen okullar 'potansiyel' olarak açılır ──────────────────")
    A("-- Normalleştirilmiş ad eşleşmesi; var olan okula DOKUNULMAZ.")
    A(cte)
    A("insert into schools (name, city, school_type, status)")
    A("select distinct on (k.norm_ad) k.okul, k.il,")
    A("       'ozel'::school_type_enum, 'potansiyel'::school_status_enum")
    A("from katilimci k")
    A("where k.norm_ad <> '' and not exists (")
    A("  select 1 from schools s where " + NORM_SQL.format(col="s.name") + " = k.norm_ad")
    A(")")
    A("order by k.norm_ad;")
    A("")

    # ── 2 ────────────────────────────────────────────────────────────────
    A("-- ── 2) Kişiler ────────────────────────────────────────────────────────")
    A("-- Telefon kimliktir: aynı telefon zaten varsa yeni kişi açılmaz.")
    A(cte)
    A("insert into contacts (full_name, phone, title, organization, contact_type, notes)")
    A(f"select distinct on ({kisi_kimlik})")
    A("       k.ad, k.tel, nullif(k.gorev, ''), k.okul, " + q(KISI_TIPI) + "::contact_type_enum,")
    A("       nullif(k.gsm_notu, '')")
    A("from katilimci k")
    A("where not exists (")
    A("  select 1 from contacts c")
    A("  where " + KISI_ESLES)
    A(")")
    A(f"order by {kisi_kimlik};")
    A("")

    # ── 3 ────────────────────────────────────────────────────────────────
    A("-- ── 3) Lead'ler — kişi × okul ─────────────────────────────────────────")
    A("-- Aynı kişi birden çok okulda görünüyorsa her okul AYRI lead olur.")
    A("-- assigned_to geçici olarak admin: trigger'ın activities.created_by'si")
    A("-- boş kalmasın. Adım 4 bu atamayı kaldırıyor.")
    A(cte + ",")
    A("yonetici as (")
    A("  select id from team_members where role = 'admin' order by created_at limit 1")
    A(")")
    A("insert into leads (contact_id, school_id, stage, source, notes, assigned_to)")
    A("select distinct c.id, s.id,")
    A("       " + q(LEAD_ASAMASI) + "::lead_stage_enum, " + q(LEAD_KAYNAGI) + "::lead_source_enum,")
    A(f"       {q(NOT_ONEKI)} || k.okul || coalesce(' · ' || nullif(k.il, ''), ''),")
    A("       (select id from yonetici)")
    A("from katilimci k")
    A("join contacts c on " + KISI_ESLES)
    A("left join schools s on " + NORM_SQL.format(col="s.name") + " = k.norm_ad")
    A("where not exists (")
    A("  select 1 from leads l")
    A("  where l.contact_id = c.id and l.school_id is not distinct from s.id")
    A(");")
    A("")

    # ── 4 ────────────────────────────────────────────────────────────────
    A("-- ── 4) Atamayı kaldır — lead'ler atanmamış kalsın ─────────────────────")
    A("-- Yalnızca bu aktarımın yazdığı satırlar (notes öneki) hedeflenir;")
    A("-- stage değişmediği için trigger yeni aktivite yazmaz.")
    A("update leads set assigned_to = null")
    A("where source = " + q(LEAD_KAYNAGI) + "::lead_source_enum")
    A(f"  and notes like {q(NOT_ONEKI + '%')}")
    A("  and assigned_to is not null;")
    A("")

    # ── Kontrol ──────────────────────────────────────────────────────────
    A("-- ── 5) Kontrol ────────────────────────────────────────────────────────")
    A(f"-- beklenen_lead = {beklenen_lead} ise aktarım tam.")
    A("select")
    A(f"  {beklenen_lead} as beklenen_lead,")
    A("  (select count(*) from leads where notes like " + q(NOT_ONEKI + '%') + ") as yazilan_lead,")
    A("  (select count(*) from schools where status = 'potansiyel') as potansiyel_okul,")
    A("  (select count(*) from contacts where contact_type = " + q(KISI_TIPI)
      + "::contact_type_enum) as potansiyel_kisi,")
    A("  (select count(*) from leads where notes like " + q(NOT_ONEKI + '%')
      + " and school_id is null) as okulsuz_lead,")
    A("  (select count(*) from leads where notes like " + q(NOT_ONEKI + '%')
      + " and assigned_to is not null) as hala_atanmis;")
    return "\n".join(L)

# schools.name'i katilimci.norm_ad ile aynı kurala göre sadeleştiren ifade
NORM_SQL = (
    "regexp_replace(regexp_replace(lower(translate({col}, "
    "'İIıŞşĞğÜüÖöÇçÂâÎîÛû', 'iiissgguuooccaaiiuu')), "
    f"'({GENEL})', '', 'g'), '[^a-z0-9]', '', 'g')"
)


def main():
    if len(sys.argv) < 2:
        sys.exit("Kullanım: python3 scripts/katilimci-lead-sql.py <katilimcilar.docx>")
    yol = sys.argv[1]
    kisiler, uyarilar = oku(yol)
    if not kisiler:
        sys.exit("Dosyada beklenen sütunlara sahip satır bulunamadı.")

    benzersiz_kisi = len({k["tel"] or f"ad:{k['ad'].upper()}|{norm(k['okul'])}" for k in kisiler})
    print(f"  {len(kisiler)} katılımcı satırı", file=sys.stderr)
    print(f"  {benzersiz_kisi} farklı kişi "
          f"({len(kisiler) - benzersiz_kisi} kişi birden çok okulda)", file=sys.stderr)
    print(f"  {len({norm(k['okul']) for k in kisiler})} farklı okul", file=sys.stderr)
    for u in uyarilar:
        print(f"  ! {u}", file=sys.stderr)

    print(uret(kisiler, yol))


if __name__ == "__main__":
    main()
