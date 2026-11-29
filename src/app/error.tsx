"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto mt-16 max-w-md">
      <h1 className="text-2xl font-bold tracking-tight">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">
        Usually this means a setting or the database is not ready yet. The setup check shows what is missing.
      </p>
      <div className="mt-4 flex gap-3">
        <a href="/setup" className="rounded-lg bg-accent px-4 py-2 font-semibold text-bg">Open setup check</a>
        <button onClick={reset} className="rounded-lg border border-line px-4 py-2">Try again</button>
      </div>
    </div>
  );
}
