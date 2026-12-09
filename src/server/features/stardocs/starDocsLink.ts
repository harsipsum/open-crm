import { createGatewayFetch } from "@every-app/sdk/server";
import { gatewayCallFor } from "@/server/lib/gateway-attribution";
import { getOptionalEnvValue, getWorkersEnv } from "@/server/lib/runtime-env";
import { STARDOCS_APP_ID, starDocsBase } from "@/shared/stardocs";

// Whether the signed-in person gets the deal sheet's Create proposal link.
// The Gateway decides, never the CRM: its `GET /api/me/apps`, asked over the
// app's own EVERY_APP_GATEWAY binding (the AppGateway entrypoint) with the
// identity the Gateway forwarded for this request, lists the apps the person
// can open. Star Docs is on it only through an explicit grant (the Star Docs
// pilot group), so widening it is a grant in Manage workspace, not a change
// here. Any doubt is "no": no identity, no binding, a refusal, a timeout, a
// body that isn't the list, or no STARDOCS_URL.

const ME_APPS_URL = "http://every-app-gateway.internal/api/me/apps";
const ME_APPS_TIMEOUT_MS = 1500;

function listsStarDocs(body: unknown): boolean {
  if (typeof body !== "object" || body === null) return false;
  const apps: unknown = Reflect.get(body, "apps");
  return (
    Array.isArray(apps) &&
    apps.some(
      (app: unknown) =>
        typeof app === "object" &&
        app !== null &&
        Reflect.get(app, "id") === STARDOCS_APP_ID,
    )
  );
}

/** Star Docs' base URL when the Gateway opens it for this request's person, else null. */
export async function starDocsUrlForViewer(): Promise<string | null> {
  try {
    const base = starDocsBase(await getOptionalEnvValue("STARDOCS_URL"));
    if (!base) return null;
    const env = (await getWorkersEnv()) ?? {};
    // Only the person's own forwarded identity: background work has no
    // viewer, and an organization alone must not open anything.
    const target = gatewayCallFor(env);
    if (!(target instanceof Request)) return null;
    const gatewayFetch = createGatewayFetch({
      env,
      for: target,
      optional: true,
    });
    if (!gatewayFetch) return null;
    const response = await gatewayFetch(ME_APPS_URL, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(ME_APPS_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return listsStarDocs(await response.json()) ? base : null;
  } catch {
    return null;
  }
}
