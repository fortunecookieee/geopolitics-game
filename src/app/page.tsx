import { BootScreen } from "@/components/landing/BootScreen";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingHero } from "@/components/landing/LandingHero";
import { PageDither } from "@/components/landing/PageDither";
import { StartBlock } from "@/components/landing/StartBlock";

export default function Home() {
  return (
    <>
      <main className="flex flex-1 flex-col">
        <LandingHero />
        {/* Below the hero: the static dither continues the hero's look and fades to black (DESIGN.md 9.8). */}
        <div className="relative isolate">
          <PageDither />
          <StartBlock />
          <HowItWorks />
        </div>
      </main>
      {/* Outside <main>: while it is open the page behind it is made inert, and the dialog must not be. */}
      <BootScreen />
    </>
  );
}
