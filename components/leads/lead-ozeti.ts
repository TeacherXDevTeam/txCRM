/*
 * Panonun özet kutuları ve kolon sayıları.
 *
 * Kartlar artık aşama başına sayfalanarak geliyor; sayılar ve toplamlar
 * yüklenmiş kartlardan hesaplanırsa "Aktif Lead 25" gibi sessizce yanlış
 * değerler çıkar. Bu yüzden özet, bütün lead'lerin üç kolonluk hafif
 * kopyasından ayrıca hesaplanır.
 */
import { ALL_STAGES } from "@/components/leads/lead-stage-config";

export type LeadOzetSatiri = {
  stage: string;
  estimated_value: number | null;
  next_action_date: string | null;
};

export type LeadOzeti = {
  toplam: number;
  aktifSayi: number;
  pipelineDegeri: number;
  kazanilanDegeri: number;
  gecikenSayi: number;
  asamaSayilari: Record<string, number>;
  asamaDegerleri: Record<string, number>;
  /** Panoda kolonu olmayan aşamalar — kartları hiçbir kolonda görünmez. */
  panoDisiAsamalar: Array<{ stage: string; adet: number }>;
};

const PANO_ASAMALARI = new Set<string>(ALL_STAGES.map((s) => s.key));

export function kapandiMi(stage: string): boolean {
  return stage.startsWith("kapandi");
}

export function leadOzetiKur(
  satirlar: LeadOzetSatiri[],
  simdi: Date = new Date(),
): LeadOzeti {
  const asamaSayilari: Record<string, number> = {};
  const asamaDegerleri: Record<string, number> = {};
  let aktifSayi = 0;
  let pipelineDegeri = 0;
  let kazanilanDegeri = 0;
  let gecikenSayi = 0;

  for (const l of satirlar) {
    const deger = l.estimated_value ?? 0;
    asamaSayilari[l.stage] = (asamaSayilari[l.stage] ?? 0) + 1;
    asamaDegerleri[l.stage] = (asamaDegerleri[l.stage] ?? 0) + deger;

    if (kapandiMi(l.stage)) {
      if (l.stage === "kapandi_kazanildi") kazanilanDegeri += deger;
    } else {
      aktifSayi++;
      pipelineDegeri += deger;
      if (l.next_action_date && new Date(l.next_action_date) < simdi) gecikenSayi++;
    }
  }

  const panoDisiAsamalar = Object.entries(asamaSayilari)
    .filter(([stage]) => !PANO_ASAMALARI.has(stage))
    .map(([stage, adet]) => ({ stage, adet }))
    .sort((a, b) => b.adet - a.adet);

  return {
    toplam: satirlar.length,
    aktifSayi,
    pipelineDegeri,
    kazanilanDegeri,
    gecikenSayi,
    asamaSayilari,
    asamaDegerleri,
    panoDisiAsamalar,
  };
}
