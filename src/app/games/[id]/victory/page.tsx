import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CenteredMain } from "@/components/layout/CenteredMain";

export const metadata: Metadata = { title: "Result · GeoDominion" };

// PLACEHOLDER for task 8.9 (victory, defeat and eliminated screens), which replaces this page.
async function Back({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Link href={`/games/${encodeURIComponent(id)}`} className="font-mono text-sm uppercase tracking-[0.06em] text-phosphor underline underline-offset-4">
      &gt; Back to the board
    </Link>
  );
}

export default function ResultPlaceholder({ params }: { params: Promise<{ id: string }> }) {
  return (
    <CenteredMain width="max-w-xl">
      <h1 className="t-h2 text-text">&gt; RESULT</h1>
      <p className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; The full result screen arrives in a later task.</p>
      <Suspense fallback={null}>
        <Back params={params} />
      </Suspense>
    </CenteredMain>
  );
}
