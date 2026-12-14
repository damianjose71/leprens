import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME } from "@/lib/auth";
import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { buildGoogleMapsUrl, buildManualWhatsAppUrl } from "@/lib/maps";
import {
  addDaysISO,
  dispatchReminderOnce,
  getTodayColombiaISO,
  ServiceWithClient,
} from "@/lib/reminders";
import { ExistingClientOption, ServiceForm } from "@/app/components/ServiceForm";

export const dynamic = "force-dynamic";

async function createServiceAction(formData: FormData) {
  "use server";

  const fullName = String(formData.get("full_name") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const location = String(formData.get("location") || "").trim();
  const serviceDate = String(formData.get("service_date") || "").trim();
  const equipmentNotes = String(formData.get("equipment_notes") || "").trim();

  if (!fullName || !location || !serviceDate) return;

  const { data: existingClients } = await supabaseAdmin
    .from("clients")
    .select("id")
    .ilike("full_name", fullName)
    .limit(1);

  let clientId = existingClients?.[0]?.id;

  if (!clientId) {
    const { data: newClient, error: clientErr } = await supabaseAdmin
      .from("clients")
      .insert({
        full_name: fullName,
        phone: phone || null,
        location,
      })
      .select("id")
      .single();

    if (clientErr || !newClient) {
      throw new Error(clientErr?.message || "No se pudo crear el cliente");
    }
    clientId = newClient.id;
  } else {
    await supabaseAdmin
      .from("clients")
      .update({
        phone: phone || null,
        location,
      })
      .eq("id", clientId);
  }

  const { data: createdService, error: srvErr } = await supabaseAdmin
    .from("maintenance_services")
    .insert({
      client_id: clientId,
      service_date: serviceDate,
      location_snapshot: location,
      equipment_notes: equipmentNotes || null,
      status: "scheduled",
    })
    .select(
      "id, service_date, next_preventive_due, status, location_snapshot, reschedule_count, equipment_notes, clients(id, full_name, phone, location)"
    )
    .single();

  if (srvErr || !createdService) {
    throw new Error(srvErr?.message || "No se pudo registrar el servicio");
  }

  const today = getTodayColombiaISO();
  if (serviceDate === today) {
    await dispatchReminderOnce({
      service: createdService as unknown as ServiceWithClient,
      reminderType: "same_day",
      targetDate: serviceDate,
    });
  }

  revalidatePath("/");
  redirect("/?msg=created");
}

async function rescheduleServiceAction(formData: FormData) {
  "use server";

  const serviceId = String(formData.get("service_id") || "");
  const newDate = String(formData.get("new_date") || "");

  if (!serviceId || !newDate) return;

  const { data: updated, error } = await supabaseAdmin
    .from("maintenance_services")
    .update({
      service_date: newDate,
      status: "rescheduled",
    })
    .eq("id", serviceId)
    .select(
      "id, service_date, next_preventive_due, status, location_snapshot, reschedule_count, equipment_notes, clients(id, full_name, phone, location)"
    )
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Error al reprogramar");
  }

  const today = getTodayColombiaISO();
  if (newDate === today) {
    await dispatchReminderOnce({
      service: updated as unknown as ServiceWithClient,
      reminderType: "same_day",
      targetDate: newDate,
    });
  }

  revalidatePath("/");
  redirect("/?msg=rescheduled");
}

async function completeServiceAction(formData: FormData) {
  "use server";

  const serviceId = String(formData.get("service_id") || "");
  if (!serviceId) return;

  await supabaseAdmin
    .from("maintenance_services")
    .update({ status: "completed" })
    .eq("id", serviceId);

  revalidatePath("/");
  redirect("/?msg=completed");
}

async function logoutAction() {
  "use server";
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_COOKIE_NAME);
  redirect("/login");
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; msg?: string }>;
}) {
  const params = await searchParams;
  const searchQuery = (params.q || "").trim();
  const activeFilter = params.filter || "upcoming";
  const bannerMsg = params.msg || "";

  const today = getTodayColombiaISO();
  const inTwoDays = addDaysISO(today, 2);
  const inSevenDays = addDaysISO(today, 7);

  const [
    { count: todayCount },
    { count: twoDaysCount },
    { count: quarterlyCount },
    { count: totalActiveCount },
    { data: clientsList },
  ] = await Promise.all([
    supabaseAdmin
      .from("maintenance_services")
      .select("id", { count: "exact", head: true })
      .in("status", ["scheduled", "rescheduled"])
      .eq("service_date", today),
    supabaseAdmin
      .from("maintenance_services")
      .select("id", { count: "exact", head: true })
      .in("status", ["scheduled", "rescheduled"])
      .gte("service_date", today)
      .lte("service_date", inTwoDays),
    supabaseAdmin
      .from("maintenance_services")
      .select("id", { count: "exact", head: true })
      .neq("status", "cancelled")
      .lte("next_preventive_due", today),
    supabaseAdmin
      .from("maintenance_services")
      .select("id", { count: "exact", head: true })
      .in("status", ["scheduled", "rescheduled"]),
    supabaseAdmin
      .from("clients")
      .select("id, full_name, phone, location")
      .order("full_name", { ascending: true })
      .limit(200),
  ]);

  let query = supabaseAdmin
    .from("maintenance_services")
    .select(
      "id, service_date, next_preventive_due, status, location_snapshot, reschedule_count, equipment_notes, clients!inner(id, full_name, phone, location)"
    )
    .neq("status", "cancelled")
    .order("service_date", { ascending: true });

  if (searchQuery) {
    query = query.ilike("clients.full_name", `%${searchQuery}%`);
  }

  if (activeFilter === "today") {
    query = query
      .in("status", ["scheduled", "rescheduled"])
      .eq("service_date", today);
  } else if (activeFilter === "2days") {
    query = query
      .in("status", ["scheduled", "rescheduled"])
      .gte("service_date", today)
      .lte("service_date", inTwoDays);
  } else if (activeFilter === "7days") {
    query = query
      .in("status", ["scheduled", "rescheduled"])
      .gte("service_date", today)
      .lte("service_date", inSevenDays);
  } else if (activeFilter === "quarterly") {
    query = query.lte("next_preventive_due", today);
  } else if (activeFilter === "completed") {
    query = query.eq("status", "completed");
  } else {
    query = query.in("status", ["scheduled", "rescheduled"]);
  }

  const { data: rows, error } = await query;
  const services = (rows ?? []) as unknown as ServiceWithClient[];
  const existingClients = (clientsList ?? []) as ExistingClientOption[];

  const kpiCards = [
    {
      key: "today",
      label: "Servicios Hoy",
      value: todayCount ?? 0,
      dotClass: "bg-sky-500",
    },
    {
      key: "2days",
      label: "Próximos 2 días",
      value: twoDaysCount ?? 0,
      dotClass: "bg-indigo-500",
    },
    {
      key: "quarterly",
      label: "Preventivos (3 meses)",
      value: quarterlyCount ?? 0,
      dotClass: "bg-amber-500",
    },
    {
      key: "upcoming",
      label: "Total pendientes",
      value: totalActiveCount ?? 0,
      dotClass: "bg-slate-700",
    },
  ];

  const filterLinks = [
    { key: "upcoming", label: "Todos pendientes" },
    { key: "today", label: "Hoy" },
    { key: "2days", label: "Próximos 2 días" },
    { key: "7days", label: "Próximos 7 días" },
    { key: "quarterly", label: "Preventivo 3 meses" },
    { key: "completed", label: "Completados" },
  ];

  const toastLabels: Record<string, string> = {
    created: "Mantenimiento registrado correctamente.",
    rescheduled:
      "Fecha reprogramada. Se enviará recordatorio para la nueva fecha.",
    completed: "Servicio marcado como completado.",
  };

  return (
    <div className="min-h-screen bg-slate-100/75 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3.5">
            <img
              src="/leprens.png"
              alt="Logo Leprens"
              className="h-11 w-auto max-w-[132px] rounded-xl border border-slate-200 bg-white px-2 py-1 object-contain shadow-2xs"
            />
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                Leprens Climatización
              </h1>
              <p className="text-xs text-slate-500">
                Agenda técnica, rutas en Google Maps y preventivos trimestrales
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-2 rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-medium text-slate-600 sm:inline-flex">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>{today}</span>
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {bannerMsg && toastLabels[bannerMsg] && (
          <div className="mb-6 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            <span>{toastLabels[bannerMsg]}</span>
            <a
              href={`/?filter=${activeFilter}`}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              Cerrar
            </a>
          </div>
        )}

        {/* TARJETAS KPI SIN BOTÓN REDUNDANTE */}
        <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpiCards.map((card) => {
            const isActive = activeFilter === card.key;
            return (
              <a
                key={card.key}
                href={`/?filter=${card.key}${
                  searchQuery ? `&q=${encodeURIComponent(searchQuery)}` : ""
                }`}
                className={`group rounded-2xl border p-4 transition hover:shadow-sm ${
                  isActive
                    ? "border-sky-600 bg-white ring-2 ring-sky-600/15"
                    : "border-slate-200/80 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-slate-500 group-hover:text-slate-700">
                    {card.label}
                  </p>
                  <span className={`h-2 w-2 rounded-full ${card.dotClass}`} />
                </div>
                <p className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900">
                  {card.value}
                </p>
              </a>
            );
          })}
        </section>

        {/* FORMULARIO COLAPSABLE CON GPS Y AUTOCOMPLETADO */}
        <ServiceForm
          todayISO={today}
          defaultOpen={false}
          existingClients={existingClients}
          createAction={createServiceAction}
        />

        {/* BUSCADOR Y FILTROS */}
        <section className="mb-5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <form method="GET" className="flex flex-1 gap-2">
              <input type="hidden" name="filter" value={activeFilter} />
              <input
                type="text"
                name="q"
                defaultValue={searchQuery}
                placeholder="Buscar cliente por nombre..."
                className="w-full max-w-md rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Buscar
              </button>
              {searchQuery && (
                <a
                  href={`/?filter=${activeFilter}`}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
                >
                  Limpiar
                </a>
              )}
            </form>

            <div className="flex flex-wrap gap-1.5">
              {filterLinks.map((f) => {
                const isSelected = activeFilter === f.key;
                const href = `/?filter=${f.key}${
                  searchQuery ? `&q=${encodeURIComponent(searchQuery)}` : ""
                }`;
                return (
                  <a
                    key={f.key}
                    href={href}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      isSelected
                        ? "bg-sky-600 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    {f.label}
                  </a>
                );
              })}
            </div>
          </div>
        </section>

        {/* LISTADO DE SERVICIOS */}
        {error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
            Error cargando servicios: {error.message}
          </div>
        ) : services.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No hay mantenimientos para mostrar con este filtro
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Abre <strong>+ Agendar servicio</strong> arriba para registrar uno o cambia el filtro.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {services.map((srv) => {
              const clientName = srv.clients?.full_name || "Cliente";
              const clientPhone = srv.clients?.phone || null;
              const mapsUrl = buildGoogleMapsUrl(srv.location_snapshot);
              const waUrl = buildManualWhatsAppUrl({
                phone: clientPhone,
                clientName,
                dateISO: srv.service_date,
                isQuarterly: activeFilter === "quarterly",
              });

              const isToday = srv.service_date === today;
              const isOverdue =
                srv.service_date < today && srv.status !== "completed";

              return (
                <article
                  key={srv.id}
                  className={`rounded-2xl border bg-white p-5 shadow-2xs transition hover:border-slate-300 ${
                    isToday
                      ? "border-sky-300 ring-1 ring-sky-500/20"
                      : "border-slate-200/80"
                  }`}
                >
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {clientName}
                        </h3>

                        {srv.status === "completed" && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                            Completado
                          </span>
                        )}

                        {isToday && srv.status !== "completed" && (
                          <span className="rounded-full bg-sky-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                            HOY
                          </span>
                        )}

                        {isOverdue && (
                          <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                            Fecha pasada
                          </span>
                        )}

                        <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          Cita: {srv.service_date}
                        </span>

                        {srv.next_preventive_due && (
                          <span className="rounded-lg border border-amber-200/60 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                            Preventivo 3m: {srv.next_preventive_due}
                          </span>
                        )}

                        {srv.status === "rescheduled" && (
                          <span className="rounded-lg bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                            Reprogramado ({srv.reschedule_count})
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-medium text-sky-700 hover:text-sky-800 hover:underline"
                        >
                          <span>{srv.location_snapshot}</span>
                          <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700">
                            Abrir Maps ↗
                          </span>
                        </a>

                        {clientPhone && (
                          <span className="text-xs text-slate-500">
                            Tel: {clientPhone}
                          </span>
                        )}
                      </div>

                      {srv.equipment_notes && (
                        <p className="inline-block rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                          {srv.equipment_notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 lg:border-t-0 lg:pt-0">
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700"
                        >
                          WhatsApp
                        </a>
                      )}

                      {srv.status !== "completed" && (
                        <>
                          <form
                            action={rescheduleServiceAction}
                            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1"
                          >
                            <input
                              type="hidden"
                              name="service_id"
                              value={srv.id}
                            />
                            <input
                              type="date"
                              name="new_date"
                              defaultValue={srv.service_date}
                              required
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
                            />
                            <button
                              type="submit"
                              className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-100"
                            >
                              Reprogramar
                            </button>
                          </form>

                          <form action={completeServiceAction}>
                            <input
                              type="hidden"
                              name="service_id"
                              value={srv.id}
                            />
                            <button
                              type="submit"
                              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                            >
                              Completar
                            </button>
                          </form>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
