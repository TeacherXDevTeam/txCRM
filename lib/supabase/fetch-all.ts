/*
 * PostgREST tek istekte en fazla 1000 satır döndürür ve bunu HATA OLARAK
 * BİLDİRMEZ — eşiği aşan sorgu sessizce eksik veri döner. Toplam, sayım ve
 * "hepsini göster" mantığı bu yüzden sessizce yanlışa kayar.
 *
 * Bütün satırlara gerçekten ihtiyaç duyan sorgular bu yardımcıdan geçer:
 * sayfa sayfa çeker, eksilen sayfada durur, hatayı yutmaz.
 */

export const POSTGREST_SAYFA_SINIRI = 1000;

/** Kaçak döngüye karşı emniyet: sayfa × sınır kadar satırdan fazlası hata. */
const AZAMI_SAYFA = 50;

type SayfaYaniti<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

export type TumSatirSonucu<T> = {
  rows: T[];
  /** Sorgu hatası ya da emniyet sınırının aşılması. null ise veri tamdır. */
  error: string | null;
};

/**
 * `sayfaGetir(bas, son)` ile verilen sorguyu `.range()` üzerinden sayfalayarak
 * bütün satırları toplar.
 *
 * Çağıran taraf sorguya KARARLI bir sıralama vermek zorundadır (ör.
 * `.order("created_at").order("id")`); sıralama belirsizse sayfalar arasında
 * satır tekrarlanır veya kaybolur.
 */
export async function fetchAllRows<T>(
  sayfaGetir: (bas: number, son: number) => PromiseLike<SayfaYaniti<T>>,
  secenekler: {
    /** Hata sunucu günlüğüne bu etiketle yazılır; hiçbir hata sessiz kalmasın. */
    etiket?: string;
    sayfaBoyu?: number;
  } = {},
): Promise<TumSatirSonucu<T>> {
  const { etiket, sayfaBoyu = POSTGREST_SAYFA_SINIRI } = secenekler;
  const boyut = Math.max(1, Math.min(sayfaBoyu, POSTGREST_SAYFA_SINIRI));
  const rows: T[] = [];

  const bitir = (error: string | null): TumSatirSonucu<T> => {
    if (error && etiket) console.error(`[fetchAllRows:${etiket}] ${error}`);
    return { rows, error };
  };

  for (let sayfa = 0; sayfa < AZAMI_SAYFA; sayfa++) {
    const bas = sayfa * boyut;
    const { data, error } = await sayfaGetir(bas, bas + boyut - 1);

    if (error) return bitir(error.message);
    if (!data) return bitir("Sorgu veri döndürmedi");

    rows.push(...data);

    // Eksik sayfa = son sayfa.
    if (data.length < boyut) return bitir(null);
  }

  return bitir(`Veri ${AZAMI_SAYFA * boyut} satırı aştı; sayfalama sınırına takıldı`);
}
