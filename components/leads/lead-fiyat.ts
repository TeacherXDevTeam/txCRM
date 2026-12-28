/**
 * Lead'e verilebilecek fiyat seçenekleri.
 *
 * Satırlar BİRBİRİNİN ALTERNATİFİDİR, toplanmaz. Teklif PDF'lerindeki tablo da
 * böyle kurulu: "2027-2028 (5 Eğitim) 3.000 TL" ile "(10 Eğitim) 5.000 TL" aynı
 * anda satın alınan iki kalem değil, okulun arasından seçeceği iki paket.
 * Bu yüzden lead'in tahmini değeri satırların toplamı değil, seçili satırdan
 * hesaplanır — toplasaydık pipeline her lead'de olduğundan büyük görünürdü.
 *
 * Birim fiyat KULLANICI BAŞINA'dır (tekliflerdeki "öğretmen başı aylık" satırı
 * bunu doğruluyor: 6 ayda 3.000 TL → ayda 500 TL). Seçeneğin değeri bu yüzden
 * kullanıcı sayısı × birim fiyat.
 */

export interface FiyatSecenegi {
  /** Kayıtlı satırlarda dolu, formda yeni eklenende boş. */
  id?: string;
  name: string;
  user_count: string;
  content_count: number | null;
  list_price: number | null;
  discount_price: number | null;
  is_selected: boolean;
}

/** Veritabanından gelen satırın şekli. */
export interface FiyatSatiri extends FiyatSecenegi {
  id: string;
  lead_id: string;
  sort_order: number;
}

export const FIYAT_ALANLARI = [
  "id", "lead_id", "sort_order", "name", "user_count",
  "content_count", "list_price", "discount_price", "is_selected",
] as const;

export const FIYAT_SELECT = FIYAT_ALANLARI.join(", ");

export function bosSecenek(): FiyatSecenegi {
  return {
    name: "", user_count: "", content_count: null,
    list_price: null, discount_price: null, is_selected: false,
  };
}

/**
 * Kullanıcı sayısı metni sayıya çevrilir.
 *
 * Tekliflerde iki biçim geçiyor: düz sayı ("160") ve toplam ("120 + 25",
 * öğretmen + yönetici). İkincisi toplanır. Bunların dışındaki her şey
 * (ör. "yaklaşık 100", "belirsiz") null döner ve tahmini değer elle girilir.
 */
export function kullaniciSayisi(ham: string | null | undefined): number | null {
  if (typeof ham !== "string") return null;
  const metin = ham.trim();
  if (!/^\d+(\s*\+\s*\d+)*$/.test(metin)) return null;
  const toplam = metin.split("+").reduce((t, p) => t + Number(p.trim()), 0);
  return Number.isFinite(toplam) && toplam > 0 ? toplam : null;
}

/** Geçerli birim fiyat: indirim varsa indirimli, yoksa liste fiyatı. */
export function gecerliBirimFiyat(s: FiyatSecenegi): number | null {
  if (typeof s.discount_price === "number" && s.discount_price > 0) return s.discount_price;
  if (typeof s.list_price === "number" && s.list_price > 0) return s.list_price;
  return null;
}

/** Seçeneğin toplam değeri: kullanıcı sayısı × birim fiyat. Hesaplanamıyorsa null. */
export function secenekDegeri(s: FiyatSecenegi): number | null {
  const adet = kullaniciSayisi(s.user_count);
  const fiyat = gecerliBirimFiyat(s);
  if (adet === null || fiyat === null) return null;
  return adet * fiyat;
}

/** İndirim yüzdesi — yalnızca ikisi de doluysa. */
export function indirimYuzdesi(s: FiyatSecenegi): number | null {
  if (typeof s.list_price !== "number" || s.list_price <= 0) return null;
  if (typeof s.discount_price !== "number" || s.discount_price <= 0) return null;
  if (s.discount_price >= s.list_price) return null;
  return Math.round(((s.list_price - s.discount_price) / s.list_price) * 100);
}

/** Seçili seçenek. Hiçbiri işaretli değilse null. */
export function seciliSecenek(secenekler: FiyatSecenegi[]): FiyatSecenegi | null {
  return secenekler.find((s) => s.is_selected) ?? null;
}

/**
 * Lead'in tahmini değeri: seçili seçeneğin değeri.
 * Seçili yoksa ya da hesaplanamıyorsa null döner; o durumda alan elle doldurulur.
 */
export function tahminiDeger(secenekler: FiyatSecenegi[]): number | null {
  const secili = seciliSecenek(secenekler);
  return secili ? secenekDegeri(secili) : null;
}

/** Formdaki boş satırlar kaydedilmez: adı olmayan seçenek yok sayılır. */
export function doluSecenekler(secenekler: FiyatSecenegi[]): FiyatSecenegi[] {
  return secenekler.filter((s) => s.name.trim() !== "");
}

/**
 * Tek seçim kuralını istemci tarafında da uygula.
 * (Veritabanında kısmi tekil indeks var; burada da uygulamak, kullanıcıya
 * hata yerine beklediği davranışı verir: yeni seçim öncekini düşürür.)
 */
export function secimiAta(secenekler: FiyatSecenegi[], hedef: number): FiyatSecenegi[] {
  return secenekler.map((s, i) => ({ ...s, is_selected: i === hedef }));
}
