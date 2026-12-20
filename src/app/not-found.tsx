import Link from "next/link";
import { ArrowUpRight, Link2Off } from "lucide-react";

export default function NotFound() {
  return (
    <section className="container-page py-20 sm:py-28">
      <div className="mx-auto max-w-xl rounded-2xl border border-line bg-white p-8 text-center sm:p-10">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-paper-2 text-ink">
          <Link2Off className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-brand">
          404 · Report not found
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
          That report link doesn’t exist.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          It may have been mistyped, or the report was never finished saving.
          You can run the same workload again in under a minute — no login, no
          credit card.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/analyze"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
          >
            Analyze my LLM bill
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/"
            className="rounded-lg px-2 py-1 text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Back to home
          </Link>
        </div>
      </div>
    </section>
  );
}
