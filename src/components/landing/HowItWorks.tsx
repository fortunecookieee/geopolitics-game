import { StepCard } from "./StepCard";

const STEPS = [
  { n: 1, title: "Pick", body: "Choose any country in the world. Nine others are drawn at random, and its population sets your starting soldiers." },
  { n: 2, title: "Fight", body: "One attack per turn, settled by dice. Move soldiers between your countries and earn reinforcements each round." },
  { n: 3, title: "Win", body: "Rivals play to win and explain every move. Anyone with the link can watch; only you can play." },
] as const;

/** A thin line with a small square dot at its outer end, either side of the title. */
function Rule({ side }: { side: "left" | "right" }) {
  return (
    <span aria-hidden="true" className={`flex flex-1 items-center gap-2 ${side === "right" ? "flex-row-reverse" : ""}`}>
      <span className="size-1.5 shrink-0 bg-phosphor" />
      <span className="h-px flex-1 bg-line-strong" />
    </span>
  );
}

/**
 * The "How it works" section (DESIGN.md 9.32): a centred title flanked by thin lines with small square dots, a short intro and the three
 * steps (Pick, Fight, Win), each a PixelCard (StepCard). The cards stack on narrow screens and have staggered intros (0, 150, 300 ms).
 * The title and intro sit straight on the dither under a soft centred shade (`how-shade`), so near-white text stays readable.
 */
export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="how-shade relative isolate scroll-mt-[var(--header-h)]">
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-20 pt-12 md:px-6 md:pt-16 lg:px-8">
        <div className="flex items-center gap-4 md:gap-6">
          <Rule side="left" />
          <h2 id="how-title" className="t-h1 glow-title text-center text-text">
            How it <span className="hl-phosphor">works</span>
          </h2>
          <Rule side="right" />
        </div>
        <p className="mx-auto mt-4 max-w-xl text-center text-lg text-text">Three steps from picking a country to holding the whole world.</p>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <StepCard key={s.n} n={s.n} title={s.title} introDelay={i * 150}>
              {s.body}
            </StepCard>
          ))}
        </div>
      </div>
    </section>
  );
}
