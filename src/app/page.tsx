import { LandingPage } from "@/components/landing/LandingPage";
import { ThemeMarker, type SearchParams } from "@/components/ThemeMarker";

// The landing page shows the soft-club theme by default (DESIGN.md 9.16); ?theme=dark shows the dark one. Every other route is dark.
export default function Home({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <ThemeMarker routeDefault="soft-club" searchParams={searchParams} />
      <LandingPage />
    </>
  );
}
