import type { Metadata } from "next";
import { Suspense } from "react";
import { CenteredMain } from "@/components/layout/CenteredMain";
import { FormFallback } from "@/components/auth/FormParts";
import { LogInForm } from "@/components/auth/LogInForm";

export const metadata: Metadata = { title: "Log in · GeoDominion" };

export default function LogInPage() {
  return (
    <CenteredMain>
      <h1 className="t-h1 text-grey">Log in</h1>
      <Suspense fallback={<FormFallback />}>
        <LogInForm />
      </Suspense>
    </CenteredMain>
  );
}
