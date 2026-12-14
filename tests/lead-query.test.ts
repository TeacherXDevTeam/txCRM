/**
 * Lead arama filtresi.
 *
 * Arama sunucuya taşındı: PostgREST'in `or()` filtresi virgül ve parantezle
 * ayrıştırıldığı için kullanıcının yazdığı metin doğrudan gömülürse filtre
 * bozulur (ör. "Ahmet, Mehmet" iki ayrı koşula bölünür).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  aramaFiltresi,
  leadSiralama,
  LEAD_SELECT,
  LEAD_SELECT_ARAMA,
  LEAD_KISI_ALANLARI,
  LEAD_ALANLARI,
} from "@/components/leads/lead-query";

describe("aramaFiltresi", () => {
  it("iki alanı da ilike ile tarar", () => {
    expect(aramaFiltresi("ahmet")).toBe(
      'full_name.ilike."%ahmet%",organization.ilike."%ahmet%"',
    );
  });

  it("virgülü değerin içinde bırakır, filtreyi bölmez", () => {
    // Tırnak içinde kaldığı için PostgREST ayrıştırıcısı iki koşul görmez.
    expect(aramaFiltresi("Ahmet, Mehmet")).toBe(
      'full_name.ilike."%Ahmet, Mehmet%",organization.ilike."%Ahmet, Mehmet%"',
    );
  });

  it("çift tırnak ve ters bölüyü atar", () => {
    expect(aramaFiltresi('a"b\\c')).toBe(
      'full_name.ilike."%abc%",organization.ilike."%abc%"',
    );
  });

  it("baştaki ve sondaki boşlukları kırpar", () => {
    expect(aramaFiltresi("  koleji  ")).toContain('"%koleji%"');
  });

  it("parantezi değerin içinde bırakır", () => {
    expect(aramaFiltresi("A (B)")).toBe(
      'full_name.ilike."%A (B)%",organization.ilike."%A (B)%"',
    );
  });
});

describe("leadSiralama", () => {
  it("created_at'ten sonra id ile kırar — sayfalama kararlı olsun", () => {
    // Toplu aktarımda yüzlerce lead aynı created_at damgasını taşıyabiliyor;
    // tek kolonla sıralanan sayfalamada satırlar tekrarlanır veya kaybolur.
    const cagrilar: Array<[string, boolean]> = [];
    const sahteSorgu = {
      order(kolon: string, { ascending }: { ascending: boolean }) {
        cagrilar.push([kolon, ascending]);
        return this;
      },
    };
    leadSiralama(sahteSorgu);
    expect(cagrilar).toEqual([["created_at", false], ["id", false]]);
  });
});

describe("lead select tanımları", () => {
  it("arama sürümü kişi ilişkisini iç birleşim yapar", () => {
    // Kişi alanlarında filtrelenecekse ilişki !inner olmak zorunda.
    expect(LEAD_SELECT_ARAMA).toContain("contact:contacts!inner(");
    expect(LEAD_SELECT).not.toContain("!inner");
  });

  it("iki sürüm aynı kolonları getirir", () => {
    expect(LEAD_SELECT_ARAMA.replace("!inner", "")).toBe(LEAD_SELECT);
  });
});

/*
 * Select ile kartın okuduğu alanlar ayrışırsa SESSİZ gerileme olur: sorgu
 * alanı getirmez, `lead.contact.phone` undefined olur, `{... && ...}` koşulu
 * bloğu hiç basmaz. type-check yakalamaz, çünkü sayfa sonucu
 * `as unknown as LeadCardData[]` ile cast ediliyor. Bu yüzden bağı test tutar.
 */
describe("lead select — kartın okuduğu alanları kapsar", () => {
  const kartKaynagi = readFileSync(
    join(__dirname, "..", "components", "leads", "lead-card.tsx"),
    "utf8",
  );
  const kartinOkudugu = [
    ...new Set([...kartKaynagi.matchAll(/lead\.contact\.(\w+)/g)].map((m) => m[1])),
  ];

  it("kartta gerçekten okunan alan bulunuyor (test boşa çalışmasın)", () => {
    expect(kartinOkudugu).toContain("full_name");
  });

  it("kartın okuduğu her alan select'te var", () => {
    const eksikler = kartinOkudugu.filter(
      (alan) => !(LEAD_KISI_ALANLARI as readonly string[]).includes(alan),
    );
    expect(eksikler).toEqual([]);
  });

  it("alan listesinin tamamı iki select'e de giriyor", () => {
    for (const alan of LEAD_KISI_ALANLARI) {
      expect(LEAD_SELECT).toContain(alan);
      expect(LEAD_SELECT_ARAMA).toContain(alan);
    }
  });

  it("iletişim alanları select'te duruyor", () => {
    // PR #49 kartta telefon/e-posta/görev gösteriyor; sorgudan düşerse
    // özellik sessizce geri alınmış olur.
    for (const alan of ["phone", "email", "title"]) {
      expect(LEAD_SELECT).toContain(alan);
      expect(LEAD_SELECT_ARAMA).toContain(alan);
    }
  });
});

/*
 * Aynı tuzak lead'in KENDİ alanları için de geçerli. `urunler` select'ten
 * düşerse kart rozetleri basmaz, `urunleriCoz(undefined)` boş liste döndürür
 * ve hiçbir şey hata vermez — ürün alanı sessizce yok olur.
 */
describe("lead select — kartın okuduğu lead alanlarını kapsar", () => {
  const kartKaynagi = readFileSync(
    join(__dirname, "..", "components", "leads", "lead-card.tsx"),
    "utf8",
  );
  /** İlişkiler select'te ayrı yazılıyor, kolon listesinde aranmaz. */
  const ILISKILER = ["contact", "assignee"];
  const kartinOkudugu = [
    ...new Set([...kartKaynagi.matchAll(/lead\.([a-z_]+)/g)].map((m) => m[1])),
  ].filter((a) => !ILISKILER.includes(a));

  it("kartta gerçekten lead alanı okunuyor (test boşa çalışmasın)", () => {
    expect(kartinOkudugu).toContain("stage");
    expect(kartinOkudugu.length).toBeGreaterThan(3);
  });

  it("kartın okuduğu her lead alanı select'te var", () => {
    const eksikler = kartinOkudugu.filter(
      (alan) => !(LEAD_ALANLARI as readonly string[]).includes(alan),
    );
    expect(eksikler).toEqual([]);
  });

  it("urunler iki select'te de duruyor", () => {
    expect(LEAD_SELECT).toContain("urunler");
    expect(LEAD_SELECT_ARAMA).toContain("urunler");
  });
});

/*
 * Düzenleme formu da lead alanı okuyor ve o da cast'lenmiş veriyle besleniyor.
 * `contact_id` ile `assigned_to` select'te yokken form kişiyi boş gösterip her
 * düzenlemede yeniden seçmeye zorluyordu, atamayı da kaydederken null yazıyordu
 * — ikisi de sessizce. Tip artık çağrı yerlerini koruyor ama kolonun SORGUDAN
 * düşmesini yakalayamaz (sayfa `as unknown as LeadCardData[]` ile cast ediyor).
 */
describe("lead select — düzenleme formunun okuduğu alanları kapsar", () => {
  const formKaynagi = readFileSync(
    join(__dirname, "..", "components", "leads", "lead-form.tsx"),
    "utf8",
  );
  const formunOkudugu = [
    ...new Set([...formKaynagi.matchAll(/\blead\??\.([a-z_]+)/g)].map((m) => m[1])),
  ];

  it("formda gerçekten lead alanı okunuyor (test boşa çalışmasın)", () => {
    expect(formunOkudugu).toContain("contact_id");
    expect(formunOkudugu).toContain("assigned_to");
  });

  it("formun okuduğu her alan select'te var", () => {
    const eksikler = formunOkudugu.filter(
      (alan) => !(LEAD_ALANLARI as readonly string[]).includes(alan),
    );
    expect(eksikler).toEqual([]);
  });

  it("formu dolduran iki kimlik alanı iki select'te de duruyor", () => {
    for (const alan of ["contact_id", "assigned_to"]) {
      expect(LEAD_SELECT).toContain(alan);
      expect(LEAD_SELECT_ARAMA).toContain(alan);
    }
  });
});
