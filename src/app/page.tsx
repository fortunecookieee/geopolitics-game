import { LandingPage } from "@/components/landing/LandingPage";
import { ThemeMarker, type SearchParams } from "@/components/ThemeMarker";

// The landing page is the dark war room like every other route (owner, 2026-10-28); /?theme=soft-club previews the soft-club theme (DESIGN.md 9.16).
export default function Home({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <ThemeMarker routeDefault="dark" searchParams={searchParams} />
      <LandingPage />
    </>
  );
}
