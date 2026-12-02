import type { deal } from "@/db/schema";
import { blankToNull } from "@/server/features/records/recordRules";
import {
  UTM_KEYS,
  type UpdateDealInput,
  type UtmKey,
} from "@/types/schemas/deals";

// Where a deal came from, as whatever created it was told: its offer or
// campaign track, the UTM tags of the link that brought it and the payment
// reference behind it. Plain columns on the deal, one per UTM tag as
// tracked_visitor keeps them, so the list filters on each with an index-backed
// equality and no JSON parsing.

/** The deal column each UTM tag is kept in, by its utm_ name. */
export const UTM_COLUMNS = {
  source: "utmSource",
  medium: "utmMedium",
  campaign: "utmCampaign",
  content: "utmContent",
  term: "utmTerm",
} as const satisfies Record<UtmKey, keyof typeof deal.$inferSelect>;

type AttributionColumns = Partial<
  Record<"track" | "paymentRef" | (typeof UTM_COLUMNS)[UtmKey], string | null>
>;

/**
 * The attribution columns an input writes: one left out stays as it is,
 * null or blank clears it. `utm: null` clears every tag.
 */
export function attributionColumns(
  input: Pick<UpdateDealInput, "track" | "utm" | "paymentRef">,
): AttributionColumns {
  const columns: AttributionColumns = {};
  if (input.track !== undefined) columns.track = input.track;
  if (input.paymentRef !== undefined) {
    columns.paymentRef =
      input.paymentRef === null ? null : blankToNull(input.paymentRef);
  }
  if (input.utm !== undefined) {
    for (const key of UTM_KEYS) {
      const value = input.utm === null ? null : input.utm[key];
      if (value !== undefined) {
        columns[UTM_COLUMNS[key]] = value === null ? null : blankToNull(value);
      }
    }
  }
  return columns;
}
