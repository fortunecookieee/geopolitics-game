import { BackgroundDither } from "@/components/BackgroundDither";
import { BootScreen } from "./BootScreen";
import { HowItWorks } from "./HowItWorks";
import { LandingHero } from "./LandingHero";
import { PageFade } from "./PageFade";
import { StartBlock } from "./StartBlock";

/** The landing page's content (the route file adds the theme marker). */
export function LandingPage() {
  return (
    <>
      {/* The page background: one fixed Dither canvas behind everything, darkened down the page by PageFade (DESIGN.md 9.8). */}
      <BackgroundDither />
      <main className="flex flex-1 flex-col">
        <PageFade />
        <LandingHero />
        <StartBlock />
        <HowItWorks />
      </main>
      {/* Outside <main>: while it is open the page behind it is made inert, and the dialog must not be. */}
      <BootScreen />
    </>
  );
}
