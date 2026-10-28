import type { Metadata } from "next";
import { Suspense } from "react";
import { ThemeMarker, type SearchParams } from "@/components/ThemeMarker";
import { CenteredMain } from "@/components/layout/CenteredMain";
import { FormFallback } from "@/components/auth/FormParts";
import { LogInForm } from "@/components/auth/LogInForm";

export const metadata: Metadata = { title: "Log in · GeoDominion" };

export default function LogInPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <ThemeMarker routeDefault="dark" searchParams={searchParams} />
      <CenteredMain>
      <h1 className="t-h1 text-grey">Log in</h1>
      <Suspense fallback={<FormFallback />}>
        <LogInForm />
      </Suspense>
      </CenteredMain>
    </>
  );
}
