import { BootScreen } from "@/components/landing/BootScreen";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingHero } from "@/components/landing/LandingHero";
import { StartBlock } from "@/components/landing/StartBlock";

export default function Home() {
  return (
    <>
      <main className="flex flex-1 flex-col">
        <LandingHero />
        <StartBlock />
        <HowItWorks />
      </main>
      {/* Outside <main>: while it is open the page behind it is made inert, and the dialog must not be. */}
      <BootScreen />
    </>
  );
}
