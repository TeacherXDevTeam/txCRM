/**
 * Lead arama filtresi.
 *
 * Arama sunucuya taşındı: PostgREST'in `or()` filtresi virgül ve parantezle
 * ayrıştırıldığı için kullanıcının yazdığı metin doğrudan gömülürse filtre
 * bozulur (ör. "Ahmet, Mehmet" iki ayrı koşula bölünür).
 */
import { describe, it, expect } from "vitest";
import { aramaFiltresi, leadSiralama, LEAD_SELECT, LEAD_SELECT_ARAMA } from "@/components/leads/lead-query";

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
