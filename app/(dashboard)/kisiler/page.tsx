import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { ContactsClient } from "@/components/contacts/contacts-client";

export const metadata = { title: "Kişiler — TeacherX CRM" };

export default async function KisilerPage() {
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();

  // Limitsiz select PostgREST'in 1000 satır sınırında sessizce kesilir;
  // kişi listesi tam olmak zorunda, bu yüzden sayfalanarak çekilir.
  const [contactsSonuc, { data: member }] = await Promise.all([
    fetchAllRows((bas, son) =>
      supabase.from("contacts").select("*")
        .order("full_name", { ascending: true })
        .order("id")
        .range(bas, son),
      { etiket: "kisiler/contacts" },
    ),
    supabase.from("team_members").select("role").eq("id", user?.id ?? "").single(),
  ]);

  const canWrite = (member as any)?.role !== "viewer";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Kişiler</h1>
        <p className="text-sm text-gray-500 mt-1">
          Tüm okul koordinatörleri, eğitmenler ve partnerler
        </p>
      </div>
      <ContactsClient contacts={contactsSonuc.rows} canWrite={canWrite} />
    </div>
  );
}
