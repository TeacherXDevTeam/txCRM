import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { ContractsClient } from "@/components/contracts/contracts-client";

export default async function SozlesmelerPage() {
  const supabase = await createClient();
  const userId   = (await supabase.auth.getUser()).data.user?.id ?? "";

  // Limitsiz select PostgREST'in 1000 satır sınırında sessizce kesiliyordu;
  // listeler tam olmak zorunda, sayfalanarak çekilir.
  const [
    rawContractsResult,
    schoolsSonuc,
    packagesSonuc,
    trainingsSonuc,
    { data: member },
  ] = await Promise.all([
    fetchAllRows((bas, son) =>
      supabase
        .from("contracts")
        .select(`
          *,
          school:schools(id, name),
          package:packages(id, name),
          orders(*, training:trainings(title))
        `)
        .order("created_at", { ascending: false })
        .order("id")
        .range(bas, son),
      { etiket: "sozlesmeler/contracts" },
    ),
    fetchAllRows((bas, son) =>
      supabase.from("schools").select("id, name").order("name").order("id").range(bas, son),
      { etiket: "sozlesmeler/schools" },
    ),
    fetchAllRows((bas, son) =>
      supabase.from("packages").select("id, name").eq("status", "aktif")
        .order("name").order("id").range(bas, son),
      { etiket: "sozlesmeler/packages" },
    ),
    fetchAllRows((bas, son) =>
      supabase.from("trainings").select("id, title").eq("status", "aktif")
        .order("title").order("id").range(bas, son),
      { etiket: "sozlesmeler/trainings" },
    ),
    supabase.from("team_members").select("role").eq("id", userId).single(),
  ]);
  const schools   = schoolsSonuc.rows;
  const packages  = packagesSonuc.rows;
  const trainings = trainingsSonuc.rows;

  const role     = (member as any)?.role;
  const canWrite = role === "admin" || role === "operasyon";

  const contracts = rawContractsResult.rows as unknown as Parameters<typeof ContractsClient>[0]["contracts"];

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Sözleşmeler</h1>
        <p className="text-sm text-gray-500 mt-0.5">Okul sözleşmeleri, sipariş kalemleri ve ödeme durumları</p>
      </div>
      <ContractsClient
        contracts={contracts}
        schools={schools as { id: string; name: string }[]}
        packages={packages as { id: string; name: string }[]}
        trainings={trainings as { id: string; title: string }[]}
        currentUserId={userId}
        canWrite={canWrite}
      />
    </div>
  );
}
