import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Tarihler HER ZAMAN Europe/Istanbul'da biçimlenir.
 *
 * Sebep: bu bileşenler hem sunucuda (SSR) hem tarayıcıda render ediliyor.
 * Vercel sunucuları UTC'de çalışır, kullanıcının tarayıcısı UTC+3'te —
 * timeZone verilmezse iki taraf farklı metin üretir ve React hydration
 * hatasıyla çöker ("Application error: a client-side exception has occurred").
 * Ayrıca CRM Türkiye operasyonu için; saatler zaten TR saatiyle okunmalı.
 */
export const TR_TZ = "Europe/Istanbul";

export function formatDate(date: string | Date): string {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: TR_TZ,
  }).format(new Date(date));
}

/** Gün + saat — "08.09.2026 14:32" */
export function formatDateTime(date: string | Date): string {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TR_TZ,
  }).format(new Date(date));
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    minimumFractionDigits: 0,
  }).format(amount);
}

/**
 * Telefonu 10 haneli yerel numaraya indirger (5321234567); tanıyamazsa null.
 * formatPhone ve telHref'in ORTAK kaynağı — ikisi aynı şeyi "tanımalı".
 */
function yerelNumara(phone: string): string | null {
  const b = phone.replace(/\D/g, "");
  if (b.length === 10) return b;
  if (b.length === 11 && b.startsWith("0")) return b.slice(1);
  if (b.length === 12 && b.startsWith("90")) return b.slice(2);
  if (b.length === 13 && b.startsWith("090")) return b.slice(3);
  return null;
}

/**
 * Türkiye numarasını okunur hale getirir: 5321234567 → "0532 123 45 67".
 * Tanımadığı bir biçim gelirse DEĞİŞTİRMEDEN döndürür — veri uydurmaktansa
 * ham hali görünsün, kullanıcı yanlış numara çevirmesin.
 */
export function formatPhone(phone: string): string {
  const on = yerelNumara(phone);
  if (!on) return phone;
  return `0${on.slice(0, 3)} ${on.slice(3, 6)} ${on.slice(6, 8)} ${on.slice(8)}`;
}

/**
 * `tel:` bağlantısı için E.164 (+90...). Tanıyamazsa boşlukları atıp ham hali
 * döndürür; çevrilebilir bir şey kalsın.
 */
export function telHref(phone: string): string {
  const on = yerelNumara(phone);
  return on ? `tel:+90${on}` : `tel:${phone.replace(/\s/g, "")}`;
}
