import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { SiteChrome } from "@/components/site-chrome";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Detect-In — Periksa klaim. Baca bukti.",
  description: "Portal verifikasi klaim pendidikan, politik, dan konservasi alam berbasis sumber tepercaya dan tinjauan admin.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={`${inter.variable} ${plusJakarta.variable}`}>
      <body>
        <a className="skip-link" href="#main-content">Lewati navigasi</a>
        <SiteChrome>{children}</SiteChrome>
      </body>
    </html>
  );
}
