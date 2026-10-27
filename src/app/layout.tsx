import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Michroma } from "next/font/google";
import "./globals.css";
import Link from "next/link";
import { AuthNav } from "@/components/auth/AuthNav";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { ButtonLink } from "@/components/ui/button";
import { PageVisibility } from "@/components/hud/PageVisibility";

const michroma = Michroma({
  variable: "--font-michroma",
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
      className={`${michroma.variable} ${plexMono.variable} ${plexSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <PageVisibility />
        <AuthProvider>
          <header className="scanlines flex items-center justify-between gap-4 border-b border-line-strong bg-surface-1 px-4 py-2 md:px-6 lg:px-8">
            <div className="flex items-center gap-4">
              <Link href="/" className="font-display text-sm uppercase tracking-wide text-silver">
                GeoDominion
              </Link>
              {/* My games and New game join this nav when 8.3 and 8.4 exist. */}
              <nav aria-label="Main" className="hidden sm:block">
                <ButtonLink href="/" variant="ghost" size="sm">
                  Home
                </ButtonLink>
              </nav>
            </div>
            <AuthNav />
          </header>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
