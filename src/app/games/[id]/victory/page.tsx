import type { Metadata } from "next";
import { Suspense } from "react";
import { VictoryScreen } from "@/components/victory/VictoryScreen";
import { CenteredMain } from "@/components/layout/CenteredMain";
import { SegmentedBar } from "@/components/hud/SegmentedBar";

export const metadata: Metadata = { title: "Result · GeoDominion" };

// The id comes from the address (known at request time), so it is read inside Suspense.
async function Result({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VictoryScreen gameId={id} />;
}

export default function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  return (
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
  );
}
