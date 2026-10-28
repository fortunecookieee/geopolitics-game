import type { Metadata } from "next";
import { Suspense } from "react";
import { ThemeMarker, type SearchParams } from "@/components/ThemeMarker";
import { CenteredMain } from "@/components/layout/CenteredMain";
import { FormFallback } from "@/components/auth/FormParts";
import { SignUpForm } from "@/components/auth/SignUpForm";

export const metadata: Metadata = { title: "Sign up · GeoDominion" };

export default function SignUpPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <ThemeMarker routeDefault="dark" searchParams={searchParams} />
      <CenteredMain>
      <h1 className="t-h1 text-grey">Create your account</h1>
      {/* The form reads the ?next= address in the browser, which Next.js asks us to wrap in Suspense. */}
      <Suspense fallback={<FormFallback />}>
        <SignUpForm />
      </Suspense>
      </CenteredMain>
    </>
  );
}
