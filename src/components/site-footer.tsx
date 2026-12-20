import Link from "next/link";
import { PRICING_CHECKED_DATE } from "@/lib/catalog/models";
import { ENGINE_VERSION } from "@/lib/engine/analyze";

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-paper-2/60">
      <div className="container-page flex flex-col gap-8 py-10 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm">
          <p className="text-sm font-semibold tracking-[-0.01em]">TokenTrim</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            A free LLM cost analyzer. Describe your workload, see which levers
            you are missing, and share a sourced, reproducible report.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-2 text-sm">
          <Link href="/analyze" className="text-muted hover:text-ink">
            Cost analyzer
          </Link>
          <Link href="/#how-it-works" className="text-muted hover:text-ink">
            How it works
          </Link>
          <Link href="/#levers" className="text-muted hover:text-ink">
            The five levers
          </Link>
          <Link href="/#faq" className="text-muted hover:text-ink">
            FAQ
          </Link>
        </nav>
      </div>
      <div className="border-t border-line/70">
        <div className="container-page flex flex-col gap-1 py-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            Prices checked {PRICING_CHECKED_DATE} from official provider pages.
            Deterministic engine v{ENGINE_VERSION}.
          </p>
          <p>No login. No credit card. Estimates, not invoices.</p>
        </div>
      </div>
    </footer>
  );
}
