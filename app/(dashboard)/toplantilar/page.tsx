import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { MeetingsClient } from "@/components/meetings/meetings-client";

export default async function ToplantilarPage() {
  const supabase = await createClient();
  const userId   = (await supabase.auth.getUser()).data.user?.id ?? "";

  // Limitsiz select 1000 satırda sessizce kesiliyordu; toplantı ve kişi
  // listeleri tam olmak zorunda, sayfalanarak çekilir.
  const [
    rawMeetingsResult,
    contactsSonuc,
    membersSonuc,
    { data: member },
  ] = await Promise.all([
    fetchAllRows((bas, son) =>
      supabase
        .from("meetings")
        .select(`
          *,
          meeting_contacts(contact_id, contact:contacts(id, full_name, organization)),
          todo_items(*, assignee:team_members!todo_items_assigned_to_fkey(full_name))
        `)
        .order("meeting_date", { ascending: false })
        .order("id")
        .range(bas, son),
      { etiket: "toplantilar/meetings" },
    ),
    fetchAllRows((bas, son) =>
      supabase.from("contacts").select("id, full_name, organization")
        .order("full_name").order("id").range(bas, son),
      { etiket: "toplantilar/contacts" },
    ),
    fetchAllRows((bas, son) =>
      supabase.from("team_members").select("id, full_name")
        .order("full_name").order("id").range(bas, son),
      { etiket: "toplantilar/team_members" },
    ),
    supabase.from("team_members").select("role").eq("id", userId).single(),
  ]);
  const contacts = contactsSonuc.rows;
  const members  = membersSonuc.rows;

  const canWrite = (member as any)?.role !== "viewer";

  // Shape raw meetings into typed structure
  const meetings = (rawMeetingsResult.rows as any[]).map((m) => ({
    ...m,
    attendees:    (m.meeting_contacts ?? []).map((mc: any) => mc.contact).filter(Boolean),
    attendee_ids: (m.meeting_contacts ?? []).map((mc: any) => mc.contact_id),
    todos:        (m.todo_items ?? []),
  }));

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Toplantılar</h1>
        <p className="text-sm text-gray-500 mt-0.5">Toplantı notları, todo&apos;lar ve etiketler</p>
      </div>
      <MeetingsClient
        meetings={meetings as any}
        contacts={contacts as { id: string; full_name: string; organization: string | null }[]}
        members={(members ?? []) as { id: string; full_name: string }[]}
        currentUserId={userId}
        canWrite={canWrite}
      />
    </div>
  );
}
