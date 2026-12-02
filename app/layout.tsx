import type { Metadata } from "next";
import { PortalAuthProvider } from "../lib/portal-auth";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";
import { themeBootstrap } from "../lib/portal-theme";

// IBM Plex: carattere preciso e istituzionale; la versione mono per codici e numeri degli articoli.
const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "FITA Regolamento",
  appleWebApp: { capable: true, title: "FITA Regolamento" },
  icons: { apple: [{ url: "/fita-launcher-192.png", sizes: "192x192", type: "image/png" }] },
  description: "Portale del regolamento e dei materiali per gli arbitri FITA.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="it"
      suppressHydrationWarning
      className={`${plexSans.variable} ${plexMono.variable} h-full antialiased`}
    >
      <head><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body className="min-h-full flex flex-col">
        <PortalAuthProvider>{children}</PortalAuthProvider>
      </body>
    </html>
  );
}
