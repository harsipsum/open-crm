import { IDENTITY_HEADER } from "@every-app/sdk/internal";
import type { EveryAppUser } from "@every-app/sdk/server";
import { z } from "zod";
import { resolveAccess, runWithAccess } from "@/server/features/access/access";
import { VisDealService } from "@/server/features/vis/services/VisDealService";
import { asAppError } from "@/server/lib/errors";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import pilotClient from "./pilot-client.js?raw";

// The Star Docs pilot inside the deal sheet: a "Create proposal" button, a
// Documents tab, and the build in between (decisions 4, 5 and 8 of the
// pilot's plan).
//
// - Gated on the server, for each request: only when the gateway's
//   GET /api/me/apps, asked as the signed-in person, answers 200 with an app
//   whose id is `stardocs`. Anything else (another status, a body that
//   doesn't parse, a timeout, a missing GATEWAY binding) is "no".
// - Nothing of it reaches anyone else: the pilot's script is a separate file
//   served from /stardocs-pilot/app.js to gated people only, and its tag is
//   added to the HTML only for them (injectPilotScript). The app's own bundle
//   is untouched, so everyone else gets the same HTML and JavaScript as
//   before, and the page makes no extra request.
// - Every route under /stardocs-pilot/ checks the gate again, reads the deal
//   as the person (their Access, so a deal they can't see is a 404), and
//   writes nothing to the CRM's database (decision 8). Star Docs is called
//   over the STARDOCS binding with the person's signed identity forwarded.

export const STARDOCS_PILOT_PREFIX = "/stardocs-pilot/";

/** The document kinds the picker offers; Star Docs picks the template. */
const STARDOCS_KINDS = ["proposal", "renewal", "quote", "sow"] as const;

const GATE_TIMEOUT_MS = 1500;
const STARDOCS_TIMEOUT_MS = 25_000;

interface Binding {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

function isBinding(value: unknown): value is Binding {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "fetch") === "function"
  );
}

/** A service binding, or null where the deploy has none (tolerated). */
function bindingOf(env: unknown, name: "GATEWAY" | "STARDOCS"): Binding | null {
  if (typeof env !== "object" || env === null) return null;
  const value: unknown = Reflect.get(env, name);
  return isBinding(value) ? value : null;
}

async function gatewayOrigin(): Promise<URL | null> {
  const value = await getOptionalEnvValue("GATEWAY_URL");
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

const meAppsSchema = z.object({
  apps: z.array(z.object({ id: z.string() }).passthrough()),
});

/**
 * Whether the signed-in person has Star Docs, as the gateway says. Fails
 * closed: false on every error.
 */
export async function pilotGate(env: unknown, request: Request) {
  try {
    const gateway = bindingOf(env, "GATEWAY");
    const origin = await gatewayOrigin();
    const identity = request.headers.get(IDENTITY_HEADER);
    if (!gateway || !origin || !identity) return false;
    const response = await gateway.fetch(
      new Request(new URL("/api/me/apps", origin), {
        headers: { [IDENTITY_HEADER]: identity, accept: "application/json" },
        signal: AbortSignal.timeout(GATE_TIMEOUT_MS),
      }),
    );
    if (response.status !== 200) return false;
    const body = meAppsSchema.safeParse(await response.json());
    return body.success && body.data.apps.some((app) => app.id === "stardocs");
  } catch {
    return false;
  }
}

/** The script tag gated pages carry, under the page's own CSP nonce. */
export function pilotScriptTag(nonce: string) {
  return `<script type="module" src="${STARDOCS_PILOT_PREFIX}app.js" nonce="${nonce}"></script>`;
}

/**
 * Adds the pilot's script tag before `</body>`. Only ever called for a
 * gated person's HTML; everyone else's response is never read here.
 */
export async function injectPilotScript(
  response: Response,
  nonce: string,
): Promise<Response> {
  const html = await response.text();
  const at = html.lastIndexOf("</body>");
  const tag = pilotScriptTag(nonce);
  const body =
    at === -1 ? html + tag : `${html.slice(0, at)}${tag}${html.slice(at)}`;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
    },
  });
}

const notFound = () => json(404, { error: "Not found." });

/** The deal as the person sees it; throws NOT_FOUND when they can't. */
async function dealAsUser(user: EveryAppUser, dealId: string) {
  const access = await resolveAccess({
    userId: user.id,
    organizationId: user.orgId,
    role: user.orgRole,
  });
  return runWithAccess(access, () => VisDealService.view(user.orgId, dealId));
}

type DealView = Awaited<ReturnType<typeof dealAsUser>>;

/** What the button's hover card and the build's rail show. */
function dealContext(deal: DealView) {
  const primary = deal.contacts[0] ?? null;
  const lines = deal.order?.freshworksProducts?.length ?? 0;
  return {
    dealId: deal.dealId,
    name: deal.name,
    company: deal.company.name,
    primaryContact: primary ? primary.name || primary.email : null,
    owner: deal.owner.name || deal.owner.email,
    orderLines: lines > 0 ? lines : deal.products.length,
    amount: deal.amount,
    currency: deal.currency,
  };
}

/** Same-origin JSON only: a page elsewhere can't start a build. */
function sameOriginJson(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const contentType = request.headers.get("content-type") ?? "";
  return (
    contentType.startsWith("application/json") &&
    (site === null || site === "same-origin") &&
    (origin === null || origin === new URL(request.url).origin)
  );
}

/** A link Star Docs returned, kept only when it is https on the gateway's host or an app host under it. */
async function trustedLink(value: string | undefined): Promise<string | null> {
  if (!value) return null;
  const origin = await gatewayOrigin();
  if (!origin) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const gateway = origin.hostname.toLowerCase();
    if (url.protocol !== "https:") return null;
    if (host !== gateway && !host.endsWith(`.${gateway}`)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

const createSchema = z.object({
  deal_id: z.string().min(1).max(200),
  kind: z.enum(STARDOCS_KINDS),
});

const fromDealSchema = z.object({
  doc_id: z.string(),
  edit_url: z.string(),
  needs_order: z.boolean(),
  order_url: z.string().optional().nullable(),
});

const dealDocsSchema = z.object({
  docs: z.array(
    z.object({
      doc_id: z.string(),
      title: z.string(),
      version: z.union([z.string(), z.number()]).optional().nullable(),
      updated_at: z.string().optional().nullable(),
      edit_url: z.string(),
      pdf_url: z.string().optional().nullable(),
    }),
  ),
});

async function callStarDocs(
  env: unknown,
  request: Request,
  path: string,
  init: { method: "GET" | "POST"; body?: unknown },
): Promise<unknown> {
  const starDocs = bindingOf(env, "STARDOCS");
  const identity = request.headers.get(IDENTITY_HEADER);
  if (!starDocs || !identity) return null;
  const response = await starDocs.fetch(
    new Request(new URL(path, "https://stardocs.internal"), {
      method: init.method,
      headers: {
        [IDENTITY_HEADER]: identity,
        accept: "application/json",
        ...(init.body === undefined
          ? {}
          : { "content-type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(STARDOCS_TIMEOUT_MS),
    }),
  );
  if (!response.ok) return null;
  return response.json();
}

async function create(request: Request, env: unknown, user: EveryAppUser) {
  if (!sameOriginJson(request)) return json(403, { error: "Forbidden." });
  const input = createSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return json(422, { error: "deal_id and kind, please." });
  await dealAsUser(user, input.data.deal_id);
  const answer = fromDealSchema.safeParse(
    await callStarDocs(env, request, "/api/from-deal", {
      method: "POST",
      body: { deal_id: input.data.deal_id, kind: input.data.kind },
    }).catch(() => null),
  );
  if (!answer.success) {
    return json(502, { error: "Couldn't build the document." });
  }
  const url = answer.data.needs_order
    ? await trustedLink(answer.data.order_url ?? undefined)
    : await trustedLink(answer.data.edit_url);
  if (!url) return json(502, { error: "Couldn't build the document." });
  return json(200, { url, needsOrder: answer.data.needs_order });
}

async function docs(
  request: Request,
  env: unknown,
  user: EveryAppUser,
  dealId: string,
) {
  await dealAsUser(user, dealId);
  const answer = dealDocsSchema.safeParse(
    await callStarDocs(
      env,
      request,
      `/api/deal-docs?deal_id=${encodeURIComponent(dealId)}`,
      { method: "GET" },
    ).catch(() => null),
  );
  if (!answer.success) return json(502, { error: "Couldn't load documents." });
  const shown = [];
  for (const doc of answer.data.docs) {
    const openUrl = await trustedLink(doc.edit_url);
    if (!openUrl) continue;
    shown.push({
      title: doc.title,
      version: doc.version ?? null,
      updatedAt: doc.updated_at ?? null,
      openUrl,
      pdfUrl: await trustedLink(doc.pdf_url ?? undefined),
    });
  }
  return json(200, { docs: shown });
}

async function route(request: Request, env: unknown, user: EveryAppUser) {
  const url = new URL(request.url);
  const path = url.pathname.slice(STARDOCS_PILOT_PREFIX.length);
  if (!(await pilotGate(env, request))) return notFound();
  if (path === "app.js" && request.method === "GET") {
    return new Response(pilotClient, {
      headers: {
        "content-type": "text/javascript; charset=utf-8",
        "cache-control": "private, no-store",
      },
    });
  }
  const dealId = url.searchParams.get("deal_id") ?? "";
  if (path === "deal" && request.method === "GET" && dealId) {
    return json(200, {
      deal: dealContext(await dealAsUser(user, dealId)),
      kinds: STARDOCS_KINDS,
    });
  }
  if (path === "docs" && request.method === "GET" && dealId) {
    return docs(request, env, user, dealId);
  }
  if (path === "create" && request.method === "POST") {
    return create(request, env, user);
  }
  return notFound();
}

/** Serves /stardocs-pilot/*: 404 to anyone the gateway doesn't give Star Docs. */
export async function serveStarDocsPilot(
  request: Request,
  env: unknown,
  user: EveryAppUser,
): Promise<Response> {
  try {
    return await route(request, env, user);
  } catch (error) {
    const appError = asAppError(error);
    if (appError?.code === "NOT_FOUND") return notFound();
    if (appError?.code === "FORBIDDEN")
      return json(403, { error: "Forbidden." });
    return json(500, { error: "Something went wrong." });
  }
}
