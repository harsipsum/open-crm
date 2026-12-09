// Vistar names its deals "Company - New|Renewal|Upsell - Product" (Asana,
// Freshservice, Freshdesk, CT for ClearTax, Lark; read 9 Dec 2026 from the
// live deals). Star Docs infers what a bare deal sells from it.

const DEAL_TYPES = /^(new|renewal|upsell)$/i;
const SEPARATOR = /\s+[-–—]\s+/;
const PRODUCT_SPLIT = /\s*(?:,|\+|&|\/|\band\b)\s*/i;
const ALIASES: Record<string, string> = { ct: "ClearTax" };

/** The products named after the deal type; empty when the name doesn't follow the pattern. */
export function productsFromDealName(name: string): string[] {
  const parts = name.trim().split(SEPARATOR);
  let typeAt = -1;
  for (let index = 1; index < parts.length - 1; index += 1) {
    if (DEAL_TYPES.test(parts[index] ?? "")) typeAt = index;
  }
  if (typeAt < 0) return [];
  return parts
    .slice(typeAt + 1)
    .join(" - ")
    .split(PRODUCT_SPLIT)
    .map((product) => product.trim())
    .filter((product) => product.length > 0)
    .map((product) => ALIASES[product.toLowerCase()] ?? product);
}
