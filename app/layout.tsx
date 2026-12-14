import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Leprens — Control de Mantenimiento A/A",
  description:
    "Agenda de mantenimientos, rutas en Google Maps y recordatorios preventivos cada 3 meses.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/leprens.png",
    shortcut: "/leprens.png",
    apple: "/leprens.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Leprens A/A",
  },
};

export const viewport: Viewport = {
  themeColor: "#0284c7",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
