import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { DemoVideoLink } from "@/components/DemoVideoLink";
import { DEMO_VIDEO_URL } from "@/lib/siteConfig";
import { TEST_COUNT } from "@/lib/siteFacts";

export const metadata: Metadata = {
  title: "How it works · GeoDominion",
  description: "How a GeoDominion game works: the rules of a turn, the server as referee, the nine rivals, where AI is used, spectating, statistics, safety and how it was built.",
};

const h2 = "t-h3 mb-3 text-orange";
const p = "text-base leading-relaxed text-text";
const li = "text-base leading-relaxed text-text";
const code = "font-mono text-[0.95em] text-phosphor";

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
 * The public "How it works" page (DESIGN.md 9.48): static text, no sign-in, no database. Everything it claims is what the code does (the
 * README, BONUS_FEATURES.md and docs/data-model.md say the same). It leaves out ideas that are not built: replaying a game, platform
 * analytics, AI deciding the rivals' moves, and alliances.
 */
export default function HowItWorksPage() {
  return (
    <main className="mx-auto w-full max-w-3xl min-w-0 flex-1 px-4 py-8 md:px-6 md:py-12" data-testid="how-it-works-page">
      <Link href="/" className="inline-flex min-h-11 items-center font-mono text-sm uppercase tracking-[0.08em] text-phosphor underline decoration-1 underline-offset-4">
        &lt; Back to home
      </Link>
      <h1 className="t-h1 glow-title mt-4 text-text">How it works</h1>
      <p className="mt-4 text-lg leading-relaxed text-text">
        GeoDominion is a single-player, Risk-style game of world conquest, made for the UCT INF4001 entrance exam. This page explains what the game does and how it is built, in plain English.
      </p>

      {DEMO_VIDEO_URL ? (
        <p className="mt-4">
          <DemoVideoLink className="inline-flex min-h-11 items-center font-mono text-base uppercase tracking-[0.08em] text-phosphor underline decoration-1 underline-offset-4" />
        </p>
      ) : null}

      <div className="mt-8 flex flex-col gap-8">
        <Section n={1} title="What the game is, and how a turn works">
          <p className={p}>
            You pick a country. Nine more are chosen at random, so there are ten countries and ten players: you and nine AI rivals. Each country starts with soldiers set by its population (one soldier for up to 5 million people, up to nine for the biggest countries). You win by holding all ten countries. If you lose your last country, the game is lost.
          </p>
          <p className={p}>On your turn you can do three things:</p>
          <ul className="flex list-disc flex-col gap-2 pl-6">
            <li className={li}>
              <strong>Reinforce.</strong> From round 2, at the start of each of your turns you get 2 soldiers for every country you hold and place them wherever you like. There are no reinforcements in round 1.
            </li>
            <li className={li}>
              <strong>Attack.</strong> You may attack one country per turn, or skip. Any country can attack any other, because distance does not matter. You need at least 2 soldiers in the attacking country. Each side rolls one die per soldier it can fight with (the attacker keeps one soldier behind), and the dice are compared in pairs: the higher die wins and the loser loses a soldier, while a tie costs nobody anything. The attack repeats until the defender has no soldiers left (you conquer the country and gain bonus soldiers), you are down to one soldier (the attack fails), or you stop.
            </li>
            <li className={li}>
              <strong>Move.</strong> At any time while no attack is in progress you can move soldiers between your own countries, as often as you like. The country you move from must keep at least 1 soldier.
            </li>
          </ul>
          <p className={p}>A player with no countries is out. When your turn ends, the rivals play theirs one after another, and every battle and decision they make is shown to you with its dice and its reason.</p>
        </Section>

        <Section n={2} title="The server is the referee">
          <p className={p}>
            Your browser only sends what you want to do (for example “attack Brazil from South Africa”). The server checks the move against the rules, rolls every die itself at the moment of the roll, and saves the result. The browser can never send a result, so there is nothing to fake. Only the signed-in owner can play a game, and only on their turn.
          </p>
          <p className={p}>
            <strong>If you close the browser in the middle of an attack,</strong> nothing is lost or escaped. The attack in progress is part of the saved game, so when you open the game again the same attack is waiting, and you cannot start a different attack to get away from a bad roll.
          </p>
          <p className={p}>
            <strong>Revision checks.</strong> Every move carries the game’s revision number. If the number is out of date (for example the same move sent twice, or the game open in two tabs), the server refuses it and changes nothing, and the page reloads the true state. Each move and its events are saved together or not at all.
          </p>
        </Section>

        <Section n={3} title="The nine rivals">
          <p className={p}>
            The rivals follow the same rules as you. They are rule-based, not AI: one shared scoring method weighs the chance of winning each attack against what it gains and risks, and every decision is written down with a short reason that you can read in the event feed.
          </p>
          <p className={p}>
            <strong>Difficulty</strong> is chosen when you start a game: <span className={code}>Easy</span>, <span className={code}>Normal</span> or <span className={code}>Hard</span>. It changes how carefully the rivals estimate their chances, how often they blunder, and whether they move soldiers between their own countries to defend. The rules never change, only those numbers. Easy rivals estimate with 30 dice simulations, add a random error and make a hasty choice about one turn in four; Normal ones use 150 simulations and blunder about one turn in 25; Hard ones use 300 simulations, have no error and do not blunder.
          </p>
          <p className={p}>
            <strong>Personality.</strong> Each rival is also given a random personality, shown as a small tag: <span className={code}>aggressive</span> rivals attack on thin odds and keep fighting, <span className={code}>balanced</span> ones sit in the middle, and <span className={code}>defensive</span> ones wait for good odds and keep soldiers at home.
          </p>
          <p className={p}>The automated simulations check that every personality at every difficulty beats a random player in at least 60% of its games. They do not claim that Hard always beats Easy.</p>
        </Section>

        <Section n={4} title="Where AI is used">
          <p className={p}>
            The only AI in the game is the <strong>battle commentary</strong>, written by Google Gemini. It never decides anything: dice, rules and every rival’s move come from ordinary code. Each commentary line is labelled: <span className={code}>AI-WRITTEN</span> in the commentary panel (and “AI” in the event feed) when Gemini wrote it, and <span className={code}>LOG</span> when our own code built the sentence.
          </p>
          <p className={p}>
            Gemini is called from the server only, and sees only structured facts such as country names and dice, never anything a person typed. It is capped: 40 calls per game (12 of them kept for conquests, eliminations and the end of the game), 10 calls a minute, 80 a day per player, a 4 second limit per call, and a 5 minute pause after Google reports its quota is used up. Past a cap, or if Gemini fails, a plain sentence is used instead and the game never waits for it.
          </p>
        </Section>

        <Section n={5} title="Spectating by game URL">
          <p className={p}>
            Every game has its own link. Anyone who has the link can watch the game without signing in: they see all ten countries, the soldier counts, every battle with its dice and the commentary, and the page keeps itself up to date (it asks the server about every 3 seconds while things are changing, slowing down when nothing happens and stopping while the tab is hidden). Spectators get no controls and cannot change anything. The link is a random 20-character code, so it cannot be guessed, and games cannot be listed or browsed.
          </p>
        </Section>

        <Section n={6} title="Statistics and the victory card">
          <p className={p}>
            When a game ends, the result page shows the final standings, how the game ended and a statistics panel worked out from the saved events: rounds played, attacks won and lost, conquests, soldiers lost, how your dice compared with chance, and how many countries you held in each round.
          </p>
          <p className={p}>
            If you win, a <strong>victory card</strong> opens once with your name, the main statistics, the game id and the date. It carries a <strong>QR code</strong> that opens that game’s public result page, and a button copies the same link. The QR code contains only the address, not your name.
          </p>
        </Section>

        <Section n={7} title="Safety">
          <ul className="flex list-disc flex-col gap-2 pl-6">
            <li className={li}>
              <strong>Who can read what.</strong> Anyone with a game’s link can read that one game and its events. Browsers can never write game data: only the server does, and it checks who you are, whose game it is, whose turn it is and the revision on every move. No email address, password, key or token is ever stored in a game.
            </li>
            <li className={li}>
              <strong>Rate limits.</strong> Starting games is limited to 10 an hour per player, moves to 120 a minute per player, and public reads to 600 a minute per address. You can have at most 10 games in progress, and a game left alone for 30 days is marked abandoned and stops counting.
            </li>
            <li className={li}>
              <strong>Security headers.</strong> The site stops other pages framing it, stops browsers guessing file types, limits what is sent in the referrer, turns off the camera, microphone and location, and reports (without blocking) anything that breaks a stricter content policy.
            </li>
          </ul>
        </Section>

        <Section n={8} title="Tech stack and testing">
          <p className={p}>
            Next.js (App Router) and TypeScript; Tailwind CSS; Firebase Authentication (email and password) and the Firestore database, with the server-side Firebase Admin SDK used on the server only; Google Gemini for commentary; deployed on Vercel. The code is layered: the screens call thin API routes, which call services, which use a pure game-rules domain with no Firebase or network in it. Random numbers come from an injected source, so the rules can be tested with fixed dice.
          </p>
          <p className={p}>
            The last full run of the automated test suite passed <strong data-testid="test-count">{TEST_COUNT}</strong> tests (Vitest), covering the rules engine, the rivals, the screens and the safety checks. More tests run against the Firebase emulators (security rules and the data layer), and slower simulations play whole games to check the rivals’ strength.
          </p>
        </Section>

        <Section n={9} title="AI-assisted development">
          <p className={p}>
            This project was built with AI-assisted development, using Claude Code in VS Code, as the course tutor suggested. The author directed the design, reviewed the results and tested the game. NPC decisions are made by deterministic scoring rules on the server; the battle commentary is the only AI output in the game, it is generated by Gemini, and each line is labelled in the interface as AI-written (the commentary panel) or “AI” (the event feed), with plain log or template lines marked “LOG”. The tests (unit, emulator and the NPC strength simulations) check the rules engine and the NPC behaviour.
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
