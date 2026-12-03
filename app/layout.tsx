import type { Metadata } from "next";
import { Suspense } from "react";
import { PortalAuthProvider } from "../lib/portal-auth";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { themeBootstrap } from "../lib/portal-theme";
import LegalUpdateNotice from "./legal-update-notice";
import UpdateNotice from "./update-notice";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Portale Arbitrale",
  appleWebApp: { capable: true, title: "Portale Arbitrale" },
  icons: { apple: [{ url: "/tkd-launcher-192.png", sizes: "192x192", type: "image/png" }] },
  description: "Portale indipendente con regolamenti e materiali per gli arbitri di taekwondo.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="it"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body className="min-h-full flex flex-col">
        <PortalAuthProvider>{children}<Suspense fallback={null}><LegalUpdateNotice /></Suspense><UpdateNotice /></PortalAuthProvider>
      </body>
    </html>
  );
}
