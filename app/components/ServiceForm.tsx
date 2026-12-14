"use client";

import { useState } from "react";

export interface ExistingClientOption {
  id: string;
  full_name: string;
  phone: string | null;
  location: string;
}

interface ServiceFormProps {
  todayISO: string;
  defaultOpen?: boolean;
  existingClients?: ExistingClientOption[];
  createAction: (formData: FormData) => Promise<void>;
}

export function ServiceForm({
  todayISO,
  defaultOpen = false,
  existingClients = [],
  createAction,
}: ServiceFormProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [locationValue, setLocationValue] = useState("");
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSelectExistingClient = (clientId: string) => {
    if (!clientId) return;
    const found = existingClients.find((c) => c.id === clientId);
    if (!found) return;
    setFullName(found.full_name);
    setPhone(found.phone || "");
    setLocationValue(found.location || "");
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      alert("Tu navegador no soporta geolocalización.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`;
        setLocationValue(coords);
        setLocating(false);
      },
      () => {
        alert("No se pudo obtener la ubicación. Verifica los permisos GPS.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <section
      id="nuevo-servicio"
      className="mb-6 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Agendar mantenimiento
          </h2>
          <p className="text-xs text-slate-500">
            Calcula automáticamente el próximo preventivo a 3 meses y programa alertas.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
            isOpen
              ? "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              : "bg-sky-600 text-white shadow-sm hover:bg-sky-700"
          }`}
        >
          {isOpen ? "Cerrar formulario" : "+ Agendar servicio"}
        </button>
      </div>

      {isOpen && (
        <form
          action={async (fd) => {
            setSubmitting(true);
            try {
              await createAction(fd);
              setFullName("");
              setPhone("");
              setLocationValue("");
              setIsOpen(false);
            } finally {
              setSubmitting(false);
            }
          }}
          className="grid grid-cols-1 gap-4 border-t border-slate-100 p-5 sm:grid-cols-2 lg:grid-cols-12"
        >
          {existingClients.length > 0 && (
            <div className="sm:col-span-2 lg:col-span-12">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Rellenar desde cliente registrado (opcional)
              </label>
              <select
                defaultValue=""
                onChange={(e) => handleSelectExistingClient(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-800 transition focus:border-sky-600 focus:bg-white focus:outline-none"
              >
                <option value="">— Seleccionar cliente anterior —</option>
                {existingClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} {c.phone ? `(${c.phone})` : ""} — {c.location}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="lg:col-span-4">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Cliente *
            </label>
            <input
              type="text"
              name="full_name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nombre completo o empresa"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/15"
            />
          </div>

          <div className="lg:col-span-4">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Teléfono / WhatsApp
            </label>
            <input
              type="tel"
              name="phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ej. 573001234567"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/15"
            />
          </div>

          <div className="lg:col-span-4">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Fecha del servicio *
            </label>
            <input
              type="date"
              name="service_date"
              required
              defaultValue={todayISO}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/15"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-7">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Ubicación (dirección, barrio/ciudad o link Google Maps) *
              </label>
              <button
                type="button"
                onClick={handleCaptureGps}
                disabled={locating}
                className="text-xs font-semibold text-sky-700 hover:text-sky-800 disabled:opacity-50"
              >
                {locating ? "Obteniendo GPS..." : "Usar ubicación GPS actual"}
              </button>
            </div>
            <input
              type="text"
              name="location"
              required
              value={locationValue}
              onChange={(e) => setLocationValue(e.target.value)}
              placeholder="Ej. Edificio Reserva del Mar, Rodadero Sur, Santa Marta"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/15"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-5">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Equipo / Observaciones
            </label>
            <input
              type="text"
              name="equipment_notes"
              placeholder="Ej. 2 Split 12.000 BTU, mantenimiento general"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/15"
            />
          </div>

          <div className="flex items-center justify-end pt-1 sm:col-span-2 lg:col-span-12">
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-sky-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60 sm:w-auto"
            >
              {submitting ? "Guardando..." : "Guardar mantenimiento"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
