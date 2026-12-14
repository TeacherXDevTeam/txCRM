import { describe, it, expect } from "vitest";
import {
  URUNLER,
  URUN_ETIKET,
  SECILMEMIS,
  FILTRE_SECENEKLERI,
  TUM_URUNLER_LITERALI,
  urunMu,
  urunleriCoz,
  filtreyiCoz,
  urunFiltresiUygula,
} from "@/components/leads/lead-urun";

describe("urunMu", () => {
  it("tanıdığı değerleri kabul eder", () => {
    expect(urunMu("teacherx")).toBe(true);
    expect(urunMu("studentx")).toBe(true);
  });
  it("başka her şeyi reddeder", () => {
    for (const d of ["TeacherX", "", "parentx", null, undefined, 3, {}, ["teacherx"]]) {
      expect(urunMu(d)).toBe(false);
    }
  });
});

describe("urunleriCoz", () => {
  it("geçerli diziyi aynen döndürür", () => {
    expect(urunleriCoz(["teacherx", "studentx"])).toEqual(["teacherx", "studentx"]);
  });

  // Kart bu değeri cast edilmiş veriden okuyor; sorgudan düşerse undefined gelir.
  it("dizi olmayan her şey için boş liste verir", () => {
    for (const d of [undefined, null, "teacherx", 5, {}]) {
      expect(urunleriCoz(d)).toEqual([]);
    }
  });

  it("tanımadığı değeri atar, geri kalanı korur", () => {
    expect(urunleriCoz(["teacherx", "parentx", null, "studentx"]))
      .toEqual(["teacherx", "studentx"]);
  });

  it("boş dizi = ürün seçilmemiş", () => {
    expect(urunleriCoz([])).toEqual([]);
  });
});

describe("filtreyiCoz", () => {
  it("ürün adını filtre olarak alır", () => {
    expect(filtreyiCoz("studentx")).toBe("studentx");
  });
  it("seçilmemiş değerini tanır", () => {
    expect(filtreyiCoz(SECILMEMIS)).toBe(SECILMEMIS);
  });
  it("tanımadığı veya eksik değeri 'hepsi' sayar", () => {
    // URL'ye elle yazılan saçma bir değer sayfayı boş göstermemeli.
    for (const d of [undefined, "", "hepsi", "TEACHERX", "'; drop table leads;--"]) {
      expect(filtreyiCoz(d)).toBeNull();
    }
  });
  it("tekrarlanan parametrede ilkini alır", () => {
    expect(filtreyiCoz(["teacherx", "studentx"])).toBe("teacherx");
  });
});

describe("FILTRE_SECENEKLERI", () => {
  it("hepsi + her ürün + seçilmemiş", () => {
    expect(FILTRE_SECENEKLERI.map((s) => s.deger))
      .toEqual([null, ...URUNLER, SECILMEMIS]);
  });
  it("etiketler ürün sözlüğünden geliyor", () => {
    expect(FILTRE_SECENEKLERI.find((s) => s.deger === "studentx")?.etiket)
      .toBe(URUN_ETIKET.studentx);
  });
});

describe("urunFiltresiUygula", () => {
  function sahteSorgu() {
    const cagrilar: string[] = [];
    const s = {
      cagrilar,
      overlaps(k: string, v: readonly string[]) { cagrilar.push(`overlaps ${k} [${v}]`); return this; },
      not(k: string, op: string, v: string) { cagrilar.push(`not ${k} ${op} ${v}`); return this; },
    };
    return s;
  }

  it("filtre yoksa sorguya DOKUNMAZ", () => {
    const s = sahteSorgu();
    urunFiltresiUygula(s, null);
    expect(s.cagrilar).toEqual([]);
  });

  it("ürün seçiliyse overlaps uygular — dizi kesişimi", () => {
    const s = sahteSorgu();
    urunFiltresiUygula(s, "studentx");
    expect(s.cagrilar).toEqual(["overlaps urunler [studentx]"]);
  });

  it("'seçilmemiş' pozitif durumla AYNI operatörü kullanır", () => {
    // Boş dizi eşitliği (`eq.{}`) canlıda ölçülemediği için
    // "hiçbir ürünle kesişmeyen" deniyor; overlaps çalışıyorsa bu da çalışır.
    const s = sahteSorgu();
    urunFiltresiUygula(s, SECILMEMIS);
    expect(s.cagrilar).toEqual([`not urunler ov ${TUM_URUNLER_LITERALI}`]);
  });

  it("literal URUNLER'den türüyor — yeni ürün elle eklenmeyi beklemez", () => {
    expect(TUM_URUNLER_LITERALI).toBe(`{${URUNLER.join(",")}}`);
    for (const u of URUNLER) expect(TUM_URUNLER_LITERALI).toContain(u);
  });
});
