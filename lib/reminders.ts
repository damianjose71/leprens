import { supabaseAdmin } from "@/lib/supabase-admin";
import { buildMaintenanceICS, ReminderType } from "@/lib/calendar-ics";
import { buildGoogleMapsUrl, buildManualWhatsAppUrl } from "@/lib/maps";

export interface ServiceWithClient {
  id: string;
  service_date: string;
  next_preventive_due: string | null;
  status: "scheduled" | "rescheduled" | "completed" | "cancelled";
  location_snapshot: string;
  reschedule_count: number;
  equipment_notes: string | null;
  clients: {
    id: string;
    full_name: string;
    phone: string | null;
    location: string;
  } | null;
}

export function getTodayColombiaISO(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addDaysISO(baseDateISO: string, days: number): string {
  const [y, m, d] = baseDateISO.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

async function sendResendEmail(params: {
  service: ServiceWithClient;
  reminderType: ReminderType;
  targetDate: string;
}) {
  const to = process.env.BUSINESS_ALERT_EMAIL || "Leprens13@gmail.com";
  const clientName = params.service.clients?.full_name || "Cliente";
  const clientPhone = params.service.clients?.phone || null;
  const location =
    params.service.location_snapshot ||
    params.service.clients?.location ||
    "Sin ubicación";

  const mapsUrl = buildGoogleMapsUrl(location);
  const waUrl = buildManualWhatsAppUrl({
    phone: clientPhone,
    clientName,
    dateISO: params.targetDate,
    isQuarterly: params.reminderType === "quarterly_preventive",
  });

  if (!process.env.RESEND_API_KEY) {
    console.log("[DRY-RUN CORREO]", { to, clientName, location, mapsUrl });
    return;
  }

  const ics = buildMaintenanceICS({
    serviceId: params.service.id,
    clientName,
    clientPhone,
    location,
    targetDate: params.targetDate,
    sequence: params.service.reschedule_count,
    reminderType: params.reminderType,
  });

  const titles: Record<ReminderType, string> = {
    two_days_before: `En 2 días: Mantenimiento A/A - ${clientName} (${params.targetDate})`,
    same_day: `HOY: Mantenimiento A/A - ${clientName} (${params.targetDate})`,
    quarterly_preventive: `Preventivo 3 meses: Contactar a ${clientName} (${params.targetDate})`,
  };

  const headings: Record<ReminderType, string> = {
    two_days_before: "Recordatorio: Servicio en 2 días",
    same_day: "Recordatorio: Servicio programado para HOY",
    quarterly_preventive: "Mantenimiento preventivo trimestral (3 meses)",
  };

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 560px;">
      <h2 style="margin: 0 0 12px 0; color: #0369a1;">${headings[params.reminderType]}</h2>
      <p style="margin: 4px 0;"><strong>Cliente:</strong> ${clientName}</p>
      <p style="margin: 4px 0;"><strong>Fecha:</strong> ${params.targetDate}</p>
      <p style="margin: 4px 0;"><strong>Ubicación:</strong> ${location}</p>
      ${clientPhone ? `<p style="margin: 4px 0;"><strong>Teléfono:</strong> ${clientPhone}</p>` : ""}
      ${
        params.service.equipment_notes
          ? `<p style="margin: 4px 0;"><strong>Equipo / Notas:</strong> ${params.service.equipment_notes}</p>`
          : ""
      }

      <div style="margin-top: 18px;">
        <a href="${mapsUrl}" style="background:#2563eb;color:#fff;padding:10px 14px;border-radius:6px;text-decoration:none;display:inline-block;margin-right:8px;margin-bottom:8px;">
          Abrir en Google Maps
        </a>
        ${
          waUrl
            ? `<a href="${waUrl}" style="background:#16a34a;color:#fff;padding:10px 14px;border-radius:6px;text-decoration:none;display:inline-block;margin-bottom:8px;">
                Escribir por WhatsApp
              </a>`
            : ""
        }
      </div>

      <p style="color:#64748b;font-size:12px;margin-top:16px;">
        Se adjunta el archivo <strong>${ics.filename}</strong> para guardar o actualizar el evento en tu Google Calendar.
      </p>
    </div>
  `;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.REMINDER_FROM_EMAIL || "onboarding@resend.dev",
      to: [to],
      subject: titles[params.reminderType],
      html,
      attachments: [
        {
          filename: ics.filename,
          content: ics.contentBase64,
          content_type: "text/calendar; charset=utf-8; method=REQUEST",
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Error Resend (${res.status}): ${await res.text()}`);
  }
}

export async function dispatchReminderOnce(params: {
  service: ServiceWithClient;
  reminderType: ReminderType;
  targetDate: string;
}): Promise<"sent" | "duplicate"> {
  const { data: inserted, error } = await supabaseAdmin
    .from("reminder_dispatches")
    .upsert(
      {
        service_id: params.service.id,
        reminder_type: params.reminderType,
        target_date: params.targetDate,
      },
      {
        onConflict: "service_id,reminder_type,target_date",
        ignoreDuplicates: true,
      }
    )
    .select("id");

  if (error) {
    throw new Error(`Error DB reminder_dispatches: ${error.message}`);
  }

  if (!inserted || inserted.length === 0) {
    return "duplicate";
  }

  try {
    await sendResendEmail(params);
    return "sent";
  } catch (err) {
    await supabaseAdmin
      .from("reminder_dispatches")
      .delete()
      .eq("service_id", params.service.id)
      .eq("reminder_type", params.reminderType)
      .eq("target_date", params.targetDate);
    throw err;
  }
}
