import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Logo } from "./logo";
import { buttonClass } from "./ui/button";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/85 backdrop-blur-md">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          <Link
            href="/#how-it-works"
            className="text-sm font-medium text-muted transition-colors hover:text-ink"
          >
            How it works
          </Link>
          <Link
            href="/#levers"
            className="text-sm font-medium text-muted transition-colors hover:text-ink"
          >
            The five levers
          </Link>
          <Link
            href="/#faq"
            className="text-sm font-medium text-muted transition-colors hover:text-ink"
          >
            FAQ
          </Link>
        </nav>
        <Link href="/analyze" className={buttonClass("dark", "sm")}>
          Analyze my bill
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </header>
  );
}
