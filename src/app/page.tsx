import { BackgroundDither } from "@/components/BackgroundDither";
import { BootScreen } from "@/components/landing/BootScreen";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingHero } from "@/components/landing/LandingHero";
import { PageFade } from "@/components/landing/PageFade";
import { StartBlock } from "@/components/landing/StartBlock";

export default function Home() {
  return (
    <>
      {/* The page background: one fixed Dither canvas behind everything, darkened down the page by PageFade (DESIGN.md 9.8). */}
      <BackgroundDither />
      <main className="relative flex flex-1 flex-col">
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
