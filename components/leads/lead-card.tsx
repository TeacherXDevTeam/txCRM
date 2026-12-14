"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, Calendar, TrendingUp, User, Phone, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { LeadForm } from "@/components/leads/lead-form";
import { SOURCE_LABEL } from "@/components/leads/lead-stage-config";
import { formatCurrency, formatDate, formatPhone, telHref } from "@/lib/utils";
import { URUN_ETIKET, urunleriCoz, type Urun } from "@/components/leads/lead-urun";

export interface LeadCardData {
  id: string;
  /** Düzenleme formu doldurmak için ham id'leri okuyor — ilişki değil. */
  contact_id: string;
  assigned_to: string | null;
  stage: string;
  source: string;
  estimated_value: number | null;
  next_action_date: string | null;
  notes: string | null;
  contact: {
    id: string;
    full_name: string;
    organization: string | null;
    phone: string | null;
    email: string | null;
    title: string | null;
  };
  /** Boş dizi = ürün seçilmemiş. Sorgudan düşerse urunleriCoz boş liste verir. */
  urunler: Urun[] | null;
  assignee: { full_name: string } | null;
}

/**
 * TeacherX kırmızısı marka rehberinden (#E70917 ailesi). StudentX için
 * onaylı bir marka rengi elimde yok; indigo GEÇİCİ, ayırt etsin diye.
 */
const URUN_ROZET: Record<Urun, string> = {
  teacherx: "bg-red-50 text-red-700 border-red-200",
  studentx: "bg-indigo-50 text-indigo-700 border-indigo-200",
};

interface LeadCardProps {
  lead: LeadCardData;
  canWrite: boolean;
  stages: Array<{ key: string; label: string }>;
}

export function LeadCard({ lead, canWrite, stages }: LeadCardProps) {
  const router = useRouter();
  const [showEdit, setShowEdit] = useState(false);
  const [moving, setMoving]     = useState(false);

  const isOverdue = lead.next_action_date && new Date(lead.next_action_date) < new Date();

  async function handleDelete() {
    if (!confirm("Bu lead'i silmek istediğinizden emin misiniz?")) return;
    const supabase = createClient();
    await supabase.from("leads").delete().eq("id", lead.id);
    router.refresh();
  }

  async function handleStageChange(newStage: string) {
    if (newStage === lead.stage) return;
    setMoving(true);
    const supabase = createClient();
    await supabase.from("leads").update({ stage: newStage as any }).eq("id", lead.id);
    router.refresh();
    setMoving(false);
  }

  return (
    <>
      <div className={`bg-white rounded-lg border border-gray-200 p-3 shadow-sm space-y-2 ${moving ? "opacity-50" : ""}`}>
        {/* Contact */}
        <div>
          <p className="font-medium text-sm text-gray-900 leading-tight">{lead.contact.full_name}</p>
          {lead.contact.title && (
            <p className="text-xs text-gray-500 truncate">{lead.contact.title}</p>
          )}
          {lead.contact.organization && (
            <p className="text-xs text-gray-400 truncate">{lead.contact.organization}</p>
          )}
        </div>

        {/* İletişim — aramak/yazmak için tek tık */}
        {(lead.contact.phone || lead.contact.email) && (
          <div className="flex flex-col gap-1 border-t border-gray-100 pt-2">
            {lead.contact.phone && (
              <a
                href={telHref(lead.contact.phone)}
                className="flex items-center gap-1.5 text-xs text-gray-600 hover:text-blue-600 transition-colors"
                title="Ara"
              >
                <Phone className="h-3 w-3 shrink-0" />
                <span className="tabular-nums">{formatPhone(lead.contact.phone)}</span>
              </a>
            )}
            {lead.contact.email && (
              <a
                href={`mailto:${lead.contact.email}`}
                className="flex items-center gap-1.5 text-xs text-gray-600 hover:text-blue-600 transition-colors truncate"
                title="E-posta gönder"
              >
                <Mail className="h-3 w-3 shrink-0" />
                <span className="truncate">{lead.contact.email}</span>
              </a>
            )}
          </div>
        )}

        {/* Meta */}
        <div className="space-y-1">
          {lead.estimated_value && (
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <TrendingUp className="h-3 w-3 text-green-500" />
              {formatCurrency(lead.estimated_value)}
            </div>
          )}
          {lead.next_action_date && (
            <div className={`flex items-center gap-1.5 text-xs ${isOverdue ? "text-red-600 font-medium" : "text-gray-500"}`}>
              <Calendar className="h-3 w-3" />
              {formatDate(lead.next_action_date)}
              {isOverdue && " ⚠️"}
            </div>
          )}
          {lead.assignee && (
            <div className="flex items-center gap-1.5 text-xs text-gray-400">
              <User className="h-3 w-3" />
              {lead.assignee.full_name}
            </div>
          )}
        </div>

        {/* Source + ürün */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            <span className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
              {SOURCE_LABEL[lead.source] ?? lead.source}
            </span>
            {urunleriCoz(lead.urunler).map((u) => (
              <span
                key={u}
                className={`text-xs px-1.5 py-0.5 rounded border font-medium ${URUN_ROZET[u]}`}
              >
                {URUN_ETIKET[u]}
              </span>
            ))}
          </div>
          {canWrite && (
            <div className="flex items-center gap-1">
              <button onClick={() => setShowEdit(true)} className="p-1 text-gray-400 hover:text-blue-600 transition-colors" title="Düzenle">
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button onClick={handleDelete} className="p-1 text-gray-400 hover:text-red-600 transition-colors" title="Sil">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Stage mover */}
        {canWrite && (
          <select
            value={lead.stage}
            onChange={(e) => handleStageChange(e.target.value)}
            className="w-full text-xs border border-gray-200 rounded px-2 py-1 text-gray-500 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-blue-400"
          >
            {stages.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
        )}
      </div>

      {showEdit && (
        <LeadForm lead={lead} onClose={() => setShowEdit(false)} />
      )}
    </>
  );
}
