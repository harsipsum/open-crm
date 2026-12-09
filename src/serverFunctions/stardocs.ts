import { createServerFn } from "@tanstack/react-start";
import { starDocsUrlForViewer } from "@/server/features/stardocs/starDocsLink";
import { requireAuthenticatedContext } from "@/serverFunctions/middleware";

// The deal sheet's Create proposal link, asked for on its own so the workspace
// load (every page, every person) never waits on the Gateway: Star Docs' base
// URL when the Gateway opens Star Docs for this person, else null.
export const getStarDocsLink = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedContext)
  .handler(async () => ({ starDocsUrl: await starDocsUrlForViewer() }));
