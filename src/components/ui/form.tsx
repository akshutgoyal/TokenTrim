import clsx from "clsx";
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";

export const inputClass =
  "h-11 w-full rounded-xl border border-line bg-white px-3.5 text-[15px] text-ink placeholder:text-muted/60 transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 aria-[invalid=true]:border-danger aria-[invalid=true]:ring-danger/15";

export const selectClass = inputClass + " pr-9";

export function InferredBadge({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        "ml-1.5 inline-flex translate-y-[-1px] items-center rounded-full border border-amber/25 bg-amber-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-amber",
        className,
      )}
      title="Estimated by AI intake. Edit the value to confirm it."
    >
      Inferred
    </span>
  );
}

interface FieldShellProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  inferred?: boolean;
  className?: string;
  children: ReactNode;
}

export function FieldShell({
  id,
  label,
  hint,
  error,
  optional,
  inferred,
  className,
  children,
}: FieldShellProps) {
  return (
    <div className={clsx("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
        {optional ? (
          <span className="ml-1.5 text-xs font-normal text-muted">(optional)</span>
        ) : null}
        {inferred ? <InferredBadge /> : null}
      </label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className"> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  inferred?: boolean;
  className?: string;
}

export function TextField({
  id,
  label,
  hint,
  error,
  optional,
  inferred,
  className,
  ...rest
}: TextFieldProps) {
  const describedBy =
    [hint && !error ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      optional={optional}
      inferred={inferred}
      className={className}
    >
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={inputClass}
        {...rest}
      />
    </FieldShell>
  );
}

interface SelectFieldProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id" | "className"> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  inferred?: boolean;
  className?: string;
  children: ReactNode;
}

export function SelectField({
  id,
  label,
  hint,
  error,
  optional,
  inferred,
  className,
  children,
  ...rest
}: SelectFieldProps) {
  const describedBy =
    [hint && !error ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      optional={optional}
      inferred={inferred}
      className={className}
    >
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={selectClass}
        {...rest}
      >
        {children}
      </select>
    </FieldShell>
  );
}
