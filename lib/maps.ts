export function buildGoogleMapsUrl(rawLocation: string): string {
  const value = rawLocation.trim();
  if (!value) return "https://www.google.com/maps";

  if (
    /^https?:\/\/(www\.)?(google\.com\/maps|maps\.google\.com|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(
      value
    )
  ) {
    return value;
  }

  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    value
  )}`;
}

export function buildManualWhatsAppUrl(params: {
  phone?: string | null;
  clientName: string;
  dateISO: string;
  isQuarterly?: boolean;
}): string | null {
  const digits = (params.phone || "").replace(/\D/g, "");
  if (!digits) return null;

  const text = params.isQuarterly
    ? `Hola ${params.clientName}, te escribimos para recordarte el mantenimiento preventivo trimestral de tu aire acondicionado. ¿Qué día te queda bien agendarlo?`
    : `Hola ${params.clientName}, te escribimos para confirmar el mantenimiento de tu aire acondicionado programado para el ${params.dateISO}.`;

  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
