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
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body className="min-h-full flex flex-col">
        <PortalAuthProvider>{children}<Suspense fallback={null}><LegalUpdateNotice /></Suspense><UpdateNotice /></PortalAuthProvider>
      </body>
    </html>
  );
}
