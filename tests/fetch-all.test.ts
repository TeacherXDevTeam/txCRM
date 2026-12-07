/**
 * PostgREST'in sessiz 1000 satır kesmesi.
 *
 * Leadler panosu bütün lead'leri tek sorguda çekiyordu; 1000'i aşınca
 * PostgREST hata vermeden eksik veri döndürüyor, pano da pipeline toplamını
 * ve sayıları eksik gösteriyordu. Sayfalama burada sınanıyor: eksilen sayfada
 * durmak, hatayı yutmamak, emniyet sınırını aşmamak.
 */
import { describe, it, expect } from "vitest";
import { fetchAllRows, POSTGREST_SAYFA_SINIRI } from "@/lib/supabase/fetch-all";

/** `adet` satırlık sahte tabloyu `.range()` semantiğiyle sayfalayan sorgu. */
function sahteTablo(adet: number) {
  const cagrilar: Array<[number, number]> = [];
  const tablo = Array.from({ length: adet }, (_, i) => ({ id: i }));
  const getir = async (bas: number, son: number) => {
    cagrilar.push([bas, son]);
    return { data: tablo.slice(bas, son + 1), error: null };
  };
  return { getir, cagrilar };
}

describe("fetchAllRows", () => {
  it("tek sayfaya sığan veriyi tek istekte çeker", async () => {
    const { getir, cagrilar } = sahteTablo(169);
    const { rows, error } = await fetchAllRows(getir, { sayfaBoyu: 1000 });
    expect(error).toBeNull();
    expect(rows).toHaveLength(169);
    expect(cagrilar).toEqual([[0, 999]]);
  });

  it("tam sayfa dolduğunda bir sonraki sayfayı da ister", async () => {
    const { getir, cagrilar } = sahteTablo(2500);
    const { rows, error } = await fetchAllRows(getir, { sayfaBoyu: 1000 });
    expect(error).toBeNull();
    expect(rows).toHaveLength(2500);
    expect(cagrilar).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("satır sayısı sayfa boyunun tam katıysa boş sayfayla kapatır", async () => {
    const { getir, cagrilar } = sahteTablo(2000);
    const { rows, error } = await fetchAllRows(getir, { sayfaBoyu: 1000 });
    expect(error).toBeNull();
    expect(rows).toHaveLength(2000);
    expect(cagrilar).toHaveLength(3);
  });

  it("sorgu hatasını yutmaz, o ana kadarki satırları da verir", async () => {
    let cagri = 0;
    const { rows, error } = await fetchAllRows(async (bas, son) => {
      cagri++;
      if (cagri === 2) return { data: null, error: { message: "RLS reddetti" } };
      return { data: Array.from({ length: son - bas + 1 }, (_, i) => ({ id: bas + i })), error: null };
    }, { sayfaBoyu: 1000 });
    expect(error).toBe("RLS reddetti");
    expect(rows).toHaveLength(1000);
  });

  it("sonsuz döngüye girmez, emniyet sınırını hata olarak bildirir", async () => {
    // Her sayfa dolu dönen bozuk sorgu: durma koşulu hiç gerçekleşmiyor.
    const { error } = await fetchAllRows(
      async (bas, son) => ({ data: Array.from({ length: son - bas + 1 }, (_, i) => ({ id: bas + i })), error: null }),
      { sayfaBoyu: 100 },
    );
    expect(error).toMatch(/sayfalama sınırına takıldı/);
  });

  it("sayfa boyunu PostgREST sınırının üstüne çıkarmaz", async () => {
    const { getir, cagrilar } = sahteTablo(10);
    await fetchAllRows(getir, { sayfaBoyu: 5000 });
    expect(cagrilar[0]).toEqual([0, POSTGREST_SAYFA_SINIRI - 1]);
  });
});
