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

    L = []
    A = L.append
    A("-- Katılımcı listesinden lead aktarımı")
    A(f"-- Kaynak: {Path(kaynak_dosya).name}")
    A(f"-- {len(kisiler)} katılımcı · {len(kisi_anahtari)} kişi · {len(okullar)} okul")
    A("--")
    A("-- Tek transaction: bir şey patlarsa hiçbiri yazılmaz.")
    A("-- TEKRAR ÇALIŞTIRILABİLİR: var olan okul/kişi/lead yeniden eklenmez.")
    A("")
    A("begin;")
    A("")
    A("-- ── 0) Aktivite kaydının sahibi ───────────────────────────────────────")
    A("-- leads üzerindeki on_lead_stage_change trigger'ı her lead için bir")
    A("-- activities satırı yazıyor ve created_by'yi COALESCE(auth.uid(),")
    A("-- NEW.assigned_to)'dan alıyor. SQL Editor'de auth.uid() NULL döner;")
    A("-- lead'ler de bilerek atanmamış olduğu için created_by NULL kalır ve")
    A("-- NOT NULL kısıtı tüm aktarımı düşürür. Oturumun kimliğini ilk admin'e")
    A("-- ayarlıyoruz: aktivitenin sahibi olur, lead'ler ATANMAMIŞ kalır.")
    A("-- `true` → yalnız bu transaction için geçerli.")
    A("select set_config('request.jwt.claims',")
    A("  json_build_object('sub',")
    A("    (select id from team_members where role = 'admin' order by created_at limit 1)")
    A("  )::text, true);")
    A("")
    A("do $$ begin")
    A("  if auth.uid() is null then")
    A("    raise exception 'Admin bulunamadı ya da auth.uid() okunamadı: aktivite kaydı sahipsiz kalır, aktarım durduruldu.';")
    A("  end if;")
    A("end $$;")
    A("")
    A("-- Katılımcı verisi. norm_ad = CRM okul adıyla eşleştirmek için sade hali.")
    A("create temporary table katilimci (")
    A("  okul text, norm_ad text, il text, ad text, gorev text, tel text, gsm_notu text")
    A(") on commit drop;")
    A("")
    A("insert into katilimci (okul, norm_ad, il, ad, gorev, tel, gsm_notu) values")
    satirlar = [
        f"  ({q(k['okul'])}, {q(norm(k['okul']))}, {q(k['il'])}, "
        f"{q(k['ad'])}, {q(k['gorev'])}, {q(k['tel'])}, {q(k['gsm_notu'])})"
        for k in kisiler
    ]
    A(",\n".join(satirlar) + ";")
    A("")
    A("-- ── 1) Eşleşmeyen okullar 'potansiyel' olarak açılır ──────────────────")
    A("-- Normalleştirilmiş ad eşleşmesi; var olan okula DOKUNULMAZ.")
    A("insert into schools (name, city, school_type, status)")
    A("select distinct on (k.norm_ad) k.okul, k.il,")
    A("       'ozel'::school_type_enum, 'potansiyel'::school_status_enum")
    A("from katilimci k")
    A("where k.norm_ad <> '' and not exists (")
    A("  select 1 from schools s where " + NORM_SQL.format(col="s.name") + " = k.norm_ad")
    A(");")
    A("")
    A("-- ── 2) Kişiler ────────────────────────────────────────────────────────")
    A("-- Telefon kimliktir: aynı telefon zaten varsa yeni kişi açılmaz.")
    A("insert into contacts (full_name, phone, title, organization, contact_type, notes)")
    A("select distinct on (coalesce(k.tel, 'ad:' || upper(k.ad) || '|' || k.norm_ad))")
    A("       k.ad, k.tel, nullif(k.gorev, ''), k.okul, " + q(KISI_TIPI) + "::contact_type_enum,")
    A("       nullif(k.gsm_notu, '')")
    A("from katilimci k")
    A("where not exists (")
    A("  select 1 from contacts c")
    A("  where (k.tel is not null and c.phone = k.tel)")
    A("     or (k.tel is null and upper(c.full_name) = upper(k.ad))")
    A(");")
    A("")
    A("-- ── 3) Lead'ler — kişi × okul ─────────────────────────────────────────")
    A("-- Aynı kişi birden çok okulda görünüyorsa her okul AYRI lead olur.")
    A("-- assigned_to bilerek boş: RLS gereği bu lead'leri yalnız admin görür.")
    A("insert into leads (contact_id, school_id, stage, source, notes)")
    A("select distinct c.id, s.id,")
    A("       " + q(LEAD_ASAMASI) + "::lead_stage_enum, " + q(LEAD_KAYNAGI) + "::lead_source_enum,")
    A(f"       'Katılımcı listesi: ' || k.okul || coalesce(' · ' || nullif(k.il, ''), '')")
    A("from katilimci k")
    A("join contacts c on (k.tel is not null and c.phone = k.tel)")
    A("                or (k.tel is null and upper(c.full_name) = upper(k.ad))")
    A("left join schools s on " + NORM_SQL.format(col="s.name") + " = k.norm_ad")
    A("where not exists (")
    A("  select 1 from leads l")
    A("  where l.contact_id = c.id and l.school_id is not distinct from s.id")
    A(");")
    A("")
    A("-- ── Kontrol — commit'ten önce bakın ───────────────────────────────────")
    A("select")
    A("  (select count(*) from katilimci)                                   as katilimci_satiri,")
    A("  (select count(*) from schools where status = 'potansiyel')         as potansiyel_okul,")
    A("  (select count(*) from contacts where contact_type = " + q(KISI_TIPI) + "::contact_type_enum) as potansiyel_kisi,")
    A("  (select count(*) from leads where source = " + q(LEAD_KAYNAGI) + "::lead_source_enum) as etkinlik_leadi,")
    A("  (select count(*) from leads where source = " + q(LEAD_KAYNAGI) + "::lead_source_enum")
    A("     and school_id is null) as okulsuz_lead;")
    A("")
    A("commit;")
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
