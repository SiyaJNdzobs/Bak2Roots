import type { Metadata, Viewport } from "next";
import { Inter, Poppins } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Bak2Roots — Community Rural Travel",
    template: "%s | Bak2Roots",
  },
  description:
    "Discover authentic rural South African community tourism. One booking, one payment — guides, accommodation, adventure and culture, all included.",
  applicationName: "Bak2Roots",
  keywords: ["rural tourism", "South Africa", "community travel", "Port Shepstone"],
  authors: [{ name: "Bak2Roots" }],
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Bak2Roots",
  },
  openGraph: {
    type: "website",
    siteName: "Bak2Roots",
    title: "Bak2Roots — Community Rural Travel",
    description:
      "Discover authentic rural South African community tourism. One booking, one payment.",
  },
};

export const viewport: Viewport = {
  themeColor: "#ee8e1a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${poppins.variable}`}>
      <head>
        <link rel="icon" href="/icons/favicon.ico" sizes="any" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
      </head>
      <body className="font-sans bg-white text-gray-900 antialiased">
        {children}
      </body>
    </html>
  );
}
