/**
 * Türkiye'nin 81 ili (plaka sırasına göre yazıldı, arayüze alfabetik verilir).
 *
 * Kişi kartındaki "İl" alanı serbest metin değil bu listeden seçim: aynı ilin
 * "İstanbul / istanbul / Istanbul" diye üç ayrı değer olarak yazılması, ile göre
 * filtreleme ve raporlamayı sessizce bozuyordu.
 */
export const ILLER = [
  "Adana", "Adıyaman", "Afyonkarahisar", "Ağrı", "Amasya", "Ankara", "Antalya",
  "Artvin", "Aydın", "Balıkesir", "Bilecik", "Bingöl", "Bitlis", "Bolu", "Burdur",
  "Bursa", "Çanakkale", "Çankırı", "Çorum", "Denizli", "Diyarbakır", "Edirne",
  "Elazığ", "Erzincan", "Erzurum", "Eskişehir", "Gaziantep", "Giresun", "Gümüşhane",
  "Hakkâri", "Hatay", "Isparta", "Mersin", "İstanbul", "İzmir", "Kars", "Kastamonu",
  "Kayseri", "Kırklareli", "Kırşehir", "Kocaeli", "Konya", "Kütahya", "Malatya",
  "Manisa", "Kahramanmaraş", "Mardin", "Muğla", "Muş", "Nevşehir", "Niğde", "Ordu",
  "Rize", "Sakarya", "Samsun", "Siirt", "Sinop", "Sivas", "Tekirdağ", "Tokat",
  "Trabzon", "Tunceli", "Şanlıurfa", "Uşak", "Van", "Yozgat", "Zonguldak", "Aksaray",
  "Bayburt", "Karaman", "Kırıkkale", "Batman", "Şırnak", "Bartın", "Ardahan", "Iğdır",
  "Yalova", "Karabük", "Kilis", "Osmaniye", "Düzce",
] as const;

export type Il = (typeof ILLER)[number];

/** Açılır listede gösterilecek sıra. Türkçe harf sırası: Çanakkale < Denizli, İzmir < Kars. */
export const ILLER_ALFABETIK: readonly string[] = [...ILLER].sort((a, b) =>
  a.localeCompare(b, "tr"),
);

export function ilGecerliMi(deger: unknown): deger is Il {
  return typeof deger === "string" && (ILLER as readonly string[]).includes(deger);
}
