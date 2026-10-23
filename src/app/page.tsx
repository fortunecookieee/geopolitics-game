// Placeholder home page. The real landing page and visual direction come in Phase 8.
export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-md border border-foreground/20 p-6 font-mono">
        <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">
          Situation room · offline
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">Geopolitics</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Ten nations. One world. The command table is still being built.
        </p>
      </div>
    </main>
  );
}
