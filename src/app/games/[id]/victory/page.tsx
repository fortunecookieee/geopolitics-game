import type { Metadata } from "next";
import { Suspense } from "react";
import { ResultScreen } from "@/components/board/ResultScreen";
import { CenteredMain } from "@/components/layout/CenteredMain";
import { SegmentedBar } from "@/components/hud/SegmentedBar";

export const metadata: Metadata = { title: "Result · GeoDominion" };

// PLACEHOLDER for task 8.9 (victory, defeat and eliminated screens), which replaces this page.
// The id comes from the address (known at request time), so it is read inside Suspense.
async function Result({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResultScreen gameId={id} />;
}

export default function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <CenteredMain width="max-w-xl">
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
