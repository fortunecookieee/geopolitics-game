import type { Metadata } from "next";
import { Suspense } from "react";
import { FormFallback } from "@/components/auth/FormParts";
import { SignUpForm } from "@/components/auth/SignUpForm";

export const metadata: Metadata = { title: "Sign up · GeoDominion" };

export default function SignUpPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-12 md:px-6">
      <h1 className="t-h1 text-silver">Create your account</h1>
      {/* The form reads the ?next= address in the browser, which Next.js asks us to wrap in Suspense. */}
      <Suspense fallback={<FormFallback />}>
        <SignUpForm />
      </Suspense>
    </main>
  );
}
