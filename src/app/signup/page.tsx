import type { Metadata } from "next";
import { Suspense } from "react";
import { FormFallback } from "@/components/auth/FormParts";
import { SignUpForm } from "@/components/auth/SignUpForm";

export const metadata: Metadata = { title: "Sign up · Geopolitics" };

export default function SignUpPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
      {/* The form reads the ?next= address in the browser, which Next.js asks us to wrap in Suspense. */}
      <Suspense fallback={<FormFallback />}>
        <SignUpForm />
      </Suspense>
    </main>
  );
}
