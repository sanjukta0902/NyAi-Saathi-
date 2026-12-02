import type { Metadata, Viewport } from "next";
import { Noto_Naskh_Arabic, Noto_Sans_Meetei_Mayek, Noto_Sans_Ol_Chiki, Open_Sans } from "next/font/google";
import "./globals.css";

// Open Sans for Latin text. Most Indian scripts use the device's own Noto / Nirmala fonts;
// the three below are often missing on phones, so they are served with the page. Each is
// only downloaded when text in that script appears.
const openSans = Open_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-open-sans",
  display: "swap",
});
const olChiki = Noto_Sans_Ol_Chiki({ subsets: ["ol-chiki"], variable: "--font-ol-chiki", display: "swap", preload: false });
const meitei = Noto_Sans_Meetei_Mayek({ subsets: ["meetei-mayek"], variable: "--font-meitei", display: "swap", preload: false });
const naskh = Noto_Naskh_Arabic({ subsets: ["arabic"], variable: "--font-arabic", display: "swap", preload: false });

export const metadata: Metadata = {
  title: "NyAiSaathi — understand your court papers",
  description:
    "Explains bail orders and court papers in all 22 scheduled Indian languages and English, with voice. Free to use for legal aid.",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#45291a" },
    { media: "(prefers-color-scheme: dark)", color: "#241a12" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hi" className={`${openSans.variable} ${olChiki.variable} ${meitei.variable} ${naskh.variable}`}>
      <body>{children}</body>
    </html>
  );
}
