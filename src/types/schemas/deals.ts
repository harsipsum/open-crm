import { z } from "zod";
import { DEAL_STAGES } from "@/shared/crm-enums";
import { currencyCodeSchema } from "@/types/schemas/currency";
import { fieldValuesSchema } from "@/types/schemas/fields";
import {
  SORT_DIRECTIONS,
  bulkIdsSchema,
  listInputSchema,
} from "@/types/schemas/records";

export const DEAL_SORTS = [
  "name",
  "company",
  "stage",
  "amount",
  "owner",
  "expectedCloseDate",
  "lastActivity",
  "createdAt",
  "archivedAt",
] as const;
export type DealSort = (typeof DEAL_SORTS)[number];

/** The list's status tabs: every deal, the pipeline, or the outcomes. */
export const DEAL_STATUSES = ["all", "open", "closed"] as const;

/** When a deal is expected to close, relative to today (UTC). */
export const CLOSING_WINDOWS = [
  "overdue",
  "this-month",
  "next-month",
  "later",
  "none",
] as const;
export type ClosingWindow = (typeof CLOSING_WINDOWS)[number];

export const DEAL_NAME_MAX = 200;

/** The largest amount a deal records: what the CRM's Decimal(14, 2) held. */
export const MAX_DEAL_AMOUNT = 999_999_999_999.99;

// Where a deal came from, as whatever creates it is told: the site, a
// campaign link, a booking or a payment. Free text the CRM stores and
// filters by, never checks against a list.
const NO_CONTROL = /^[^\p{Cc}]*$/u;

/** The offer or campaign track a deal belongs to: a short slug, like t1uae. */
const dealTrackSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(60, "A track is at most 60 characters.")
  .regex(
    /^[a-z0-9][a-z0-9_.:-]*$/,
    "A track is a short slug of letters, digits and - _ . :, like t1uae.",
  );

/** A UTM tag's value as the link carried it. */
const utmValue = z
  .string()
  .trim()
  .max(200, "A UTM value is at most 200 characters.")
  .regex(NO_CONTROL, "A UTM value is one line of text.");

/** The payment provider's reference for the money behind a deal. */
const dealPaymentRefSchema = z
  .string()
  .trim()
  .min(1, "A payment reference can't be empty; null clears it.")
  .max(200, "A payment reference is at most 200 characters.")
  .regex(NO_CONTROL, "A payment reference is one line of text.");

export const UTM_KEYS = [
  "source",
  "medium",
  "campaign",
  "content",
  "term",
] as const;
export type UtmKey = (typeof UTM_KEYS)[number];

/** The UTM tags written with a deal: a key left out stays as it is, null or blank clears it. */
const dealUtmSchema = z
  .object({
    source: utmValue.nullable().optional(),
    medium: utmValue.nullable().optional(),
    campaign: utmValue.nullable().optional(),
    content: utmValue.nullable().optional(),
    term: utmValue.nullable().optional(),
  })
  .strict();

/** The list's attribution filters, each an exact match. */
const attributionFilters = {
  track: dealTrackSchema.optional(),
  utm: z
    .object({
      source: utmValue.min(1).optional(),
      medium: utmValue.min(1).optional(),
      campaign: utmValue.min(1).optional(),
      content: utmValue.min(1).optional(),
      term: utmValue.min(1).optional(),
    })
    .strict()
    .optional(),
  paymentRef: dealPaymentRefSchema.optional(),
};

/** The deals list: newest first unless a column says otherwise. */
export const dealListSchema = listInputSchema.extend({
  sort: z.enum(DEAL_SORTS).default("createdAt"),
  dir: z.enum(SORT_DIRECTIONS).default("desc"),
  status: z.enum(DEAL_STATUSES).default("all"),
  stage: z.array(z.enum(DEAL_STAGES)).max(DEAL_STAGES.length).default([]),
  closing: z
    .array(z.enum(CLOSING_WINDOWS))
    .max(CLOSING_WINDOWS.length)
    .default([]),
  ...attributionFilters,
});

export type DealListInput = z.infer<typeof dealListSchema>;

/** In the deal's currency; rounded to its minor unit when it's written. */
const amount = z
  .number()
  .min(0, "An amount can't be negative.")
  .max(MAX_DEAL_AMOUNT, "That amount is too large to record.");

/** A calendar day; stored as that day's UTC midnight. */
const closeDate = z.iso.date({
  error: "A close date is a day, like 2027-03-31.",
});

export const createDealSchema = z.object({
  name: z.string().trim().min(1, "A deal needs a name.").max(DEAL_NAME_MAX),
  companyId: z.string().min(1, "A deal belongs to a company."),
  ownerId: z.string().min(1, "A deal needs an owner."),
  /** A new deal is open unless it says otherwise. */
  stage: z.enum(DEAL_STAGES).optional(),
  amount: amount.nullable().optional(),
  /** Omitted: the workspace's reporting currency. */
  currency: currencyCodeSchema.optional(),
  expectedCloseDate: closeDate.nullable().optional(),
  track: dealTrackSchema.nullable().optional(),
  utm: dealUtmSchema.nullable().optional(),
  paymentRef: dealPaymentRefSchema.nullable().optional(),
  /** Custom field values by key, written with the record. */
  fields: fieldValuesSchema.optional(),
});

export type CreateDealInput = z.infer<typeof createDealSchema>;

/** Only the fields given change; null clears the ones that may be empty. */
export const updateDealSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(DEAL_NAME_MAX).optional(),
  description: z.string().max(5000).nullable().optional(),
  companyId: z.string().min(1).optional(),
  ownerId: z.string().min(1).optional(),
  amount: amount.nullable().optional(),
  currency: currencyCodeSchema.optional(),
  expectedCloseDate: closeDate.nullable().optional(),
  track: dealTrackSchema.nullable().optional(),
  /** Null clears every UTM tag. */
  utm: dealUtmSchema.nullable().optional(),
  paymentRef: dealPaymentRefSchema.nullable().optional(),
  /** Custom field values by key, written with the record. */
  fields: fieldValuesSchema.optional(),
});

export type UpdateDealInput = z.infer<typeof updateDealSchema>;

const closedReason = z.string().trim().max(2000).optional();

export const setDealStageSchema = z.object({
  id: z.string().min(1),
  stage: z.enum(DEAL_STAGES),
  /** Why it was lost, or why it isn't a fit: required for those stages. */
  closedReason,
});

export type SetDealStageInput = z.infer<typeof setDealStageSchema>;

export const bulkDealStageSchema = bulkIdsSchema.extend({
  stage: z.enum(DEAL_STAGES),
  closedReason,
});

export const bulkDealOwnerSchema = bulkIdsSchema.extend({
  ownerId: z.string().min(1, "A deal needs an owner."),
});

/** What a person does on a deal: "Champion", "Economic buyer". */
const contactRole = z
  .string()
  .trim()
  .max(80, "That role is too long.")
  .nullable();

export const dealContactOptionsSchema = z.object({
  dealId: z.string().min(1),
});

export const attachDealContactSchema = z.object({
  dealId: z.string().min(1),
  contactId: z.string().min(1, "Choose somebody to bring onto the deal."),
  role: contactRole.optional(),
});

export type AttachDealContactInput = z.infer<typeof attachDealContactSchema>;

export const detachDealContactSchema = z.object({
  dealId: z.string().min(1),
  contactId: z.string().min(1),
});

export const dealContactRoleSchema = z.object({
  dealId: z.string().min(1),
  contactId: z.string().min(1),
  role: contactRole,
});
