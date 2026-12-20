import Link from "next/link";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <rect x="7" y="9" width="18" height="3" rx="1.5" fill="#8CF0C7" />
      <rect x="7" y="14.5" width="13" height="3" rx="1.5" fill="#8CF0C7" />
      <rect x="7" y="20" width="7" height="3" rx="1.5" fill="#8CF0C7" />
    </svg>
  );
}

export function Logo({ tone = "dark" }: { tone?: "dark" | "light" }) {
  return (
    <Link
      href="/"
      className="inline-flex items-center gap-2.5 rounded-lg text-ink focus-visible:outline-brand"
      aria-label="TokenTrim home"
    >
      <LogoMark
        className={tone === "light" ? "h-8 w-8 text-mint" : "h-8 w-8 text-ink"}
      />
      <span
        className={
          tone === "light"
            ? "text-[19px] font-semibold tracking-[-0.03em] text-white"
            : "text-[19px] font-semibold tracking-[-0.03em] text-ink"
        }
      >
        Token<span className={tone === "light" ? "text-mint" : "text-brand"}>Trim</span>
      </span>
    </Link>
  );
}
