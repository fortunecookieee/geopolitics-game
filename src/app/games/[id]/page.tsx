import type { Metadata } from "next";
import { Suspense } from "react";
import { ThemeMarker, type SearchParams } from "@/components/ThemeMarker";
import { CenteredMain } from "@/components/layout/CenteredMain";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { CampaignPlaceholder } from "@/components/newgame/CampaignPlaceholder";

export const metadata: Metadata = { title: "Campaign · GeoDominion" };

// PLACEHOLDER for task 8.5: the real game board replaces CampaignPlaceholder.
// The id comes from the address, which Next.js only knows at request time, so it is read inside a Suspense boundary.
async function Board({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CampaignPlaceholder gameId={id} />;
}

export default function GamePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  return (
    <>
    <ThemeMarker routeDefault="dark" searchParams={searchParams} />
    <Suspense
      fallback={
        <CenteredMain width="max-w-xl">
          <div role="status" aria-busy="true">
            <SegmentedBar label="Loading the campaign" />
          </div>
        </CenteredMain>
      }
    >
      <Board params={params} />
    </Suspense>
    </>
  );
}
