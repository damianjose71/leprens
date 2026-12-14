import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Leprens Climatización — Mantenimiento A/A",
    short_name: "Leprens A/A",
    description:
      "Control de mantenimientos, rutas en Google Maps y recordatorios preventivos.",
    start_url: "/",
    display: "standalone",
    background_color: "#f1f5f9",
    theme_color: "#0284c7",
    icons: [
      {
        src: "/leprens.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/leprens.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
