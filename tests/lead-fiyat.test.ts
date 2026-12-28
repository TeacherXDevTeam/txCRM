import { describe, it, expect } from "vitest";
import {
  kullaniciSayisi, gecerliBirimFiyat, secenekDegeri, indirimYuzdesi,
  seciliSecenek, tahminiDeger, doluSecenekler, secimiAta, bosSecenek,
  type FiyatSecenegi,
} from "@/components/leads/lead-fiyat";
import { ILLER, ILLER_ALFABETIK, ilGecerliMi } from "@/lib/iller";

function secenek(ek: Partial<FiyatSecenegi> = {}): FiyatSecenegi {
  return { ...bosSecenek(), name: "Paket", user_count: "160", list_price: 8000, ...ek };
}

describe("kullaniciSayisi", () => {
  it("düz sayıyı okur", () => expect(kullaniciSayisi("160")).toBe(160));
  it("boşlukları kırpar", () => expect(kullaniciSayisi("  160  ")).toBe(160));
  it("'120 + 25' biçimini toplar", () => expect(kullaniciSayisi("120 + 25")).toBe(145));
  it("boşluksuz toplamı da okur", () => expect(kullaniciSayisi("120+25")).toBe(145));
  it("ikiden fazla terimi toplar", () => expect(kullaniciSayisi("100 + 20 + 5")).toBe(125));
  it("serbest metinde null döner", () => expect(kullaniciSayisi("yaklaşık 100")).toBeNull());
  it("sıfır geçersizdir", () => expect(kullaniciSayisi("0")).toBeNull());
  it("boş metin null", () => expect(kullaniciSayisi("")).toBeNull());
  it("null/undefined güvenli", () => {
    expect(kullaniciSayisi(null)).toBeNull();
    expect(kullaniciSayisi(undefined)).toBeNull();
  });
  it("eksi sayı kabul etmez", () => expect(kullaniciSayisi("-5")).toBeNull());
});

describe("gecerliBirimFiyat", () => {
  it("indirim varsa indirimli fiyat", () =>
    expect(gecerliBirimFiyat(secenek({ discount_price: 3000 }))).toBe(3000));
  it("indirim yoksa liste fiyatı", () =>
    expect(gecerliBirimFiyat(secenek())).toBe(8000));
  it("ikisi de yoksa null", () =>
    expect(gecerliBirimFiyat(secenek({ list_price: null }))).toBeNull());
});

describe("secenekDegeri", () => {
  it("160 kullanıcı × 3.000 = 480.000", () =>
    expect(secenekDegeri(secenek({ discount_price: 3000 }))).toBe(480_000));
  it("160 kullanıcı × 5.000 = 800.000", () =>
    expect(secenekDegeri(secenek({ discount_price: 5000 }))).toBe(800_000));
  it("'120 + 25' × 3.000 = 435.000", () =>
    expect(secenekDegeri(secenek({ user_count: "120 + 25", discount_price: 3000 }))).toBe(435_000));
  it("kullanıcı sayısı okunamazsa null", () =>
    expect(secenekDegeri(secenek({ user_count: "belirsiz", discount_price: 3000 }))).toBeNull());
  it("fiyat yoksa null", () =>
    expect(secenekDegeri(secenek({ list_price: null }))).toBeNull());
});

describe("indirimYuzdesi", () => {
  it("8.000 → 3.000 %63", () =>
    expect(indirimYuzdesi(secenek({ discount_price: 3000 }))).toBe(63));
  it("8.000 → 6.000 %25", () =>
    expect(indirimYuzdesi(secenek({ discount_price: 6000 }))).toBe(25));
  it("indirim yoksa null", () => expect(indirimYuzdesi(secenek())).toBeNull());
  it("indirimli liste fiyatından büyükse null", () =>
    expect(indirimYuzdesi(secenek({ discount_price: 9000 }))).toBeNull());
});

describe("tahminiDeger — satırlar TOPLANMAZ", () => {
  const ikisi = [
    secenek({ name: "5 Eğitim", discount_price: 3000, is_selected: true }),
    secenek({ name: "10 Eğitim", discount_price: 5000 }),
  ];
  it("seçili seçenekten hesaplanır", () => expect(tahminiDeger(ikisi)).toBe(480_000));
  it("toplamı DÖNMEZ (480.000 + 800.000 olmamalı)", () =>
    expect(tahminiDeger(ikisi)).not.toBe(1_280_000));
  it("seçim değişince değer de değişir", () =>
    expect(tahminiDeger(secimiAta(ikisi, 1))).toBe(800_000));
  it("hiçbiri seçili değilse null", () =>
    expect(tahminiDeger(ikisi.map((s) => ({ ...s, is_selected: false })))).toBeNull());
  it("seçenek yoksa null", () => expect(tahminiDeger([])).toBeNull());
  it("seçili ama hesaplanamıyorsa null", () =>
    expect(tahminiDeger([secenek({ user_count: "?", is_selected: true })])).toBeNull());
});

describe("secimiAta — tek seçim", () => {
  it("yeni seçim öncekini düşürür", () => {
    const sonuc = secimiAta([secenek({ is_selected: true }), secenek(), secenek()], 2);
    expect(sonuc.map((s) => s.is_selected)).toEqual([false, false, true]);
  });
  it("tam olarak bir tane seçili kalır", () => {
    const sonuc = secimiAta([secenek(), secenek()], 0);
    expect(sonuc.filter((s) => s.is_selected)).toHaveLength(1);
  });
});

describe("seciliSecenek / doluSecenekler", () => {
  it("seçili olanı bulur", () =>
    expect(seciliSecenek([secenek({ name: "A" }), secenek({ name: "B", is_selected: true })])?.name).toBe("B"));
  it("seçili yoksa null", () => expect(seciliSecenek([secenek()])).toBeNull());
  it("adsız satırlar kaydedilmez", () =>
    expect(doluSecenekler([secenek({ name: "A" }), bosSecenek(), secenek({ name: " " })])).toHaveLength(1));
});

describe("iller", () => {
  it("81 il", () => expect(ILLER).toHaveLength(81));
  it("tekrar yok", () => expect(new Set(ILLER).size).toBe(81));
  it("alfabetik liste aynı sayıda", () => expect(ILLER_ALFABETIK).toHaveLength(81));
  it("Türkçe sıralama: Çanakkale, Denizli'den önce", () =>
    expect(ILLER_ALFABETIK.indexOf("Çanakkale")).toBeLessThan(ILLER_ALFABETIK.indexOf("Denizli")));
  it("İstanbul ve İzmir listede", () => {
    expect(ilGecerliMi("İstanbul")).toBe(true);
    expect(ilGecerliMi("İzmir")).toBe(true);
  });
  it("yanlış yazım reddedilir", () => {
    expect(ilGecerliMi("Istanbul")).toBe(false);
    expect(ilGecerliMi("istanbul")).toBe(false);
  });
  it("sayı/null güvenli", () => {
    expect(ilGecerliMi(42)).toBe(false);
    expect(ilGecerliMi(null)).toBe(false);
  });
});
