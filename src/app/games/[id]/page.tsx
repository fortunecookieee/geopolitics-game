import type { Metadata } from "next";
import { Suspense } from "react";
import { GameBackground } from "@/components/backdrop/GameBackground";
import { BoardScreen } from "@/components/board/BoardScreen";
import { SegmentedBar } from "@/components/hud/SegmentedBar";

export const metadata: Metadata = { title: "Campaign · GeoDominion" };

// The id comes from the address, which Next.js only knows at request time, so it is read inside a Suspense boundary.
async function Board({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BoardScreen gameId={id} />;
}

export default function GamePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      {/* The board's static dither background (DESIGN.md 9.37): plain markup, fixed behind the page, nothing to hydrate. */}
      <div aria-hidden="true" data-testid="board-backdrop" className="board-backdrop" />
      {/* The live Grainient goes over it and falls back to it (DESIGN.md 9.38). */}
      <GameBackground />
      <Suspense
        fallback={
          <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-10 md:px-6 lg:px-8">
            <div role="status" aria-busy="true">
              <SegmentedBar label="Loading the campaign" />
            </div>
          </main>
        }
      >
        <Board params={params} />
      </Suspense>
    </>
  );
}
