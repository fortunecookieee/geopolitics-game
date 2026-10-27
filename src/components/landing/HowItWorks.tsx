import { HudPanel } from "@/components/hud/HudPanel";
import { RadarScope } from "./RadarScope";

const STEPS = [
  { label: "[ 01 ] Pick", title: "Choose a nation", body: "Pick any country in the world. Nine others are drawn at random, and its population sets your starting soldiers." },
  { label: "[ 02 ] Fight", title: "Take turns", body: "One attack per turn, resolved by dice. Move soldiers between your countries, and earn reinforcements each round." },
  { label: "[ 03 ] Win", title: "Hold all ten", body: "Rivals play to win and explain every move. Anyone with the link can watch; only you can play." },
] as const;

/** Light sky section: frosted step panels beside one dark radar scope (the one dark object on the light page). */
export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="y2k-light scroll-mt-4 bg-gradient-to-b from-sky-1 to-cloud">
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-20 pt-4 md:px-6 lg:px-8">
        <h2 id="how-title" className="t-h1 y2k-title mb-10">
          How it <span className="y2k-mark cut-sm">works</span>
        </h2>
        <div className="grid gap-8 md:grid-cols-[1.1fr_1fr] md:items-stretch">
          <div className="flex flex-col gap-8">
            {STEPS.map((s) => (
              <HudPanel glass key={s.label} label={s.label}>
                <h3 className="t-h3 mb-2 text-navy">{s.title}</h3>
                <p className="text-navy-soft">{s.body}</p>
              </HudPanel>
            ))}
          </div>
          <HudPanel flat label="SCAN · 10 NATIONS" className="min-h-80">
            <RadarScope className="aspect-square w-full" />
          </HudPanel>
        </div>
      </div>
    </section>
  );
}
