/*
 * Lead'in ürün boyutu: TeacherX / StudentX.
 *
 * SAF MODÜL — buraya "use client" EKLEMEYİN. Sunucu bileşeni
 * (app/(dashboard)/leadler/page.tsx) de, tarayıcı tarafı da buradan okuyor;
 * istemci modülü olursa sunucu tarafta çağrı anında patlar ve ne type-check
 * ne build bunu yakalar.
 */

export const URUNLER = ["teacherx", "studentx"] as const;
export type Urun = (typeof URUNLER)[number];

export const URUN_ETIKET: Record<Urun, string> = {
  teacherx: "TeacherX",
  studentx: "StudentX",
};

/** Filtrede "henüz ürün seçilmemiş" lead'leri gösteren değer. */
export const SECILMEMIS = "secilmemis";

/** URL'deki `urun` parametresinin anlamı. null = süzme yok, hepsi. */
export type UrunFiltresi = Urun | typeof SECILMEMIS | null;

export function urunMu(deger: unknown): deger is Urun {
  return typeof deger === "string" && (URUNLER as readonly string[]).includes(deger);
}

/**
 * Veritabanından gelen `urunler` değerini güvenli listeye çevirir.
 * Dizi değilse (ör. sorgudan düştüyse `undefined`) ya da tanınmayan değer
 * taşıyorsa sessizce atar — kart hiçbir koşulda patlamamalı.
 */
export function urunleriCoz(ham: unknown): Urun[] {
  if (!Array.isArray(ham)) return [];
  return ham.filter(urunMu);
}

/** URL parametresini filtreye çevirir; tanımadığı değeri "hepsi" sayar. */
export function filtreyiCoz(ham: string | string[] | undefined): UrunFiltresi {
  const deger = Array.isArray(ham) ? ham[0] : ham;
  if (urunMu(deger)) return deger;
  if (deger === SECILMEMIS) return SECILMEMIS;
  return null;
}

export const FILTRE_SECENEKLERI: ReadonlyArray<{ deger: UrunFiltresi; etiket: string }> = [
  { deger: null, etiket: "Tüm ürünler" },
  ...URUNLER.map((u) => ({ deger: u as UrunFiltresi, etiket: URUN_ETIKET[u] })),
  { deger: SECILMEMIS, etiket: "Ürün seçilmemiş" },
];

/** Filtrenin URL'de görüneceği hali. null ise parametre hiç yazılmaz. */
export function filtreParametresi(filtre: UrunFiltresi): string | null {
  return filtre;
}

/*
 * "Seçilmemiş" filtresi boş diziyi `eq` ile aramıyor: PostgREST'te boş dizi
 * değişmezinin (`urunler=eq.{}`) davranışını canlıda ölçeyemedim (elimdeki
 * anahtar RLS'i aşamıyor). Bunun yerine POZİTİF durumla AYNI operatörü
 * kullanıyoruz — "hiçbir ürünle kesişmiyor" = boş. Liste URUNLER'den
 * türediği için üçüncü ürün eklenince kendiliğinden güncellenir.
 */
export const TUM_URUNLER_LITERALI = `{${URUNLER.join(",")}}`;

/**
 * Ürün filtresini bir Supabase sorgusuna uygular. Sorgu kurucusunun tipine
 * bağlanmamak için yapısal tip: sunucu ve tarayıcı aynı yardımcıyı kullansın.
 */
export function urunFiltresiUygula<T extends {
  overlaps: (kolon: string, deger: readonly string[]) => T;
  not: (kolon: string, operator: string, deger: string) => T;
}>(sorgu: T, filtre: UrunFiltresi): T {
  if (filtre === null) return sorgu;
  if (filtre === SECILMEMIS) return sorgu.not("urunler", "ov", TUM_URUNLER_LITERALI);
  return sorgu.overlaps("urunler", [filtre]);
}
