import type { Metadata } from "next";
import { Suspense } from "react";
import { FormFallback } from "@/components/auth/FormParts";
import { LogInForm } from "@/components/auth/LogInForm";

export const metadata: Metadata = { title: "Log in · Geopolitics" };

export default function LogInPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Log in</h1>
      <Suspense fallback={<FormFallback />}>
        <LogInForm />
      </Suspense>
    </main>
  );
}
