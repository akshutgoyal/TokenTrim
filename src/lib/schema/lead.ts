import { z } from "zod";
import { LEAD_INTENTS, SPEND_BANDS } from "../api";

/** Request body for POST /api/leads. Length caps double as abuse protection. */
export const leadRequestSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Email address is too long.")
    .pipe(z.email("Enter a valid email address.")),
  company: z.string().trim().max(120).optional(),
  role: z.string().trim().max(120).optional(),
  spendBand: z.enum(SPEND_BANDS).optional(),
  intent: z.enum(LEAD_INTENTS),
  reportSlug: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{10,24}$/, "Invalid report slug.")
    .optional(),
  /** Honeypot field: humans leave it empty. */
  website: z.string().max(200).optional(),
});

export type LeadRequestInput = z.input<typeof leadRequestSchema>;
export type LeadRequestParsed = z.output<typeof leadRequestSchema>;
