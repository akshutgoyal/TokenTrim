"use client";

import { useState, type ChangeEvent } from "react";
import clsx from "clsx";
import { Plus, Trash2, WandSparkles } from "lucide-react";
import {
  PRICING_CHECKED_DATE,
  getModel,
  modelsByProvider,
} from "@/lib/catalog/models";
import {
  MODEL_CLASS_LABELS,
  PROVIDERS,
  PROVIDER_LABELS,
  QUALITY_REQUIREMENT_LABELS,
  QUALITY_REQUIREMENTS,
  TASK_TYPE_LABELS,
  TASK_TYPES,
  isEligibleForRequirement,
  type Provider,
  type QualityRequirement,
  type TaskType,
} from "@/lib/catalog/types";
import type { InferableField } from "@/lib/schema/intake";
import {
  defaultModelIdForProvider,
  useWorkloadStore,
  type EditableLine,
} from "@/lib/store/workload-store";
import { MAX_REQUESTS_PER_MONTH, MAX_TOKENS_PER_REQUEST } from "@/lib/schema/workload";
import { buttonClass } from "@/components/ui/button";
import { SelectField, TextField, InferredBadge } from "@/components/ui/form";
import { formatUsd } from "@/lib/format";

const PERCENT_PATTERN = /^\d{0,3}(\.\d{0,2})?$/;

function shareToPercentString(share: number): string {
  const pct = Math.round(Math.min(1, Math.max(0, share)) * 10000) / 100;
  return String(pct);
}

interface PercentFieldProps {
  id: string;
  label: string;
  value: number;
  inferred?: boolean;
  error?: string;
  hint?: string;
  onChange: (share: number) => void;
}

/** Percentage input backed by a 0..1 share, tolerant of partial typing. */
function PercentField({
  id,
  label,
  value,
  inferred,
  error,
  hint,
  onChange,
}: PercentFieldProps) {
  const [draft, setDraft] = useState(() => shareToPercentString(value));
  const [lastValue, setLastValue] = useState(value);

  // Adjust local draft when the external share changes (e.g. AI intake or reset).
  if (value !== lastValue) {
    setLastValue(value);
    setDraft(shareToPercentString(value));
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const raw = event.target.value.replace(/%/g, "").trim();
    if (raw === "") {
      setDraft("");
      onChange(0);
      return;
    }
    if (!PERCENT_PATTERN.test(raw)) return;
    setDraft(raw);
    const numeric = Number(raw);
    if (Number.isFinite(numeric)) {
      onChange(Math.min(100, Math.max(0, numeric)) / 100);
    }
  }

  return (
    <TextField
      id={id}
      label={label}
      value={draft}
      onChange={handleChange}
      onBlur={() => setDraft(shareToPercentString(value))}
      inputMode="decimal"
      autoComplete="off"
      placeholder="0"
      inferred={inferred}
      error={error}
      hint={hint}
    />
  );
}

function sanitizeInteger(raw: string, max: number): number {
  const digits = raw.replace(/[^\d]/g, "").slice(0, 12);
  if (digits === "") return 0;
  return Math.min(max, Number(digits));
}

interface IntegerFieldProps {
  id: string;
  label: string;
  value: number;
  max: number;
  inferred?: boolean;
  error?: string;
  placeholder?: string;
  onChange: (value: number) => void;
}

function IntegerField({
  id,
  label,
  value,
  max,
  inferred,
  error,
  placeholder,
  onChange,
}: IntegerFieldProps) {
  return (
    <TextField
      id={id}
      label={label}
      value={value === 0 ? "" : String(value)}
      onChange={(event) => onChange(sanitizeInteger(event.target.value, max))}
      inputMode="numeric"
      autoComplete="off"
      placeholder={placeholder}
      inferred={inferred}
      error={error}
    />
  );
}

interface LineCardProps {
  line: EditableLine;
  index: number;
  canRemove: boolean;
  fieldErrors: Record<string, string>;
}

function LineCard({ line, index, canRemove, fieldErrors }: LineCardProps) {
  const updateLine = useWorkloadStore((s) => s.updateLine);
  const removeLine = useWorkloadStore((s) => s.removeLine);

  const fid = (field: string) => `${line.id}-${field}`;
  const err = (field: string) => fieldErrors[`${line.id}.${field}`];
  const inferred = (field: InferableField) =>
    line.inferredFields?.includes(field) ?? false;

  const model = getModel(line.modelId);
  const providerModels = modelsByProvider()[line.provider];
  const eligible = isEligibleForRequirement(
    model,
    line.taskType,
    line.qualityRequirement,
  );
  const tier = model.taskTiers[line.taskType];
  const price = model.pricing;

  const modelSummary = `${MODEL_CLASS_LABELS[model.modelClass]} · rated ${tier} for ${TASK_TYPE_LABELS[
    line.taskType
  ].toLowerCase()} · ${formatUsd(price.inputPerM, { decimals: 2 })} in / ${formatUsd(
    price.outputPerM,
    { decimals: 2 },
  )} out per 1M · ${
    price.cachingSupported
      ? `cache read ${formatUsd(price.cachedInputPerM, {
          decimals: price.cachedInputPerM < 0.1 ? 3 : 2,
        })}`
      : "no cache pricing"
  } · ${
    price.batchSupported
      ? `batch ${formatUsd(price.batchInputPerM, {
          decimals: price.batchInputPerM < 0.1 ? 3 : 2,
        })} in`
      : "no batch discount"
  }`;

  const inferredCount = line.inferredFields?.length ?? 0;

  return (
    <article
      aria-labelledby={`${line.id}-heading`}
      className="rounded-2xl border border-line bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3
            id={`${line.id}-heading`}
            className="text-base font-semibold tracking-[-0.01em]"
          >
            Line {index + 1}
          </h3>
          {line.label ? (
            <span className="rounded-full bg-paper-2 px-2.5 py-0.5 text-xs font-medium text-ink">
              {line.label}
            </span>
          ) : null}
          {inferredCount > 0 ? (
            <span className="rounded-full border border-amber/25 bg-amber-soft px-2.5 py-0.5 text-xs font-medium text-amber">
              {inferredCount} inferred value{inferredCount === 1 ? "" : "s"} to confirm
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => removeLine(line.id)}
          disabled={!canRemove}
          aria-label={`Remove line ${index + 1}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Remove
        </button>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
        <SelectField
          id={fid("provider")}
          label="Current provider"
          value={line.provider}
          inferred={inferred("provider")}
          error={err("provider")}
          onChange={(event) => {
            const provider = event.target.value as Provider;
            updateLine(line.id, {
              provider,
              modelId: defaultModelIdForProvider(provider),
            });
          }}
          className="lg:col-span-4"
        >
          {PROVIDERS.map((provider) => (
            <option key={provider} value={provider}>
              {PROVIDER_LABELS[provider]}
            </option>
          ))}
        </SelectField>

        <SelectField
          id={fid("modelId")}
          label="Current model"
          value={line.modelId}
          inferred={inferred("modelId")}
          error={err("modelId")}
          onChange={(event) =>
            updateLine(line.id, { modelId: event.target.value })
          }
          className="lg:col-span-8"
        >
          {providerModels.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name} — {MODEL_CLASS_LABELS[option.modelClass]}
            </option>
          ))}
        </SelectField>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-muted">
        <span className="font-medium text-ink/80">{model.name}:</span> {modelSummary}
      </p>
      {!eligible ? (
        <p className="mt-2 rounded-lg border border-amber/25 bg-amber-soft px-3 py-2 text-xs leading-relaxed text-amber">
          This model is below your “{QUALITY_REQUIREMENT_LABELS[
            line.qualityRequirement
          ].toLowerCase()}” bar for {TASK_TYPE_LABELS[line.taskType].toLowerCase()}.
          The report will recommend the cheapest qualifying model instead, which may
          cost more than you pay today.
        </p>
      ) : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
        <SelectField
          id={fid("taskType")}
          label="Task type"
          value={line.taskType}
          inferred={inferred("taskType")}
          error={err("taskType")}
          onChange={(event) =>
            updateLine(line.id, { taskType: event.target.value as TaskType })
          }
          className="lg:col-span-4"
        >
          {TASK_TYPES.map((task) => (
            <option key={task} value={task}>
              {TASK_TYPE_LABELS[task]}
            </option>
          ))}
        </SelectField>

        <SelectField
          id={fid("qualityRequirement")}
          label="Quality requirement"
          value={line.qualityRequirement}
          inferred={inferred("qualityRequirement")}
          error={err("qualityRequirement")}
          onChange={(event) =>
            updateLine(line.id, {
              qualityRequirement: event.target.value as QualityRequirement,
            })
          }
          className="lg:col-span-4"
        >
          {QUALITY_REQUIREMENTS.map((requirement) => (
            <option key={requirement} value={requirement}>
              {QUALITY_REQUIREMENT_LABELS[requirement]}
            </option>
          ))}
        </SelectField>

        <TextField
          id={fid("label")}
          label="Line name"
          optional
          value={line.label ?? ""}
          maxLength={80}
          placeholder="e.g. Support chat"
          autoComplete="off"
          onChange={(event) =>
            updateLine(line.id, { label: event.target.value })
          }
          className="lg:col-span-4"
        />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <IntegerField
          id={fid("requestsPerMonth")}
          label="Requests / month"
          value={line.requestsPerMonth}
          max={MAX_REQUESTS_PER_MONTH}
          inferred={inferred("requestsPerMonth")}
          error={err("requestsPerMonth")}
          placeholder="e.g. 40000"
          onChange={(value) =>
            updateLine(line.id, { requestsPerMonth: value })
          }
        />
        <IntegerField
          id={fid("inputTokensPerRequest")}
          label="Input tokens / request"
          value={line.inputTokensPerRequest}
          max={MAX_TOKENS_PER_REQUEST}
          inferred={inferred("inputTokensPerRequest")}
          error={err("inputTokensPerRequest")}
          placeholder="e.g. 1500"
          onChange={(value) =>
            updateLine(line.id, { inputTokensPerRequest: value })
          }
        />
        <IntegerField
          id={fid("outputTokensPerRequest")}
          label="Output tokens / request"
          value={line.outputTokensPerRequest}
          max={MAX_TOKENS_PER_REQUEST}
          inferred={inferred("outputTokensPerRequest")}
          error={err("outputTokensPerRequest")}
          placeholder="e.g. 400"
          onChange={(value) =>
            updateLine(line.id, { outputTokensPerRequest: value })
          }
        />
        <PercentField
          id={fid("repeatedPrefixShare")}
          label="Repeated prefix %"
          value={line.repeatedPrefixShare}
          inferred={inferred("repeatedPrefixShare")}
          error={err("repeatedPrefixShare")}
          hint="Share of input that repeats every call (system prompt, shared context)."
          onChange={(value) =>
            updateLine(line.id, { repeatedPrefixShare: value })
          }
        />
        <PercentField
          id={fid("batchEligibleShare")}
          label="Batch-eligible %"
          value={line.batchEligibleShare}
          inferred={inferred("batchEligibleShare")}
          error={err("batchEligibleShare")}
          hint="Share of requests that can wait up to 24 hours."
          onChange={(value) =>
            updateLine(line.id, { batchEligibleShare: value })
          }
        />
      </div>

      {line.assumptions && line.assumptions.length > 0 ? (
        <div className="mt-4 rounded-xl border border-amber/20 bg-amber-soft/60 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber">
            AI assumptions for this line
            <InferredBadge className="ml-0 hidden sm:inline-flex" />
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink/80">
            {line.assumptions.map((assumption, i) => (
              <li key={`${line.id}-assumption-${i}`}>{assumption}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}

export function WorkloadEditor() {
  const lines = useWorkloadStore((s) => s.lines);
  const fieldErrors = useWorkloadStore((s) => s.fieldErrors);
  const intakeMeta = useWorkloadStore((s) => s.intakeMeta);
  const addLine = useWorkloadStore((s) => s.addLine);
  const loadExample = useWorkloadStore((s) => s.loadExample);
  const [exampleLoaded, setExampleLoaded] = useState(false);

  function handleLoadExample() {
    loadExample();
    setExampleLoaded(true);
  }

  return (
    <section
      id="manual-form"
      tabIndex={-1}
      aria-labelledby="manual-heading"
      className="scroll-mt-24 focus:outline-none"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
            Workload lines
          </p>
          <h2
            id="manual-heading"
            className="mt-2 text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
          >
            Review and edit your workload
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Add one line per model and task. Edit any field freely — values
            marked <span className="font-semibold text-amber">Inferred</span>{" "}
            were estimated by the AI intake and become confirmed as soon as you
            change them.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5">
            <span className="num font-semibold text-ink">{lines.length}</span>
            {lines.length === 1 ? "line" : "lines"}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5">
            Prices checked {PRICING_CHECKED_DATE}
          </span>
          <button
            type="button"
            onClick={handleLoadExample}
            className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-dark transition-colors hover:border-brand/60"
          >
            <WandSparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Load example numbers
          </button>
        </div>
      </div>

      {exampleLoaded ? (
        <p role="status" className="mt-3 text-xs font-medium leading-relaxed text-brand-dark">
          Example workload loaded — 40k support chats and 200k nightly ticket
          tags. Edit anything, then calculate.
        </p>
      ) : null}

      {intakeMeta?.summary || (intakeMeta && lines.some((l) => (l.inferredFields?.length ?? 0) > 0)) ? (
        <div className="mt-6 rounded-2xl border border-brand/20 bg-brand-soft/60 p-4 text-sm leading-relaxed text-ink sm:px-5">
          {intakeMeta.summary ? (
            <p>
              <span className="font-semibold">AI summary:</span> {intakeMeta.summary}
            </p>
          ) : null}
          <p className={clsx("text-xs text-muted", intakeMeta.summary && "mt-1.5")}>
            Extraction{" "}
            {intakeMeta.model ? (
              <>
                by <span className="font-mono">{intakeMeta.model}</span>{" "}
              </>
            ) : null}
            — nothing below has been priced yet. Check the flagged values first.
          </p>
        </div>
      ) : null}

      <div className="mt-6 space-y-4">
        {lines.map((line, index) => (
          <LineCard
            key={line.id}
            line={line}
            index={index}
            canRemove={lines.length > 1}
            fieldErrors={fieldErrors}
          />
        ))}
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={addLine}
          disabled={lines.length >= 25}
          className={buttonClass("secondary", "md", "self-start sm:self-auto")}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add another line
        </button>
        <p className="text-xs text-muted">
          Up to 25 lines — one for each model and task you pay for.
        </p>
      </div>
    </section>
  );
}
