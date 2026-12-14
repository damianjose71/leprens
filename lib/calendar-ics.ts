export type ReminderType =
  | "two_days_before"
  | "same_day"
  | "quarterly_preventive";

export interface CalendarEventParams {
  serviceId: string;
  clientName: string;
  clientPhone?: string | null;
  location: string;
  targetDate: string;
  sequence?: number;
  reminderType: ReminderType;
}

function escapeICS(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

export function buildMaintenanceICS(params: CalendarEventParams): {
  filename: string;
  contentBase64: string;
} {
  const cleanDate = params.targetDate.replace(/-/g, "");
  const dtstamp =
    new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const uid = `service-${params.serviceId}@leprens-aires.app`;

  const dtStart = `${cleanDate}T090000`;
  const dtEnd = `${cleanDate}T100000`;

  const summary =
    params.reminderType === "quarterly_preventive"
      ? `Preventivo A/A (3 meses): ${params.clientName}`
      : `Mantenimiento A/A: ${params.clientName}`;

  const rawDescription = [
    `Cliente: ${params.clientName}`,
    params.clientPhone ? `Teléfono/WhatsApp: ${params.clientPhone}` : null,
    `Ubicación: ${params.location}`,
  ]
    .filter(Boolean)
    .join("\n");

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Leprens Mantenimiento AA//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${dtstamp}`,
    `SEQUENCE:${params.sequence ?? 0}`,
    `DTSTART;TZID=America/Bogota:${dtStart}`,
    `DTEND;TZID=America/Bogota:${dtEnd}`,
    `SUMMARY:${escapeICS(summary)}`,
    `LOCATION:${escapeICS(params.location)}`,
    `DESCRIPTION:${escapeICS(rawDescription)}`,
    "STATUS:CONFIRMED",
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    "DESCRIPTION:Recordatorio de mantenimiento mañana",
    "END:VALARM",
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    "DESCRIPTION:Mantenimiento en 1 hora",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return {
    filename: `mantenimiento-${cleanDate}.ics`,
    contentBase64: Buffer.from(lines.join("\r\n"), "utf-8").toString("base64"),
  };
}
