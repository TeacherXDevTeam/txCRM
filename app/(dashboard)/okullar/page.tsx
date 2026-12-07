import Link from "next/link";
import { Handshake } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { SchoolsClient } from "@/components/schools/schools-client";
import { SchoolCompleteness } from "@/components/schools/school-completeness";
import { profilEksikleri } from "@/components/schools/profil-eksikleri";

export const metadata = { title: "Okullar — TeacherX CRM" };

export default async function OkullarPage() {
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  /*
   * Üç liste de tam olmak zorunda: eksik koordinatör/sözleşme satırı "profil
   * eksik" demek, eksik okul satırı okulun hiç yok sayılması. PostgREST 1000
   * satırda sessizce kesiyor, bu yüzden hepsi sayfalanarak çekilir.
   */
  const [schoolsRes, { data: member }, coordRes, contractRes] = await Promise.all([
    fetchAllRows((bas, son) =>
      supabase.from("schools").select("*")
        .order("name", { ascending: true }).order("id").range(bas, son),
      { etiket: "okullar/schools" },
    ),
    supabase.from("team_members").select("role").eq("id", user?.id ?? "").single(),
    fetchAllRows((bas, son) =>
      supabase.from("coordinators").select("school_id").order("id").range(bas, son),
      { etiket: "okullar/coordinators" },
    ),
    fetchAllRows((bas, son) =>
      supabase.from("contracts").select("school_id").order("id").range(bas, son),
      { etiket: "okullar/contracts" },
    ),
  ]);

  const schools = schoolsRes.rows;
  const canWrite = member?.role !== "viewer";

  /*
   * Sorgu hatasını YUTMA. Koordinatör ya da sözleşme sorgusu hata verirse
   * (RLS, şema değişikliği) boş dizi dönüyordu ve ekran "hepsinde eksik"
   * diyordu — veri yokmuş gibi. Sessiz yanlış yerine görünür uyarı.
   */
  const sorguHatasi = [
    schoolsRes.error && `okullar: ${schoolsRes.error}`,
    coordRes.error && `koordinatörler: ${coordRes.error}`,
    contractRes.error && `sözleşmeler: ${contractRes.error}`,
  ].filter(Boolean).join(" · ") || null;

  const ozet = profilEksikleri(
    schools,
    new Set(coordRes.rows.map((c: { school_id: string }) => c.school_id)),
    new Set(contractRes.rows.map((c: { school_id: string }) => c.school_id)),
  );

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Okullar</h1>
          <p className="text-sm text-gray-500 mt-1">Tüm okul ortaklıkları ve ilişkiler</p>
        </div>
        <Link
          href="/okullar/calistigimiz"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <Handshake className="h-4 w-4" /> Çalıştığımız Okullar
        </Link>
      </div>
      <SchoolCompleteness total={ozet.toplam} incomplete={ozet.eksikler} missingCounts={ozet.sayilar}
          kapsamDisi={ozet.kapsamDisi} hata={sorguHatasi} />

      <SchoolsClient schools={schools} canWrite={canWrite} />
    </div>
  );
}
