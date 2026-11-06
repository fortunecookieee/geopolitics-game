import type { Metadata } from "next";
import { Suspense } from "react";
import { GameBackground } from "@/components/backdrop/GameBackground";
import { VictoryScreen } from "@/components/victory/VictoryScreen";
import { CenteredMain } from "@/components/layout/CenteredMain";
import { SegmentedBar } from "@/components/hud/SegmentedBar";

export const metadata: Metadata = { title: "Result · GeoDominion" };

// The id comes from the address (known at request time), so it is read inside Suspense.
async function Result({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VictoryScreen gameId={id} />;
}

export default function ResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <>
      {/* The same background as the game screen (DESIGN.md 9.37, 9.38, 9.47): the static dither underneath, the live Grainient over it. */}
      <div
        aria-hidden="true"
        data-testid="board-backdrop"
        className="board-backdrop"
      />
      <GameBackground shade="result" />
      <CenteredMain width="max-w-3xl lg:max-w-[1200px]">
        <Suspense
          fallback={
            <div role="status" aria-busy="true">
              <SegmentedBar label="Loading the result" />
            </div>
          }
        >
          <Result params={params} />
        </Suspense>
      </CenteredMain>
    </>
  );
}
