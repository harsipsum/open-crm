import { z } from "zod";
import type { DealListRow } from "@/server/features/deals/services/DealService";
import {
  type DealListInput,
  UTM_KEYS,
  createDealSchema,
  dealListSchema,
} from "@/types/schemas/deals";

// Where a deal came from (its track, UTM tags and payment reference) as the
// deal tools take and show it. The UTM tags travel as one object without the
// utm_ prefix; the deal keeps one column each.

const utmDescription =
  "The UTM tags of the link, booking or form that brought it, without the utm_ prefix: source, medium, campaign, content, term.";

/** What create_deal and update_deal take. */
export const input = {
  track: createDealSchema.shape.track.describe(
    "The offer or campaign track it belongs to, a short slug like t1uae; stored lowercase.",
  ),
  utm: createDealSchema.shape.utm.describe(
    `${utmDescription} On an update a tag left out stays; null or "" clears it, and utm: null clears them all.`,
  ),
  paymentRef: createDealSchema.shape.paymentRef.describe(
    "The payment provider's reference for the money behind it, like a payment link or intent id.",
  ),
};

/** What list_deals filters on, each an exact match. */
export const filters = {
  track: dealListSchema.shape.track.describe(
    "Only deals on this track, like t1uae.",
  ),
  utm: dealListSchema.shape.utm.describe(
    "Only deals with these UTM tags, each matched exactly: source, medium, campaign, content, term.",
  ),
  paymentRef: dealListSchema.shape.paymentRef.describe(
    "Only the deals with this payment reference.",
  ),
};

/** What list_deals and get_deal show. */
const output = {
  track: z.string().nullable(),
  utm: z
    .object({
      source: z.string().nullable(),
      medium: z.string().nullable(),
      campaign: z.string().nullable(),
      content: z.string().nullable(),
      term: z.string().nullable(),
    })
    .nullable()
    .describe(
      "The UTM tags of the link that brought it; null when it has none.",
    ),
  paymentRef: z.string().nullable(),
};

type AttributionRow = Pick<
  DealListRow,
  | "track"
  | "utmSource"
  | "utmMedium"
  | "utmCampaign"
  | "utmContent"
  | "utmTerm"
  | "paymentRef"
>;

/** A deal's attribution columns as the tools show them. */
function shown(row: AttributionRow) {
  const utm = {
    source: row.utmSource,
    medium: row.utmMedium,
    campaign: row.utmCampaign,
    content: row.utmContent,
    term: row.utmTerm,
  };
  return {
    track: row.track,
    utm: UTM_KEYS.some((key) => utm[key] !== null) ? utm : null,
    paymentRef: row.paymentRef,
  };
}

/** The list_deals filters as the deal list takes them. */
export function query(
  given: Partial<Pick<DealListInput, "track" | "utm" | "paymentRef">>,
) {
  return { track: given.track, utm: given.utm, paymentRef: given.paymentRef };
}

/** A deal tool's output, with where the deal came from. */
export function withOutput<Shape extends z.ZodRawShape>(shape: Shape) {
  return z.object({ ...shape, ...output });
}

/** A deal row with its attribution as the tools show it. */
export function withShown<Row extends AttributionRow>(row: Row) {
  return { ...row, ...shown(row) };
}
