import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";
import { everyApp } from "@every-app/sdk/server";
import { runCron } from "@/server/cron";
import { withoutCookies } from "@/server/everyapp/cookies";
import {
  isTrackingPath,
  serveTracking,
} from "@/server/features/tracking/trackingRoutes";
import {
  HEALTH_PATH,
  serveHealth,
} from "@/server/features/health/healthRoutes";
import { serveImage, IMAGE_ROUTE_PREFIX } from "@/server/lib/images";
import { serveErasure } from "@/server/features/erasure/erasureRoute";
import {
  isVisApiPath,
  isVisBindingRequest,
  serveVisApi,
  serveVisBindingApi,
} from "@/server/features/vis/visApiRoute";
import {
  STARDOCS_PILOT_PREFIX,
  serveStarDocsPilot,
} from "@/server/features/stardocs/starDocsPilot";
import type { EveryAppUser } from "@every-app/sdk/server";
import { ERASURE_PATH } from "@/shared/erasure";
import { serveEveryAppRequest } from "@/server/lib/gateway-attribution";
import { appFetch } from "@/server/lib/appDocument";

const startHandler = createStartHandler(defaultStreamHandler);

function routeAppRequest(
  request: Request,
  env: Env,
  user: EveryAppUser,
): Response | Promise<Response> {
  const pathname = new URL(request.url).pathname;
  // Logos and photographs copied into R2 by the research agent the CRM
  // used to have: records still point at them.
  if (pathname.startsWith(IMAGE_ROUTE_PREFIX)) {
    return serveImage(request, env);
  }
  // The Star Docs pilot: 404 to anyone the gateway doesn't give it.
  if (pathname.startsWith(STARDOCS_PILOT_PREFIX)) {
    return serveStarDocsPilot(request, env, user);
  }
  return appFetch(request, env, startHandler);
}

// The CRM is private behind an Star OS, which signs the person's
// identity onto every request it forwards, or its public marker onto the
// website tracking routes. Fail closed on anything else before routing.
// Gateway calls made while serving the request forward its identity
// (gateway-attribution.ts). The gateway's MCP tool calls
// (`/__everyapp/tools/*`, the CRM's API: docs/maintainers/mcp.md) load the
// tools on first use only.
async function handleRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  if (new URL(request.url).pathname.startsWith("/__everyapp/")) {
    const { everyAppTools } = await import("@/server/everyapp/tools");
    return everyAppTools.fetch(request, env, ctx);
  }
  // Star Docs reading a deal over its service binding: no gateway marker,
  // so it never came through the gateway (visApiRoute.ts).
  if (isVisBindingRequest(request)) return serveVisBindingApi(request);
  return withoutCookies(
    await everyApp<Env>((verified, _env, _ctx, user) => {
      // Website tracking is the CRM's public surface: the gateway forwards
      // it with no identity (a signed-in member's is ignored), and its
      // organization comes from the site id alone. The health check reads no
      // identity either (it says only whether the Worker and its database
      // answer) but is not public: the gateway forwards it signed in or with
      // a personal access token. Nothing else answers without an identity
      // but the erasure route below.
      if (isTrackingPath(new URL(verified.url).pathname)) {
        return serveTracking(verified);
      }
      // Star CRM's write API for the sibling apps: public at the gateway,
      // and every call carries its own app key (visApiRoute.ts).
      if (isVisApiPath(new URL(verified.url).pathname)) {
        return serveVisApi(verified);
      }
      if (new URL(verified.url).pathname === HEALTH_PATH) return serveHealth();
      // An operator erasing an organization: signed, and 404 unless armed.
      if (new URL(verified.url).pathname === ERASURE_PATH) {
        return serveErasure(verified);
      }
      if (!user) return new Response("Not found", { status: 404 });
      return serveEveryAppRequest(verified, user, () =>
        routeAppRequest(verified, env, user),
      );
    }).fetch(request, env, ctx),
  );
}

function fetch(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  return handleRequest(request, env, ctx);
}

export default {
  fetch,
  async scheduled(controller: ScheduledController) {
    // The minute cron (src/server/cron.ts): mailbox syncs, and the hourly
    // and daily upkeep. It calls no provider on anyone's behalf without
    // naming the organization the work is for (gateway-attribution.ts).
    await runCron(controller.scheduledTime);
  },
};
