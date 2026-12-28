"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { URUNLER, URUN_ETIKET, urunleriCoz, type Urun } from "@/components/leads/lead-urun";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { formatCurrency } from "@/lib/utils";
import { ILLER_ALFABETIK } from "@/lib/iller";
import {
  FIYAT_SELECT, bosSecenek, doluSecenekler, secimiAta, secenekDegeri,
  indirimYuzdesi, tahminiDeger, type FiyatSecenegi,
} from "@/components/leads/lead-fiyat";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ALL_STAGES, SOURCE_LABEL } from "@/components/leads/lead-stage-config";
import type { Database } from "@/types/database";

type Lead = Database["public"]["Tables"]["leads"]["Row"];

interface ContactOption { id: string; full_name: string; organization: string | null }
interface MemberOption  { id: string; full_name: string }

/**
 * Formun DÜZENLEME için lead'den okuduğu alanlar.
 *
 * Eskiden burada veritabanı satırı (`Lead`) isteniyordu, ama çağıran yerler
 * karttan gelen `LeadCardData`'yı `as any` ile geçiyordu. O cast iki alanın
 * eksikliğini gizliyordu: `contact_id` gelmediği için form kişiyi boş gösterip
 * her düzenlemede yeniden seçmeye zorluyor, `assigned_to` gelmediği için de
 * kaydedince atama sessizce null oluyordu.
 *
 * Tip artık gerçekten geçilen şekli anlatıyor; iki çağrı yerinde de cast yok,
 * yani alan eksilirse type-check yakalar.
 */
export interface LeadFormVerisi {
  id: string;
  contact_id: string;
  stage: string;
  assigned_to: string | null;
  source: string;
  estimated_value: number | null;
  next_action_date: string | null;
  notes: string | null;
  urunler: Urun[] | null;
}

/**
 * Fiyat seçeneklerini yazar. Hata varsa mesajı, yoksa null döner.
 *
 * Sıra önemli:
 *  1) Önce tüm seçimler düşürülür. lead_price_options'ta "bir lead'de en fazla
 *     bir seçili satır" kısmi tekil indeksi var; satırlar tek tek yazılırken
 *     geçici olarak iki seçili satır oluşup kısıt hatası verebiliyordu.
 *  2) Formdan çıkarılan satırlar silinir.
 *  3) Kalanlar upsert edilir. Sil-sonra-ekle yerine upsert, araya bir hata
 *     girerse kayıtlı satırları silmiş olmamak için.
 *
 * Yeni satırlara id istemcide verilir: PostgREST toplu eklemede bütün
 * nesnelerin aynı anahtarlara sahip olmasını şart koşuyor, id'li ve id'siz
 * satırlar karışınca istek tümden reddediliyor.
 */
async function fiyatlariKaydet(
  supabase: ReturnType<typeof createClient>,
  leadId: string,
  secenekler: FiyatSecenegi[],
  mevcutLead: boolean,
): Promise<string | null> {
  const dolu = doluSecenekler(secenekler);

  if (mevcutLead) {
    const { error: temizleme } = await supabase
      .from("lead_price_options").update({ is_selected: false }).eq("lead_id", leadId);
    if (temizleme) return temizleme.message;

    const kalanIdler = dolu.map((s) => s.id).filter((x): x is string => Boolean(x));
    let silme = supabase.from("lead_price_options").delete().eq("lead_id", leadId);
    if (kalanIdler.length) silme = silme.not("id", "in", `(${kalanIdler.join(",")})`);
    const { error: silmeHatasi } = await silme;
    if (silmeHatasi) return silmeHatasi.message;
  }

  if (dolu.length === 0) return null;

  const satirlar = dolu.map((s, i) => ({
    id:             s.id ?? crypto.randomUUID(),
    lead_id:        leadId,
    sort_order:     i,
    name:           s.name.trim(),
    user_count:     s.user_count.trim() || null,
    content_count:  s.content_count,
    list_price:     s.list_price,
    discount_price: s.discount_price,
    is_selected:    s.is_selected,
  }));

  const { error } = await supabase.from("lead_price_options").upsert(satirlar as never);
  return error ? error.message : null;
}

interface LeadFormProps {
  lead?: LeadFormVerisi;
  defaultStage?: string;
  onClose: () => void;
}

export function LeadForm({ lead, defaultStage = "yeni_baglanti", onClose }: LeadFormProps) {
  const router = useRouter();
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [members, setMembers]   = useState<MemberOption[]>([]);

  // Kişi: mevcut listeden seç ("select") veya hızlı yeni kişi ekle ("new")
  const [contactMode, setContactMode] = useState<"select" | "new">("select");
  const [newContact, setNewContact] = useState({
    full_name: "", organization: "", phone: "", email: "", city: "",
    contact_type: "potansiyel",
  });
  function setNew(field: string, value: string) {
    setNewContact((prev) => ({ ...prev, [field]: value }));
  }

  /*
   * Fiyat seçenekleri de diziye yazılıyor, çünkü leads tablosunda değil
   * lead_price_options tablosunda duruyorlar. Düzenlemede ayrıca çekilir.
   */
  const [fiyatlar, setFiyatlar] = useState<FiyatSecenegi[]>([]);

  // urunler dizi olduğu için düz `form` kaydının dışında tutuluyor.
  const [urunler, setUrunler] = useState<Urun[]>(() => urunleriCoz(lead?.urunler));
  function urunDegistir(u: Urun) {
    setUrunler((o) => (o.includes(u) ? o.filter((x) => x !== u) : [...o, u]));
  }

  const [form, setForm] = useState({
    contact_id:      lead?.contact_id      ?? "",
    stage:           lead?.stage           ?? defaultStage,
    assigned_to:     lead?.assigned_to     ?? "",
    source:          lead?.source          ?? "diger",
    estimated_value: lead?.estimated_value?.toString() ?? "",
    next_action_date: lead?.next_action_date ?? "",
    notes:           lead?.notes           ?? "",
  });

  useEffect(() => {
    const supabase = createClient();
    /*
     * Kişi listesi tam olmak zorunda: PostgREST 1000 satırda sessizce kesince
     * listede olmayan kişiye lead açılamaz hale geliyordu. Sayfalanarak çekilir.
     * (Kişi sayısı büyüdüğünde doğru çözüm aranabilir seçim alanı.)
     */
    fetchAllRows((bas, son) =>
      supabase.from("contacts").select("id, full_name, organization")
        .order("full_name").order("id").range(bas, son),
      { etiket: "lead-form/contacts" },
    ).then(({ rows }) => {
      setContacts(rows as unknown as ContactOption[]);
    });
    supabase.from("team_members").select("id, full_name").eq("is_active", true).order("full_name").then(({ data }) => {
      setMembers((data as unknown as MemberOption[]) ?? []);
    });

    // Düzenlemede lead'in kayıtlı fiyat seçenekleri yüklenir.
    if (lead) {
      supabase
        .from("lead_price_options")
        .select(FIYAT_SELECT)
        .eq("lead_id", lead.id)
        .order("sort_order")
        .then(({ data }) => {
          setFiyatlar((data as unknown as FiyatSecenegi[]) ?? []);
        });
    }
  }, [lead]);

  function set(field: string, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  // --- Fiyat seçenekleri ---
  function fiyatEkle() {
    // İlk eklenen seçenek kendiliğinden seçili olur; tek seçenekte kullanıcıyı
    // ayrıca işaretlemeye zorlamanın anlamı yok.
    setFiyatlar((o) => [...o, { ...bosSecenek(), is_selected: o.length === 0 }]);
  }
  function fiyatSil(i: number) {
    setFiyatlar((o) => {
      const kalan = o.filter((_, j) => j !== i);
      // Seçili satır silindiyse seçim ilk satıra geçer, yoksa lead değersiz kalır.
      return kalan.length && !kalan.some((f) => f.is_selected) ? secimiAta(kalan, 0) : kalan;
    });
  }
  function fiyatSec(i: number) {
    setFiyatlar((o) => secimiAta(o, i));
  }
  function fiyatMetin(i: number, alan: "name" | "user_count", deger: string) {
    setFiyatlar((o) => o.map((f, j) => (j === i ? { ...f, [alan]: deger } : f)));
  }
  function fiyatSayi(
    i: number,
    alan: "content_count" | "list_price" | "discount_price",
    deger: string,
  ) {
    const sayi = deger.trim() === "" ? null : Number(deger);
    setFiyatlar((o) =>
      o.map((f, j) => (j === i ? { ...f, [alan]: Number.isFinite(sayi) ? sayi : null } : f)),
    );
  }

  // Seçili seçenekten hesaplanan değer; null ise alan elle doldurulur.
  const hesaplananDeger = tahminiDeger(fiyatlar);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (contactMode === "new") {
      if (!newContact.full_name.trim()) { setError("Kişi adı zorunludur."); return; }
    } else if (!form.contact_id) {
      setError("Kişi seçimi zorunludur."); return;
    }

    setLoading(true);
    const supabase = createClient();

    // Hızlı yeni kişi: önce contacts'a ekle, sonra o id ile lead oluştur
    let contactId = form.contact_id;
    if (contactMode === "new") {
      const { data: c, error: cErr } = await supabase
        .from("contacts")
        .insert({
          full_name:    newContact.full_name.trim(),
          organization: newContact.organization.trim() || null,
          phone:        newContact.phone.trim() || null,
          email:        newContact.email.trim() || null,
          city:         newContact.city || null,
          contact_type: newContact.contact_type as never,
        })
        .select("id")
        .single();
      if (cErr || !c) { setError(cErr?.message ?? "Kişi oluşturulamadı."); setLoading(false); return; }
      contactId = (c as { id: string }).id;
    }

    /*
     * Tahmini değer, seçili fiyat seçeneğinden hesaplanır (kullanıcı sayısı ×
     * birim fiyat). Seçenek yoksa ya da kullanıcı sayısı sayıya çevrilemiyorsa
     * ("yaklaşık 100" gibi) elle girilen değere düşülür — alan o durumda
     * düzenlenebilir kalıyor.
     */
    const hesaplanan = tahminiDeger(fiyatlar);
    const payload = {
      contact_id:       contactId,
      stage:            form.stage as Lead["stage"],
      assigned_to:      form.assigned_to || null,
      source:           form.source as Lead["source"],
      estimated_value:  hesaplanan ?? (form.estimated_value ? parseFloat(form.estimated_value) : null),
      next_action_date: form.next_action_date || null,
      notes:            form.notes.trim() || null,
      urunler,
    };

    let leadId = lead?.id ?? "";
    if (lead) {
      const { error } = await supabase.from("leads").update(payload).eq("id", lead.id);
      if (error) { setError(error.message); setLoading(false); return; }
    } else {
      const { data: yeni, error } = await supabase.from("leads").insert(payload).select("id").single();
      if (error || !yeni) { setError(error?.message ?? "Lead oluşturulamadı."); setLoading(false); return; }
      leadId = (yeni as { id: string }).id;
    }

    const fiyatHatasi = await fiyatlariKaydet(supabase, leadId, fiyatlar, Boolean(lead));
    if (fiyatHatasi) { setError(fiyatHatasi); setLoading(false); return; }

    router.refresh();
    onClose();
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b sticky top-0 bg-white">
          <h2 className="text-lg font-semibold">{lead ? "Lead Düzenle" : "Yeni Lead"}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-gray-700">
                Kişi <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => { setContactMode((m) => (m === "select" ? "new" : "select")); setError(null); }}
                className="text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                {contactMode === "select" ? "+ Yeni kişi ekle" : "← Listeden seç"}
              </button>
            </div>

            {contactMode === "select" ? (
              <Select value={form.contact_id} onChange={(e) => set("contact_id", e.target.value)}>
                <option value="">Kişi seçin...</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}{c.organization ? ` — ${c.organization}` : ""}
                  </option>
                ))}
              </Select>
            ) : (
              <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
                <Input
                  autoFocus
                  value={newContact.full_name}
                  onChange={(e) => setNew("full_name", e.target.value)}
                  placeholder="Ad Soyad *"
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={newContact.organization}
                    onChange={(e) => setNew("organization", e.target.value)}
                    placeholder="Kurum"
                  />
                  <Input
                    value={newContact.phone}
                    onChange={(e) => setNew("phone", e.target.value)}
                    placeholder="Telefon"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    type="email"
                    value={newContact.email}
                    onChange={(e) => setNew("email", e.target.value)}
                    placeholder="E-posta"
                  />
                  <Select value={newContact.city} onChange={(e) => setNew("city", e.target.value)}>
                    <option value="">İl seçin...</option>
                    {ILLER_ALFABETIK.map((il) => (
                      <option key={il} value={il}>{il}</option>
                    ))}
                  </Select>
                </div>
                <Select value={newContact.contact_type} onChange={(e) => setNew("contact_type", e.target.value)}>
                  <option value="potansiyel">Potansiyel</option>
                  <option value="okul_koordinatoru">Okul Koordinatörü</option>
                  <option value="partner">Partner</option>
                  <option value="egitmen">Eğitmen</option>
                  <option value="diger">Diğer</option>
                </Select>
                <p className="text-[11px] text-gray-500">
                  Bu kişi Kişiler listesine de eklenecek.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Aşama</label>
              <Select value={form.stage} onChange={(e) => set("stage", e.target.value)}>
                {ALL_STAGES.map((s) => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Kaynak</label>
              <Select value={form.source} onChange={(e) => set("source", e.target.value)}>
                {Object.entries(SOURCE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-gray-700">Fiyat Seçenekleri</label>
              <button
                type="button"
                onClick={fiyatEkle}
                className="text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                + Seçenek ekle
              </button>
            </div>

            {fiyatlar.length === 0 ? (
              <p className="text-xs text-gray-400">
                Henüz seçenek yok. Tahmini değer aşağıdan elle girilebilir.
              </p>
            ) : (
              <>
                <p className="text-xs text-gray-500 mb-2">
                  Satırlar birbirinin alternatifidir, toplanmaz. Okulun yöneldiği seçeneği
                  işaretleyin — tahmini değer ondan hesaplanır.
                </p>
                <div className="space-y-2">
                  {fiyatlar.map((f, i) => {
                    const deger = secenekDegeri(f);
                    const indirim = indirimYuzdesi(f);
                    return (
                      <div
                        key={f.id ?? i}
                        className={`rounded-lg border p-3 space-y-2 ${
                          f.is_selected ? "border-blue-400 bg-blue-50/40" : "border-gray-200"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="secili-fiyat"
                            checked={f.is_selected}
                            onChange={() => fiyatSec(i)}
                            aria-label={`${f.name || `Seçenek ${i + 1}`} seçeneğini seç`}
                            className="h-4 w-4 shrink-0 accent-blue-600"
                          />
                          <Input
                            value={f.name}
                            onChange={(e) => fiyatMetin(i, "name", e.target.value)}
                            placeholder="Paket adı *"
                          />
                          <button
                            type="button"
                            onClick={() => fiyatSil(i)}
                            aria-label="Seçeneği kaldır"
                            className="text-gray-400 hover:text-red-600 shrink-0"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-4 gap-2">
                          <Input
                            value={f.user_count}
                            onChange={(e) => fiyatMetin(i, "user_count", e.target.value)}
                            placeholder="Kullanıcı"
                          />
                          <Input
                            type="number"
                            value={f.content_count ?? ""}
                            onChange={(e) => fiyatSayi(i, "content_count", e.target.value)}
                            placeholder="İçerik"
                          />
                          <Input
                            type="number"
                            value={f.list_price ?? ""}
                            onChange={(e) => fiyatSayi(i, "list_price", e.target.value)}
                            placeholder="Liste ₺"
                          />
                          <Input
                            type="number"
                            value={f.discount_price ?? ""}
                            onChange={(e) => fiyatSayi(i, "discount_price", e.target.value)}
                            placeholder="İndirimli ₺"
                          />
                        </div>

                        <p className="text-[11px] text-gray-500">
                          {deger !== null
                            ? `Değer: ${formatCurrency(deger)}`
                            : "Değer hesaplanamıyor — kullanıcı sayısı ve fiyat gerekli."}
                          {indirim !== null ? ` · indirim %${indirim}` : ""}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Tahmini Değer (₺)</label>
              {hesaplananDeger !== null ? (
                <>
                  <div className="flex h-10 w-full items-center rounded-md border border-gray-200 bg-gray-50 px-3 text-sm text-gray-700">
                    {formatCurrency(hesaplananDeger)}
                  </div>
                  <p className="text-[11px] text-gray-400 mt-1">Seçili seçenekten hesaplandı.</p>
                </>
              ) : (
                <>
                  <Input
                    type="number"
                    value={form.estimated_value}
                    onChange={(e) => set("estimated_value", e.target.value)}
                    placeholder="45000"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">
                    {fiyatlar.length === 0
                      ? "Seçenek eklenirse otomatik hesaplanır."
                      : "Seçili seçenekten hesaplanamadı, elle girin."}
                  </p>
                </>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Sonraki Aksiyon</label>
              <Input
                type="date"
                value={form.next_action_date}
                onChange={(e) => set("next_action_date", e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Atanan Kişi</label>
            <Select value={form.assigned_to} onChange={(e) => set("assigned_to", e.target.value)}>
              <option value="">Atanmadı</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.full_name}</option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Ürün</label>
            <div className="flex flex-wrap gap-2">
              {URUNLER.map((u) => {
                const secili = urunler.includes(u);
                return (
                  <button
                    key={u}
                    type="button"
                    onClick={() => urunDegistir(u)}
                    aria-pressed={secili}
                    className={`px-3 py-1.5 rounded-md border text-sm font-medium transition-colors ${
                      secili
                        ? "bg-blue-50 border-blue-400 text-blue-700"
                        : "bg-white border-gray-300 text-gray-600 hover:border-gray-400"
                    }`}
                  >
                    {URUN_ETIKET[u]}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-gray-400 mt-1">
              {urunler.length === 0
                ? "Seçilmedi — ikisi birden de seçilebilir."
                : "Tekrar tıklayarak kaldırabilirsiniz."}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notlar</label>
            <textarea
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
              rows={3}
              className="flex w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
              placeholder="Görüşme notları..."
            />
          </div>

          {error && <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-md">{error}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>İptal</Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Kaydediliyor..." : lead ? "Güncelle" : "Kaydet"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
