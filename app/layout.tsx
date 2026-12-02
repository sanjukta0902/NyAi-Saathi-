import type { Metadata, Viewport } from "next";
import { Open_Sans } from "next/font/google";
import "./globals.css";

// Open Sans for Latin text. Indian scripts fall back to the device's Noto / Nirmala fonts.
const openSans = Open_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-open-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "NyAiSaathi — understand your bail papers",
  description:
    "Explains bail orders and court papers in Hindi, Bengali, Tamil, Telugu, Marathi and other Indian languages, with audio. Free to use for legal aid.",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0d4f45" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1714" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={openSans.variable}>
      <body>{children}</body>
    </html>
  );
}
