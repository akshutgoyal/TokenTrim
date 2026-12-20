import type { Metadata } from "next";
import { Check } from "lucide-react";
import { WorkloadApp } from "@/components/analyze/workload-app";

export const metadata: Metadata = {
  title: "Analyze your LLM bill",
  description:
    "Describe your LLM workload in plain English or enter the numbers. Get a sourced, line-by-line savings report in under a minute.",
  alternates: { canonical: "/analyze" },
};

export default function AnalyzePage() {
  return (
    <>
      <section className="border-b border-line bg-white">
        <div className="bg-grid-light">
          <div className="container-page py-10 sm:py-12">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
              Free LLM cost analyzer
            </p>
            <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
              What should your LLM bill be?
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">
              Describe your workload in plain English or enter the numbers
              yourself. You review every field before any math runs, and the
              report is yours to share — no login, no credit card.
            </p>
            <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
              {[
                "Works with AI switched off",
                "Draft survives page reloads",
                "Sourced prices, deterministic engine",
              ].map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <div className="container-page py-10 sm:py-12">
        <WorkloadApp />
      </div>
    </>
  );
}
