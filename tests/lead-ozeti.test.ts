/**
 * Panonun özet kutuları.
 *
 * Kartlar aşama başına sayfalandığı için sayı ve toplamlar yüklenmiş
 * kartlardan hesaplanamaz; bütün lead'lerin hafif kopyasından çıkar. Burada
 * hesabın kendisi ve panoda kolonu olmayan aşamaların yakalanması sınanıyor.
 */
import { describe, it, expect } from "vitest";
import { leadOzetiKur, kapandiMi, type LeadOzetSatiri } from "@/components/leads/lead-ozeti";

const L = (
  stage: string,
  estimated_value: number | null = null,
  next_action_date: string | null = null,
): LeadOzetSatiri => ({ stage, estimated_value, next_action_date });

const SIMDI = new Date("2026-12-07T12:00:00Z");

describe("leadOzetiKur", () => {
  it("aktif lead'leri sayar, kapananları saymaz", () => {
    const o = leadOzetiKur(
      [L("yeni_baglanti"), L("teklif_verildi"), L("kapandi_kazanildi"), L("kapandi_kaybedildi")],
      SIMDI,
    );
    expect(o.toplam).toBe(4);
    expect(o.aktifSayi).toBe(2);
  });

  it("pipeline değerine yalnızca açık lead'leri katar", () => {
    const o = leadOzetiKur(
      [L("yeni_baglanti", 10_000), L("teklif_verildi", 5_000), L("kapandi_kazanildi", 90_000)],
      SIMDI,
    );
    expect(o.pipelineDegeri).toBe(15_000);
    expect(o.kazanilanDegeri).toBe(90_000);
  });

  it("kaybedilen lead'in değerini kazanılana yazmaz", () => {
    const o = leadOzetiKur([L("kapandi_kaybedildi", 40_000)], SIMDI);
    expect(o.kazanilanDegeri).toBe(0);
    expect(o.pipelineDegeri).toBe(0);
  });

  it("geciken aksiyonu yalnızca açık lead'lerde arar", () => {
    const o = leadOzetiKur(
      [
        L("yeni_baglanti", null, "2026-11-01"),   // geçmiş → geciken
        L("teklif_verildi", null, "2027-01-01"),  // gelecek
        L("kapandi_kazanildi", null, "2026-01-01"), // kapandı → sayılmaz
        L("ilk_gorusme", null, null),
      ],
      SIMDI,
    );
    expect(o.gecikenSayi).toBe(1);
  });

  it("aşama başına sayı ve toplam değer çıkarır", () => {
    const o = leadOzetiKur(
      [L("teklif_verildi", 1_000), L("teklif_verildi", 2_500), L("ilk_gorusme", 700)],
      SIMDI,
    );
    expect(o.asamaSayilari).toEqual({ teklif_verildi: 2, ilk_gorusme: 1 });
    expect(o.asamaDegerleri.teklif_verildi).toBe(3_500);
    expect(o.asamaDegerleri.ilk_gorusme).toBe(700);
  });

  it("panoda kolonu olmayan aşamaları bildirir", () => {
    // teklif_hazirlaniyor ve gorusme_yapildi DB enum'unda var, kanban'da yok;
    // kartları hiçbir kolona düşmediği için sessizce kaybolmasın.
    const o = leadOzetiKur(
      [L("teklif_hazirlaniyor"), L("gorusme_yapildi"), L("gorusme_yapildi"), L("yeni_baglanti")],
      SIMDI,
    );
    expect(o.panoDisiAsamalar).toEqual([
      { stage: "gorusme_yapildi", adet: 2 },
      { stage: "teklif_hazirlaniyor", adet: 1 },
    ]);
  });

  it("panodaki aşamalar için uyarı üretmez", () => {
    const o = leadOzetiKur([L("yeni_baglanti"), L("kapandi_kazanildi")], SIMDI);
    expect(o.panoDisiAsamalar).toEqual([]);
  });

  it("boş veriyle sıfırları döndürür", () => {
    const o = leadOzetiKur([], SIMDI);
    expect(o).toMatchObject({ toplam: 0, aktifSayi: 0, pipelineDegeri: 0, gecikenSayi: 0 });
  });
});

describe("kapandiMi", () => {
  it("kapandi_ önekli aşamaları kapanmış sayar", () => {
    expect(kapandiMi("kapandi_kazanildi")).toBe(true);
    expect(kapandiMi("kapandi_kaybedildi")).toBe(true);
    expect(kapandiMi("teklif_verildi")).toBe(false);
  });
});
