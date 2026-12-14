import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  addDaysISO,
  dispatchReminderOnce,
  getTodayColombiaISO,
  ServiceWithClient,
} from "@/lib/reminders";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (
    process.env.CRON_SECRET &&
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const today = getTodayColombiaISO();
  const inTwoDays = addDaysISO(today, 2);

  const summary = {
    today,
    inTwoDays,
    sameDaySent: 0,
    twoDaysSent: 0,
    quarterlySent: 0,
    duplicatesSkipped: 0,
    errors: [] as string[],
  };

  const { data: todayRows, error: todayErr } = await supabaseAdmin
    .from("maintenance_services")
    .select(
      "id, service_date, next_preventive_due, status, location_snapshot, reschedule_count, equipment_notes, clients(id, full_name, phone, location)"
    )
    .in("status", ["scheduled", "rescheduled"])
    .eq("service_date", today);

  if (todayErr) {
    return NextResponse.json({ error: todayErr.message }, { status: 500 });
  }

  for (const row of (todayRows ?? []) as unknown as ServiceWithClient[]) {
    try {
      const res = await dispatchReminderOnce({
        service: row,
        reminderType: "same_day",
        targetDate: row.service_date,
      });
      if (res === "sent") summary.sameDaySent++;
      else summary.duplicatesSkipped++;
    } catch (e) {
      summary.errors.push(`[today:${row.id}] ${(e as Error).message}`);
    }
  }

  const { data: twoDaysRows, error: twoDaysErr } = await supabaseAdmin
    .from("maintenance_services")
    .select(
      "id, service_date, next_preventive_due, status, location_snapshot, reschedule_count, equipment_notes, clients(id, full_name, phone, location)"
    )
    .in("status", ["scheduled", "rescheduled"])
    .eq("service_date", inTwoDays);

  if (twoDaysErr) {
    return NextResponse.json({ error: twoDaysErr.message }, { status: 500 });
  }

  for (const row of (twoDaysRows ?? []) as unknown as ServiceWithClient[]) {
    try {
      const res = await dispatchReminderOnce({
        service: row,
        reminderType: "two_days_before",
        targetDate: row.service_date,
      });
      if (res === "sent") summary.twoDaysSent++;
      else summary.duplicatesSkipped++;
    } catch (e) {
      summary.errors.push(`[2d:${row.id}] ${(e as Error).message}`);
    }
  }

  const { data: quarterlyRows, error: quarterlyErr } = await supabaseAdmin
    .from("maintenance_services")
    .select(
      "id, service_date, next_preventive_due, status, location_snapshot, reschedule_count, equipment_notes, clients(id, full_name, phone, location)"
    )
    .neq("status", "cancelled")
    .not("next_preventive_due", "is", null)
    .lte("next_preventive_due", today);

  if (quarterlyErr) {
    return NextResponse.json({ error: quarterlyErr.message }, { status: 500 });
  }

  for (const row of (quarterlyRows ?? []) as unknown as ServiceWithClient[]) {
    if (!row.next_preventive_due) continue;
    try {
      const res = await dispatchReminderOnce({
        service: row,
        reminderType: "quarterly_preventive",
        targetDate: row.next_preventive_due,
      });
      if (res === "sent") summary.quarterlySent++;
      else summary.duplicatesSkipped++;
    } catch (e) {
      summary.errors.push(`[3m:${row.id}] ${(e as Error).message}`);
    }
  }

  return NextResponse.json({ ok: true, ...summary });
}
