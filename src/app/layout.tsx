import type { Metadata } from "next";
import { Suspense } from "react";
import { IBM_Plex_Mono, IBM_Plex_Sans, VT323 } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { ClickSounds } from "@/components/ClickSounds";
import { PageVisibility } from "@/components/hud/PageVisibility";
import { SiteHeader } from "@/components/header/SiteHeader";
import { SiteFooter } from "@/components/footer/SiteFooter";
import { BOOT_SCRIPT } from "@/lib/bootGate";

const vt323 = VT323({
  variable: "--font-vt323",
  weight: "400",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
});

const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "GeoDominion",
  description: "A Risk-style game of world conquest.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${vt323.variable} ${plexMono.variable} ${plexSans.variable} h-full antialiased`}
      data-scroll-behavior="smooth"
      // The head script below may add data-boot to this element before React starts; that is the only reason for this flag.
      suppressHydrationWarning
    >
      <head>
        {/* Runs before the first paint (src/lib/bootGate.ts): marks a first visit to the landing page so CSS can show the boot screen's black at once. */}
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body className="relative min-h-dvh flex flex-col">
        <PageVisibility />
        <ClickSounds />
        <AuthProvider>
          {/* Pages whose address has a changing part (such as /games/{id}) only know the path at request time, so the header and footer, which read it, sit in Suspense. */}
          <Suspense fallback={<div className="h-[var(--header-h)]" />}>
            <SiteHeader />
          </Suspense>
          {children}
          {/* A normal block after the page; a screen turns it off via FOOTER_HIDDEN_ON in SiteFooter.tsx. */}
          <Suspense fallback={null}>
            <SiteFooter />
          </Suspense>
        </AuthProvider>
      </body>
    </html>
  );
}
