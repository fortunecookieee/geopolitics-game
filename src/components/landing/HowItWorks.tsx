import { HudPanel } from "@/components/hud/HudPanel";
import { SegmentedBar } from "@/components/hud/SegmentedBar";

const STEPS = [
  { label: "[ 01 ] Pick", title: "Choose a nation", body: "Pick any country in the world. Nine others are drawn at random, and its population sets your starting soldiers." },
  { label: "[ 02 ] Fight", title: "Take turns", body: "One attack per turn, resolved by dice. Move soldiers between your countries, and earn reinforcements each round." },
  { label: "[ 03 ] Win", title: "Hold all ten", body: "Rivals play to win and explain every move. Anyone with the link can watch; only you can play." },
] as const;

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="relative isolate mx-auto w-full max-w-[1280px] scroll-mt-4 px-4 pb-16 md:px-6 lg:px-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/4 -z-10 h-3/4 [background:radial-gradient(50%_60%_at_30%_40%,rgb(143_211_255/0.16),transparent_70%),radial-gradient(40%_50%_at_85%_70%,rgb(220_227_236/0.1),transparent_70%)]"
      />
      <h2 id="how-title" className="t-h1 y2k-title mb-8">
        How it <span className="hl-orange">works</span>
      </h2>
      <div className="grid gap-6 md:grid-cols-3">
        {STEPS.map((s) => (
          <HudPanel glass key={s.label} label={s.label}>
            <h3 className="t-h3 mb-2 text-silver">{s.title}</h3>
            <p className="text-muted-foreground">{s.body}</p>
          </HudPanel>
        ))}
      </div>
      <div className="mt-8 max-w-xl">
        <HudPanel glass label="[ ## ] Sample">
          <SegmentedBar label="Sample round progress" value={4} max={10} valueText="TURN 4/10" tone="lime" />
          <p className="t-small mt-3 font-mono uppercase tracking-[0.06em] text-muted-foreground">Round progress looks like this in a game.</p>
        </HudPanel>
      </div>
    </section>
  );
}
