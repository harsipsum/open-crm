// Star Docs, the Star OS app that makes proposals, quotes and SOWs. A deal's
// sheet links to its from-deal page for the people the Gateway opens Star
// Docs for (server/features/stardocs/starDocsLink.ts). The CRM only links:
// Star Docs reads the deal itself, as that person, and writes nothing here.

/** The Gateway's id for the Star Docs app (`GET /api/me/apps`). */
export const STARDOCS_APP_ID = "stardocs";

/**
 * `STARDOCS_URL` as a base to link under: https only, no query, hash or
 * credentials, no trailing slash. Null for anything else, so a bad setting
 * hides the link instead of sending people somewhere unexpected.
 */
export function starDocsBase(value: string | null | undefined): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return null;
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

/** Star Docs' page that starts a proposal from `dealId`. */
export function starDocsProposalHref(base: string, dealId: string): string {
  const params = new URLSearchParams({ deal_id: dealId, kind: "proposal" });
  return `${base}/from-deal?${params.toString()}`;
}
