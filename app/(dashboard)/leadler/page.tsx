import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { LeadsBoard } from "@/components/leads/leads-board";
import type { LeadCardData } from "@/components/leads/lead-card";
import { ALL_STAGES } from "@/components/leads/lead-stage-config";
import {
  KANBAN_SAYFA,
  LISTE_SAYFA,
  LEAD_SELECT,
  LEAD_OZET_SELECT,
  leadSiralama,
} from "@/components/leads/lead-query";
import { leadOzetiKur, type LeadOzetSatiri } from "@/components/leads/lead-ozeti";
import { filtreyiCoz, urunFiltresiUygula } from "@/components/leads/lead-urun";

export const metadata = { title: "Leadler — TeacherX CRM" };

export default async function LeadlerPage({
  searchParams,
}: {
  searchParams?: { urun?: string | string[] };
}) {
  const supabase = createClient();

  /*
   * Ürün filtresi URL'de taşınıyor, bileşen durumunda değil. Sebebi:
   * özet kutuları ve kolon sayıları BURADA, bütün satırlardan hesaplanıyor.
   * Filtre yalnız tarayıcıda yaşasaydı sayılar süzülmemiş kalır, pano
   * "169 lead" derken 40 kart gösterirdi.
   */
  const urunFiltresi = filtreyiCoz(searchParams?.urun);
  const suz = <T extends Parameters<typeof urunFiltresiUygula>[0]>(s: T) =>
    urunFiltresiUygula(s, urunFiltresi);

  const { data: { user } } = await supabase.auth.getUser();

  /*
   * Sayfa eskiden bütün lead'leri tek sorguda, limitsiz çekiyordu. PostgREST
   * 1000 satırda kesiyor ve bunu hata olarak bildirmiyor; eşik aşıldığında
   * pano sessizce eksik kart ve eksik toplam gösterecekti.
   *
   * Artık: kartlar aşama başına ilk sayfa (gerisi "daha fazla yükle"),
   * sayılar/toplamlar ise bütün satırların üç kolonluk hafif kopyasından
   * sayfalanarak gelir.
   */
  const [ozetSonuc, listeSonuc, { data: memberRaw }, ...asamaSonuclari] = await Promise.all([
    fetchAllRows<LeadOzetSatiri>((bas, son) =>
      leadSiralama(suz(supabase.from("leads").select(LEAD_OZET_SELECT))).range(bas, son),
      { etiket: "leadler/ozet" },
    ),
    leadSiralama(suz(supabase.from("leads").select(LEAD_SELECT))).range(0, LISTE_SAYFA - 1),
    supabase.from("team_members").select("role").eq("id", user?.id ?? "").single(),
    ...ALL_STAGES.map((s) =>
      leadSiralama(suz(supabase.from("leads").select(LEAD_SELECT).eq("stage", s.key)))
        .range(0, KANBAN_SAYFA - 1),
    ),
  ]);

  const ozet = leadOzetiKur(ozetSonuc.rows);

  const kolonlar: Record<string, LeadCardData[]> = {};
  ALL_STAGES.forEach((s, i) => {
    kolonlar[s.key] = (asamaSonuclari[i]?.data ?? []) as unknown as LeadCardData[];
  });

  const veriHatasi = [
    ozetSonuc.error && `özet: ${ozetSonuc.error}`,
    listeSonuc.error && `liste: ${listeSonuc.error.message}`,
    ...ALL_STAGES.map((s, i) =>
      asamaSonuclari[i]?.error && `${s.label}: ${asamaSonuclari[i]!.error!.message}`,
    ),
  ].filter(Boolean).join(" · ") || null;

  const canWrite = (memberRaw as any)?.role !== "viewer";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Leadler</h1>
        <p className="text-sm text-gray-500 mt-1">Satış pipeline&apos;ı ve lead takibi</p>
      </div>
      <LeadsBoard
        kolonlar={kolonlar}
        listeSatirlari={(listeSonuc.data ?? []) as unknown as LeadCardData[]}
        ozet={ozet}
        veriHatasi={veriHatasi}
        canWrite={canWrite}
        urunFiltresi={urunFiltresi}
      />
    </div>
  );
}
