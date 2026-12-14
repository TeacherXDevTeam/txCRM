"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, LayoutList, Columns, Pencil, Trash2, AlertTriangle, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LeadCard, type LeadCardData } from "@/components/leads/lead-card";
import { LeadForm } from "@/components/leads/lead-form";
import { STAGES, CLOSED_STAGES, ALL_STAGES, STAGE_LABEL, SOURCE_LABEL } from "@/components/leads/lead-stage-config";
import {
  KANBAN_SAYFA,
  LISTE_SAYFA,
  ARAMA_SINIRI,
  ARAMA_EN_AZ_KARAKTER,
  LEAD_SELECT,
  LEAD_SELECT_ARAMA,
  leadSiralama,
  aramaFiltresi,
  type LeadStage,
} from "@/components/leads/lead-query";
import { leadOzetiKur, kapandiMi, type LeadOzeti } from "@/components/leads/lead-ozeti";
import {
  FILTRE_SECENEKLERI,
  urunFiltresiUygula,
  type UrunFiltresi,
} from "@/components/leads/lead-urun";
import { formatCurrency, formatDate } from "@/lib/utils";

interface LeadsBoardProps {
  /** Aşama → ilk sayfa kartları (sunucudan). */
  kolonlar: Record<string, LeadCardData[]>;
  /** Liste görünümünün ilk sayfası. */
  listeSatirlari: LeadCardData[];
  /** Bütün lead'lerden hesaplanmış sayı ve toplamlar. */
  ozet: LeadOzeti;
  veriHatasi: string | null;
  canWrite: boolean;
  /** URL'den gelen ürün filtresi. Sunucu sorguları da bununla süzüldü. */
  urunFiltresi: UrunFiltresi;
}

type AramaSonucu = {
  satirlar: LeadCardData[];
  toplam: number;
  kesildi: boolean;
};

export function LeadsBoard({
  kolonlar, listeSatirlari, ozet, veriHatasi, canWrite, urunFiltresi,
}: LeadsBoardProps) {
  const router = useRouter();
  const [view, setView]            = useState<"kanban" | "list">("kanban");
  const [showForm, setShowForm]    = useState(false);
  const [defaultStage, setDefault] = useState("yeni_baglanti");
  const [search, setSearch]        = useState("");

  // Sunucudan gelen ilk sayfalar; "daha fazla yükle" bunların üstüne ekler.
  const [kartlar, setKartlar]   = useState(kolonlar);
  const [liste, setListe]       = useState(listeSatirlari);
  const [yukleniyor, setYukleniyor] = useState<Record<string, boolean>>({});
  const [listeYukleniyor, setListeYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const [arama, setArama] = useState<AramaSonucu | null>(null);
  const [aramaYukleniyor, setAramaYukleniyor] = useState(false);

  // Kart silindiğinde/aşaması değiştiğinde router.refresh() yeni ilk sayfaları
  // getirir; yerel durum bunlarla eşitlenmezse ekranda eski veri kalır.
  useEffect(() => { setKartlar(kolonlar); }, [kolonlar]);
  useEffect(() => { setListe(listeSatirlari); }, [listeSatirlari]);

  /*
   * Sunucudaki ilk sayfalar süzülmüş geldi; "daha fazla yükle" ve arama
   * AYNI filtreyi uygulamazsa süzülmemiş kartlar listeye sızar.
   */
  const suz = useCallback(
    <T extends Parameters<typeof urunFiltresiUygula>[0]>(s: T) =>
      urunFiltresiUygula(s, urunFiltresi),
    [urunFiltresi],
  );

  const aramaTerimi = search.trim();
  const aramaAktif  = aramaTerimi.length >= ARAMA_EN_AZ_KARAKTER;

  /*
   * Arama sunucuda çalışır. Eskiden yüklenmiş lead'ler arasında filtreliyordu;
   * kartlar sayfalandığı için bu, yüklenmemiş eşleşmeleri "sonuç yok" gibi
   * göstermek olurdu — düzeltmeye çalıştığımız sessiz eksikliğin aynısı.
   */
  useEffect(() => {
    if (!aramaAktif) { setArama(null); setAramaYukleniyor(false); return; }

    let iptal = false;
    setAramaYukleniyor(true);
    const zamanlayici = setTimeout(async () => {
      const supabase = createClient();
      const { data, count, error } = await leadSiralama(
        suz(supabase
          .from("leads")
          .select(LEAD_SELECT_ARAMA, { count: "exact" }))
          // Gömülü kaynağa filtre takma adı üzerinden verilir (select'te
          // `contact:contacts!inner`), tablo adı üzerinden değil.
          .or(aramaFiltresi(aramaTerimi), { referencedTable: "contact" }),
      ).range(0, ARAMA_SINIRI - 1);

      if (iptal) return;
      setAramaYukleniyor(false);
      if (error) { setHata(`Arama başarısız: ${error.message}`); return; }
      setHata(null);
      const satirlar = (data ?? []) as unknown as LeadCardData[];
      setArama({
        satirlar,
        toplam: count ?? satirlar.length,
        kesildi: (count ?? 0) > satirlar.length,
      });
    }, 250);

    return () => { iptal = true; clearTimeout(zamanlayici); };
  // `suz` bağımlılıkta OLMAK ZORUNDA: ürün filtresi değiştiğinde arama
  // yeniden koşmazsa ekranda süzülmemiş eski sonuçlar kalır.
  }, [aramaTerimi, aramaAktif, suz]);

  // Arama sırasında özet, eşleşen satırlardan hesaplanır.
  const gosterilenOzet = useMemo(
    () => (aramaAktif && arama ? leadOzetiKur(arama.satirlar) : ozet),
    [aramaAktif, arama, ozet],
  );

  // Arama sonuçları da kanban'da aşamalara dağıtılır.
  const aramaKolonlari = useMemo(() => {
    const m: Record<string, LeadCardData[]> = {};
    for (const l of arama?.satirlar ?? []) (m[l.stage] ??= []).push(l);
    return m;
  }, [arama]);

  const asamaKartlari = useCallback(
    (stage: string): LeadCardData[] =>
      aramaAktif ? (aramaKolonlari[stage] ?? []) : (kartlar[stage] ?? []),
    [aramaAktif, aramaKolonlari, kartlar],
  );

  /** Aşamanın toplam kart sayısı — yüklenenden değil, özetten. */
  const asamaToplami = useCallback(
    (stage: string): number =>
      aramaAktif
        ? (aramaKolonlari[stage]?.length ?? 0)
        : (gosterilenOzet.asamaSayilari[stage] ?? 0),
    [aramaAktif, aramaKolonlari, gosterilenOzet],
  );

  async function dahaFazlaAsama(stage: LeadStage) {
    const mevcut = kartlar[stage] ?? [];
    setYukleniyor((o) => ({ ...o, [stage]: true }));
    const supabase = createClient();
    const { data, error } = await leadSiralama(
      suz(supabase.from("leads").select(LEAD_SELECT).eq("stage", stage)),
    ).range(mevcut.length, mevcut.length + KANBAN_SAYFA - 1);
    setYukleniyor((o) => ({ ...o, [stage]: false }));
    if (error) { setHata(`Kartlar yüklenemedi: ${error.message}`); return; }
    setHata(null);
    const yeni = (data ?? []) as unknown as LeadCardData[];
    setKartlar((o) => ({ ...o, [stage]: [...(o[stage] ?? []), ...yeni] }));
  }

  async function dahaFazlaListe() {
    setListeYukleniyor(true);
    const supabase = createClient();
    const { data, error } = await leadSiralama(
      suz(supabase.from("leads").select(LEAD_SELECT)),
    ).range(liste.length, liste.length + LISTE_SAYFA - 1);
    setListeYukleniyor(false);
    if (error) { setHata(`Liste yüklenemedi: ${error.message}`); return; }
    setHata(null);
    setListe((o) => [...o, ...((data ?? []) as unknown as LeadCardData[])]);
  }

  function openNewLead(stage = "yeni_baglanti") {
    setDefault(stage);
    setShowForm(true);
  }

  const listeGosterilen = aramaAktif ? (arama?.satirlar ?? []) : liste;
  const listeToplam     = aramaAktif ? (arama?.toplam ?? 0) : gosterilenOzet.toplam;

  const uyarilar = [
    veriHatasi && `Veri eksik olabilir — ${veriHatasi}`,
    hata,
    gosterilenOzet.panoDisiAsamalar.length > 0 &&
      `Panoda kolonu olmayan aşamada lead var: ${gosterilenOzet.panoDisiAsamalar
        .map((a) => `${STAGE_LABEL[a.stage] ?? a.stage} (${a.adet})`)
        .join(", ")} — kartları yalnızca liste görünümünde görünür.`,
    arama?.kesildi &&
      `Eşleşen ${arama.toplam} lead'in ilk ${arama.satirlar.length} tanesi gösteriliyor — aramayı daraltın.`,
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-4">
      {uyarilar.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 space-y-1">
          {uyarilar.map((u, i) => (
            <p key={i} className="flex items-start gap-2 text-sm text-amber-800">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{u}</span>
            </p>
          ))}
        </div>
      )}

      {/* Summary bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border rounded-lg px-4 py-3">
          <p className="text-xs text-gray-400">{aramaAktif ? "Eşleşen Aktif" : "Aktif Lead"}</p>
          <p className="text-2xl font-bold text-gray-900">{gosterilenOzet.aktifSayi}</p>
        </div>
        <div className="bg-white border rounded-lg px-4 py-3">
          <p className="text-xs text-gray-400">Pipeline Değeri</p>
          <p className="text-xl font-bold text-gray-900">{formatCurrency(gosterilenOzet.pipelineDegeri)}</p>
        </div>
        <div className="bg-white border rounded-lg px-4 py-3">
          <p className="text-xs text-gray-400">Kazanılan</p>
          <p className="text-xl font-bold text-green-600">{formatCurrency(gosterilenOzet.kazanilanDegeri)}</p>
        </div>
        <div className="bg-white border rounded-lg px-4 py-3">
          <p className="text-xs text-gray-400">Geciken Aksiyon</p>
          <p className="text-2xl font-bold text-red-500">{gosterilenOzet.gecikenSayi}</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <Input
            placeholder="Kişi veya kurum ara..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {aramaYukleniyor && (
            <Loader2 className="h-4 w-4 animate-spin text-gray-400 absolute right-3 top-1/2 -translate-y-1/2" />
          )}
        </div>
        {/*
          * Filtre URL'ye yazılıyor: sunucu sayfası yeniden render olup özet
          * kutularını ve kolon sayılarını da aynı filtreyle hesaplasın.
          * Bileşen durumunda tutsaydık sayılar süzülmemiş kalırdı.
          */}
        <div className="flex rounded-md border border-gray-200 overflow-hidden shrink-0">
          {FILTRE_SECENEKLERI.map((s) => {
            const aktif = s.deger === urunFiltresi;
            return (
              <button
                key={s.deger ?? "hepsi"}
                onClick={() => router.push(s.deger ? `/leadler?urun=${s.deger}` : "/leadler")}
                aria-pressed={aktif}
                className={`px-3 py-1.5 text-sm whitespace-nowrap transition-colors ${
                  aktif ? "bg-blue-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"
                }`}
              >
                {s.etiket}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-md border border-gray-200 overflow-hidden">
            <button
              onClick={() => setView("kanban")}
              className={`px-3 py-1.5 text-sm flex items-center gap-1.5 transition-colors ${view === "kanban" ? "bg-blue-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}
            >
              <Columns className="h-4 w-4" /> Kanban
            </button>
            <button
              onClick={() => setView("list")}
              className={`px-3 py-1.5 text-sm flex items-center gap-1.5 transition-colors ${view === "list" ? "bg-blue-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}
            >
              <LayoutList className="h-4 w-4" /> Liste
            </button>
          </div>
          {canWrite && (
            <Button onClick={() => openNewLead()} className="shrink-0">
              <Plus className="h-4 w-4 mr-1.5" />
              Yeni Lead
            </Button>
          )}
        </div>
      </div>

      {search.trim().length > 0 && !aramaAktif && (
        <p className="text-xs text-gray-400">Arama için en az {ARAMA_EN_AZ_KARAKTER} karakter yazın.</p>
      )}

      {/* ── Kanban ── */}
      {view === "kanban" && (
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-3 min-w-max">
            {STAGES.map((stage) => {
              const stageLeads = asamaKartlari(stage.key);
              const stageTotal = asamaToplami(stage.key);
              const stageValue = aramaAktif
                ? stageLeads.reduce((sum, l) => sum + (l.estimated_value ?? 0), 0)
                : (gosterilenOzet.asamaDegerleri[stage.key] ?? 0);
              return (
                <div key={stage.key} className="w-64 shrink-0">
                  <div className={`rounded-t-lg border-t-4 ${stage.color} bg-white border-x border-b border-gray-200 px-3 py-2.5 flex items-center justify-between`}>
                    <div>
                      <span className="text-sm font-medium text-gray-700">{stage.label}</span>
                      {stageValue > 0 && <p className="text-xs text-gray-400">{formatCurrency(stageValue)}</p>}
                    </div>
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${stage.count_color}`}>
                      {stageTotal}
                    </span>
                  </div>
                  <div className={`${stage.bg} border-x border-b border-gray-200 rounded-b-lg min-h-[120px] p-2 space-y-2`}>
                    {stageLeads.map((lead) => (
                      <LeadCard key={lead.id} lead={lead} canWrite={canWrite} stages={ALL_STAGES} />
                    ))}
                    <DahaFazla
                      gosterilen={stageLeads.length}
                      toplam={stageTotal}
                      yukleniyor={!!yukleniyor[stage.key]}
                      gizli={aramaAktif}
                      onClick={() => dahaFazlaAsama(stage.key)}
                    />
                    {canWrite && !aramaAktif && (
                      <button
                        onClick={() => openNewLead(stage.key)}
                        className="w-full text-xs text-gray-400 hover:text-blue-600 py-2 flex items-center justify-center gap-1 border border-dashed border-gray-300 rounded-lg hover:border-blue-400 transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" /> Ekle
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Closed column */}
            <div className="w-64 shrink-0">
              <div className="rounded-t-lg border-t-4 border-t-gray-300 bg-white border-x border-b border-gray-200 px-3 py-2.5">
                <span className="text-sm font-medium text-gray-500">Kapandı</span>
              </div>
              <div className="bg-gray-50 border-x border-b border-gray-200 rounded-b-lg min-h-[120px] p-2 space-y-2">
                {CLOSED_STAGES.map((cs) => {
                  const csLeads = asamaKartlari(cs.key);
                  const csTotal = asamaToplami(cs.key);
                  if (csTotal === 0) return null;
                  return (
                    <div key={cs.key}>
                      <p className={`text-xs font-medium px-2 py-0.5 rounded mb-1.5 w-fit ${cs.color}`}>
                        {cs.label} ({csTotal})
                      </p>
                      <div className="space-y-2">
                        {csLeads.map((lead) => (
                          <LeadCard key={lead.id} lead={lead} canWrite={canWrite} stages={ALL_STAGES} />
                        ))}
                        <DahaFazla
                          gosterilen={csLeads.length}
                          toplam={csTotal}
                          yukleniyor={!!yukleniyor[cs.key]}
                          gizli={aramaAktif}
                          onClick={() => dahaFazlaAsama(cs.key)}
                        />
                      </div>
                    </div>
                  );
                })}
                {CLOSED_STAGES.every((cs) => asamaToplami(cs.key) === 0) && (
                  <p className="text-xs text-gray-400 text-center py-4">Henüz yok</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── List ── */}
      {view === "list" && (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-gray-50">
                <th className="text-left px-4 py-3 font-medium text-gray-600">Kişi</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Aşama</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Kaynak</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Değer</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Aksiyon Tarihi</th>
                <th className="px-4 py-3 w-20" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {listeGosterilen.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">
                  {aramaYukleniyor ? "Aranıyor..." : "Sonuç bulunamadı."}
                </td></tr>
              ) : (
                listeGosterilen.map((lead) => {
                  const isOverdue = lead.next_action_date && new Date(lead.next_action_date) < new Date();
                  const isClosed  = kapandiMi(lead.stage);
                  return (
                    <tr key={lead.id} className={`hover:bg-gray-50 ${isClosed ? "opacity-60" : ""}`}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-900">{lead.contact.full_name}</p>
                        {lead.contact.organization && <p className="text-xs text-gray-400">{lead.contact.organization}</p>}
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          lead.stage === "kapandi_kazanildi"  ? "bg-green-100 text-green-700" :
                          lead.stage === "kapandi_kaybedildi" ? "bg-red-100 text-red-700"    :
                          "bg-blue-100 text-blue-700"
                        }`}>
                          {STAGE_LABEL[lead.stage] ?? lead.stage}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-500 hidden lg:table-cell text-xs">
                        {SOURCE_LABEL[lead.source] ?? lead.source}
                      </td>
                      <td className="px-4 py-3 text-gray-600 hidden lg:table-cell">
                        {lead.estimated_value ? formatCurrency(lead.estimated_value) : "—"}
                      </td>
                      <td className={`px-4 py-3 text-xs hidden md:table-cell ${isOverdue ? "text-red-600 font-medium" : "text-gray-400"}`}>
                        {lead.next_action_date ? formatDate(lead.next_action_date) : "—"}
                        {isOverdue ? " ⚠️" : ""}
                      </td>
                      <td className="px-4 py-3">
                        {canWrite && <ListRowActions lead={lead} />}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <div className="px-4 py-2.5 border-t bg-gray-50 flex items-center justify-between gap-3">
            <span className="text-xs text-gray-500">
              {listeToplam} lead&apos;in {listeGosterilen.length} tanesi gösteriliyor
            </span>
            {!aramaAktif && listeGosterilen.length < listeToplam && (
              <button
                onClick={dahaFazlaListe}
                disabled={listeYukleniyor}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 disabled:text-gray-400 flex items-center gap-1.5"
              >
                {listeYukleniyor && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Daha fazla yükle
              </button>
            )}
          </div>
        </div>
      )}

      {showForm && (
        <LeadForm defaultStage={defaultStage} onClose={() => setShowForm(false)} />
      )}
    </div>
  );
}

function DahaFazla({ gosterilen, toplam, yukleniyor, gizli, onClick }: {
  gosterilen: number;
  toplam: number;
  yukleniyor: boolean;
  gizli: boolean;
  onClick: () => void;
}) {
  if (gizli || gosterilen >= toplam) return null;
  return (
    <button
      onClick={onClick}
      disabled={yukleniyor}
      className="w-full text-xs font-medium text-blue-600 hover:text-blue-700 disabled:text-gray-400 py-2 flex items-center justify-center gap-1.5 bg-white border border-gray-200 rounded-lg hover:border-blue-300 transition-colors"
    >
      {yukleniyor && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      Daha fazla yükle ({toplam - gosterilen})
    </button>
  );
}

function ListRowActions({ lead }: { lead: LeadCardData }) {
  const router = useRouter();
  const [showEdit, setShowEdit] = useState(false);

  async function handleDelete() {
    if (!confirm("Bu lead'i silmek istediğinizden emin misiniz?")) return;
    const supabase = createClient();
    await supabase.from("leads").delete().eq("id", lead.id);
    router.refresh();
  }

  return (
    <>
      <div className="flex items-center gap-1 justify-end">
        <button onClick={() => setShowEdit(true)} className="p-1.5 text-gray-400 hover:text-blue-600 transition-colors" title="Düzenle">
          <Pencil className="h-4 w-4" />
        </button>
        <button onClick={handleDelete} className="p-1.5 text-gray-400 hover:text-red-600 transition-colors" title="Sil">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      {showEdit && <LeadForm lead={lead as any} onClose={() => setShowEdit(false)} />}
    </>
  );
}
