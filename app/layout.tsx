import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";

import "./globals.css";
import { Toaster } from "sonner";
import ServiceWorkerRegister from "@/components/pwa/ServiceWorkerRegister";
import InstallPrompt from "@/components/pwa/InstallPrompt";

const monaSans = Mona_Sans({
  variable: "--font-mona-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "VocalHire",
  description: "An AI powered platform for preparing for mock interview.",
  applicationName: "VocalHire",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "VocalHire",
    // Transparent lets the page's own dark background run under the status bar.
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: {
    // Stops iOS turning question text into blue tappable phone links.
    telephone: false,
  },
  other: {
    // Next emits the standard `mobile-web-app-capable`; iOS below 16.4 only
    // honours Apple's original spelling, so ship both.
    "apple-mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  themeColor: "#08090D",
  width: "device-width",
  initialScale: 1,
  // Full-bleed under the notch; the safe-area utilities keep content clear.
  viewportFit: "cover",
  // Zoom stays available — disabling it fails accessibility, and the 16px
  // input font size already prevents iOS's focus auto-zoom.
  maximumScale: 5,
  userScalable: true,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${monaSans.className} antialiased pattern`}>
        {children}

        <Toaster position="top-center" richColors closeButton />
        <InstallPrompt />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
