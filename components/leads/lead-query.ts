import type { Database } from "@/types/database";

/** leads.stage enum'u — sorgu filtrelerinde string yerine bu kullanılır. */
export type LeadStage = Database["public"]["Tables"]["leads"]["Row"]["stage"];

/*
 * Lead sorgusunun tek tanımı. Sunucu ilk sayfaları, tarayıcı "daha fazla
 * yükle" ve aramayı aynı select ve aynı sıralama ile çeker; ikisi ayrışırsa
 * sayfalar arasında satır kaybolur.
 */

/** Kanban'da bir aşama kolonunda ilk açılışta ve her "daha fazla"da kaç kart. */
export const KANBAN_SAYFA = 25;

/** Liste görünümünde bir sayfada kaç satır. */
export const LISTE_SAYFA = 50;

/** Arama tek istekte en çok kaç eşleşme getirir (fazlası kullanıcıya bildirilir). */
export const ARAMA_SINIRI = 200;

/** Aramanın tetiklenmesi için gereken en az karakter. */
export const ARAMA_EN_AZ_KARAKTER = 2;

/**
 * Kartın kişiden gösterdiği alanlar. İki select de BU listeden kuruluyor:
 * kart yeni bir alan basmaya başladığında select'i ayrıca güncellemek
 * gerekmesin. Gerekirse sessiz geriler — sorgu alanı getirmez, `undefined`
 * olur, `{alan && ...}` koşulu bloğu hiç basmaz ve type-check de yakalamaz,
 * çünkü sonuç `as unknown as LeadCardData[]` ile cast ediliyor.
 */
export const LEAD_KISI_ALANLARI = [
  "id",
  "full_name",
  "organization",
  "phone",
  "email",
  "title",
] as const;

/** Kartın lead'in kendisinden gösterdiği alanlar (kişi alanları ayrı). */
export const LEAD_ALANLARI = [
  "id", "stage", "source", "estimated_value",
  "next_action_date", "notes", "urunler",
  // Düzenleme formu bu ikisini okuyor. Gelmezlerse form kişiyi boş
  // gösterip yeniden seçmeye zorlar, atamayı da sessizce null yazar.
  "contact_id", "assigned_to",
] as const;

const LEAD_KOLONLARI = LEAD_ALANLARI.join(", ");
const KISI_KOLONLARI = LEAD_KISI_ALANLARI.join(", ");
const ATAYAN = "assignee:team_members!leads_assigned_to_fkey(full_name)";

export const LEAD_SELECT =
  `${LEAD_KOLONLARI}, contact:contacts(${KISI_KOLONLARI}), ${ATAYAN}`;

/** Arama kişi alanlarında filtrelediği için ilişki iç birleşim olmak zorunda. */
export const LEAD_SELECT_ARAMA =
  `${LEAD_KOLONLARI}, contact:contacts!inner(${KISI_KOLONLARI}), ${ATAYAN}`;

/** Özet kutuları ve kolon sayıları için gereken en küçük satır. */
export const LEAD_OZET_SELECT = "stage, estimated_value, next_action_date";

/**
 * Sayfalamanın kararlı olması için sıralama tek bir satıra kadar belirli
 * olmalı. `created_at` tek başına yetmez: toplu aktarımda (ör. 160 katılımcı)
 * yüzlerce lead aynı damgayı taşıyabiliyor, o zaman sayfa sınırındaki satırlar
 * ya iki kez gelir ya hiç gelmez. `id` kırıcı olarak eklenir.
 */
export function leadSiralama<T extends {
  order: (kolon: string, secenek: { ascending: boolean }) => T;
}>(sorgu: T): T {
  return sorgu
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
}

/**
 * PostgREST `or()` filtresi virgül ve parantezle ayrıştırılır; kullanıcının
 * yazdığı metin doğrudan gömülürse filtre bozulur. Değeri çift tırnak içine
 * alıp tırnak/ters bölü karakterlerini atıyoruz.
 */
export function aramaFiltresi(terim: string): string {
  const temiz = terim.trim().replace(/["\\]/g, "");
  return `full_name.ilike."%${temiz}%",organization.ilike."%${temiz}%"`;
}
