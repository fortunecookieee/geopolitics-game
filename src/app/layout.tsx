import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, VT323 } from "next/font/google";
import "./globals.css";
import { AuthNav } from "@/components/auth/AuthNav";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { HomeLogo } from "@/components/HomeLogo";
import { PageVisibility } from "@/components/hud/PageVisibility";
import { SoundToggle } from "@/components/SoundToggle";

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
    >
      <body className="min-h-full flex flex-col">
        <PageVisibility />
        <AuthProvider>
          <header className="scanlines flex items-center justify-between gap-2 border-b border-line-strong bg-surface-1 px-3 py-2 md:px-6 lg:px-8">
            {/* The name is the way home (no separate Home link). My games and New game join the header in 8.3 and 8.4. */}
            <HomeLogo />
            <div className="flex items-center gap-0 sm:gap-3">
              <SoundToggle />
              <AuthNav />
            </div>
          </header>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
