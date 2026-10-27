import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingHero } from "@/components/landing/LandingHero";
import { StartBlock } from "@/components/landing/StartBlock";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col bg-sky-1">
      <LandingHero />
      <StartBlock />
      <HowItWorks />
    </main>
  );
}
