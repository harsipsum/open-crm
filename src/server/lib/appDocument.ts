import {
  injectPilotScript,
  pilotGate,
} from "@/server/features/stardocs/starDocsPilot";

// The app's own documents carry a policy of their own (the gateway adds its
// floor, base-uri and object-src, to whatever an app sends):
//
// - `frame-ancestors 'self'`, so no third-party page can frame an app route
//   and UI-redress a one-click action (archive a company, purge a contact),
//   as in OpenSEO;
// - `img-src`, only what the app shows: its own copies and icons, data: and
//   blob: URLs, and the hosts of Context.dev pictures that records filled by
//   the research agent the CRM used to have still point at. Nothing on a
//   page can load an image from an address it chose, and so send data out in
//   its URL;
// - `script-src`: the app's own scripts, and inline ones only with this
//   response's nonce, which TanStack Start puts on its hydration scripts
//   (router.tsx) and __root.tsx on the theme script. An injected inline
//   script or event handler doesn't run.
//
// Only HTML documents, and only ones that carry no policy of their own, so a
// route that sets its own stricter CSP keeps it.
const APP_CSP = [
  "frame-ancestors 'self'",
  "img-src 'self' data: blob: https://*.brand.dev https://*.context.dev https://*.licdn.com",
].join("; ");

// A page load the Star Docs pilot may add its script to: a document GET.
function isDocumentRequest(request: Request) {
  return (
    request.method === "GET" &&
    (request.headers.get("accept") ?? "").includes("text/html")
  );
}

/** TanStack Start's handler, as src/server.ts creates it. */
type RenderHandler = (
  request: Request,
  options: { context: { nonce: string } },
) => Response | Promise<Response>;

/** Renders an app document, with its CSP, and the pilot's tag if gated. */
export async function appFetch(
  request: Request,
  env: unknown,
  handler: RenderHandler,
): Promise<Response> {
  const nonce = btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
  );
  // Asked alongside the render, not before it; false on any error.
  const gated = isDocumentRequest(request)
    ? pilotGate(env, request)
    : Promise.resolve(false);
  const rendered = await handler(request, { context: { nonce } });
  const contentType = rendered.headers.get("content-type") ?? "";
  if (
    !contentType.startsWith("text/html") ||
    rendered.headers.has("content-security-policy")
  ) {
    return rendered;
  }
  // Only a gated person's page is read and changed (starDocsPilot.ts);
  // everyone else's goes on exactly as rendered.
  const response = (await gated)
    ? await injectPilotScript(rendered, nonce)
    : rendered;
  const headers = new Headers(response.headers);
  headers.set(
    "Content-Security-Policy",
    `${APP_CSP}; script-src 'self' 'nonce-${nonce}'`,
  );
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
