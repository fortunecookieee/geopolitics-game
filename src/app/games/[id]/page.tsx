import type { Metadata } from "next";
import { Suspense } from "react";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { CampaignPlaceholder } from "@/components/newgame/CampaignPlaceholder";

export const metadata: Metadata = { title: "Campaign · GeoDominion" };

// PLACEHOLDER for task 8.5: the real game board replaces CampaignPlaceholder.
// The id comes from the address, which Next.js only knows at request time, so it is read inside a Suspense boundary.
async function Board({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CampaignPlaceholder gameId={id} />;
}

export default function GamePage({ params }: { params: Promise<{ id: string }> }) {
  return (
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
  );
}
