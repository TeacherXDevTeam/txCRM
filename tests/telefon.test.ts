import { describe, it, expect } from "vitest";
import { formatPhone, telHref } from "@/lib/utils";

describe("formatPhone", () => {
  it("CRM'in sakladığı 10 haneli biçimi okunur yapar", () => {
    expect(formatPhone("5321234567")).toBe("0532 123 45 67");
  });

  it("başında 0 olanı da aynı sonuca getirir", () => {
    expect(formatPhone("05321234567")).toBe("0532 123 45 67");
  });

  it("ülke kodlu biçimleri kabul eder", () => {
    expect(formatPhone("905321234567")).toBe("0532 123 45 67");
    expect(formatPhone("0905321234567")).toBe("0532 123 45 67");
    expect(formatPhone("+90 532 123 45 67")).toBe("0532 123 45 67");
  });

  it("ayraçlı girişleri temizler", () => {
    expect(formatPhone("0532-123-45-67")).toBe("0532 123 45 67");
    expect(formatPhone("(0532) 123 45 67")).toBe("0532 123 45 67");
  });

  it("sabit hat da 10 hane: aynı kural", () => {
    expect(formatPhone("2123334455")).toBe("0212 333 44 55");
  });

  // Veri uydurmaktansa ham hali göstermek: yanlış numara çevrilmesin.
  it("tanımadığı biçimi DEĞİŞTİRMEDEN döndürür", () => {
    expect(formatPhone("123")).toBe("123");
    expect(formatPhone("GENEL MERKEZ")).toBe("GENEL MERKEZ");
    expect(formatPhone("")).toBe("");
    expect(formatPhone("5321234567890123")).toBe("5321234567890123");
  });

  it("10 hane ama 90 ile başlayan numarayı kırpmaz", () => {
    // 9012345678 geçerli 10 hanedir; 'başında 90 var' diye kesilmemeli
    expect(formatPhone("9012345678")).toBe("0901 234 56 78");
  });
});

describe("telHref", () => {
  it("tanıdığı numarayı E.164 yapar", () => {
    expect(telHref("5321234567")).toBe("tel:+905321234567");
    expect(telHref("0532 123 45 67")).toBe("tel:+905321234567");
  });

  it("tanımadığı değeri boşluksuz ham haliyle verir", () => {
    expect(telHref("123")).toBe("tel:123");
    expect(telHref("dahili 4500")).toBe("tel:dahili4500");
  });
});
