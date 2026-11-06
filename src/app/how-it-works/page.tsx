import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { DemoVideoLink } from "@/components/DemoVideoLink";
import { DEMO_VIDEO_URL } from "@/lib/siteConfig";

export const metadata: Metadata = {
  title: "How to play · GeoDominion",
  description: "How to play GeoDominion: the goal, your turn, how a battle works, your rivals, fair play, the commentary, watching a game, statistics and the victory card.",
};

const h2 = "t-h3 mb-3 text-orange";
const p = "text-base leading-relaxed text-text";
const li = "text-base leading-relaxed text-text";

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`s${n}`} className="border-t border-line pt-8" data-testid={`section-${n}`}>
      <h2 id={`s${n}`} className={h2}>
        {n}. {title}
      </h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

/**
 * The public "How to play" page at /how-it-works (DESIGN.md 9.48): static text, no sign-in, no database. The words are the owner's copy and
 * say only what the game does. It does not mention replaying games, platform analytics, AI-made rival decisions or alliances (none are built).
 */
export default function HowItWorksPage() {
  return (
    <main className="mx-auto w-full max-w-3xl min-w-0 flex-1 px-4 py-8 md:px-6 md:py-12" data-testid="how-it-works-page">
      <Link href="/" className="inline-flex min-h-11 items-center font-mono text-sm uppercase tracking-[0.08em] text-phosphor underline decoration-1 underline-offset-4">
        &lt; Back to home
      </Link>
      <h1 className="t-h1 glow-title mt-4 text-text">How to play</h1>
      <p className="mt-4 text-lg leading-relaxed text-text">Conquer the world, one country at a time. GeoDominion is a single-player, Risk-style game: you against nine computer-controlled rivals.</p>

      {DEMO_VIDEO_URL ? (
        <p className="mt-4">
          <DemoVideoLink className="inline-flex min-h-11 items-center font-mono text-base uppercase tracking-[0.08em] text-phosphor underline decoration-1 underline-offset-4" />
        </p>
      ) : null}

      <div className="mt-8 flex flex-col gap-8">
        <Section n={1} title="The goal">
          <p className={p}>
            You pick a country. Nine more are chosen at random, so there are ten countries and ten players: you and nine rivals. Each country starts with soldiers based on its population, from one soldier for up to 5 million people to nine for the biggest countries. Hold all ten countries to win. If you lose your last country, the game is lost.
          </p>
        </Section>

        <Section n={2} title="Your turn">
          <p className={p}>Each turn has three steps.</p>
          <ul className="flex list-disc flex-col gap-2 pl-6">
            <li className={li}>
              <strong>Reinforce.</strong> From round 2, at the start of your turn you get 2 soldiers for every country you hold, and you place them wherever you like. There are no reinforcements in round 1.
            </li>
            <li className={li}>
              <strong>Attack.</strong> You may attack one country per turn, or skip. Any country can attack any other, because distance does not matter. You need at least 2 soldiers in the attacking country.
            </li>
            <li className={li}>
              <strong>Move.</strong> Whenever no attack is in progress you can move soldiers between your own countries, as often as you like. The country you move from must keep at least 1 soldier.
            </li>
          </ul>
          <p className={p}>
            A player with no countries is out. When your turn ends, the rivals play theirs one after another, and you can see every battle they fight, with its dice and a short reason, in the event feed.
          </p>
        </Section>

        <Section n={3} title="How a battle works">
          <p className={p}>
            Each side rolls one die for every soldier it can fight with (the attacker keeps one soldier behind). The dice are compared in pairs: the higher die wins and the loser loses a soldier, and a tie costs nobody anything. The attack repeats until one of three things happens: the defender has no soldiers left (you conquer the country and gain bonus soldiers), you are down to one soldier (the attack fails), or you choose to stop.
          </p>
        </Section>

        <Section n={4} title="Your rivals">
          <p className={p}>
            The rivals follow exactly the same rules as you. Choose Easy, Normal or Hard when you start a game. Harder rivals judge their chances more carefully, make fewer mistakes and move soldiers between their own countries to defend. The rules never change, only how sharp they are: Easy rivals make a hasty move about one turn in four, Normal ones about one turn in 25, and Hard ones never do.
          </p>
          <p className={p}>
            Each rival also has a personality, shown as a small tag. Aggressive rivals attack on thin odds and keep fighting, balanced ones sit in the middle, and defensive ones wait for good odds and keep soldiers at home.
          </p>
        </Section>

        <Section n={5} title="Fair play">
          <p className={p}>
            The dice are rolled by the server, never by your browser, so there is nothing to fake, for you or for the rivals. If you close the browser in the middle of an attack, nothing is lost: the same attack is waiting when you come back, and you cannot start a different one to escape a bad roll. If you open a game in two tabs, or a move is sent twice, the page simply reloads the true state. Only you can play your game, and only on your turn.
          </p>
        </Section>

        <Section n={6} title="The commentary">
          <p className={p}>
            The battle commentary is written by AI (Google Gemini). It only describes what happened: the dice, the rules and every rival’s move come from ordinary game code. Lines written by the AI are labelled AI-WRITTEN in the commentary panel and AI in the event feed, and plain lines are marked LOG. Commentary is limited per game, with some saved for the big moments: conquests, eliminations and the end of the game. If the AI is unavailable or a limit is reached, a plain sentence is used and the game never waits for it.
          </p>
        </Section>

        <Section n={7} title="Watch and share">
          <p className={p}>
            Every game has its own link. Anyone who has the link can watch the game live without signing in: all ten countries, the soldier counts, every battle with its dice and the commentary, kept up to date every few seconds. Spectators have no controls and cannot change anything. The link is a random code that cannot be guessed, and games cannot be listed or browsed.
          </p>
        </Section>

        <Section n={8} title="Statistics and the victory card">
          <p className={p}>
            When a game ends, the result page shows the final standings, how the game ended and a statistics panel: rounds played, attacks won and lost, conquests, soldiers lost, how your dice compared with chance, and how many countries you held in each round.
          </p>
          <p className={p}>
            If you win, a victory card opens once with your name, your main statistics, the game id and the date. It carries a QR code that opens that game’s public result page, and a button copies the same link. The QR code contains only the address, never your name.
          </p>
        </Section>

        <Section n={9} title="Good to know">
          <p className={p}>
            You can have up to 10 games in progress, and you can start up to 10 new games an hour. A game left alone for 30 days is marked abandoned. No email address, password or key is ever stored in a game.
          </p>
        </Section>
      </div>

      <div className="mt-10 border-t border-line pt-6">
        <Link href="/" className="inline-flex min-h-11 items-center font-mono text-sm uppercase tracking-[0.08em] text-phosphor underline decoration-1 underline-offset-4">
          &lt; Back to home
        </Link>
      </div>
    </main>
  );
}
