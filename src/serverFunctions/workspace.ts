import { createServerFn } from "@tanstack/react-start";
import { requireOrgPermission } from "@/server/auth/org-gate";
import { starDocsUrlForViewer } from "@/server/features/stardocs/starDocsLink";
import { WorkspaceService } from "@/server/features/workspace/services/WorkspaceService";
import { requireAuthenticatedContext } from "@/serverFunctions/middleware";
import {
  setDealsEnabledSchema,
  updateWorkspaceSchema,
} from "@/types/schemas/workspace";

export const getWorkspace = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedContext)
  .handler(async ({ context }) => {
    const [workspace, starDocsUrl] = await Promise.all([
      WorkspaceService.getWorkspace(context.organizationId),
      starDocsUrlForViewer(),
    ]);
    return {
      ...workspace,
      role: context.role,
      crmRole: context.access.role,
      userId: context.userId,
      workingOwnerIds: context.access.workingOwnerIds,
      // Star Docs' base URL when the Gateway opens it for this person (the
      // deal sheet's Create proposal), else null.
      starDocsUrl,
    };
  });

export const updateWorkspace = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(updateWorkspaceSchema)
  .handler(async ({ data, context }) => {
    requireOrgPermission(context, { workspace: ["manage"] });
    return WorkspaceService.updateWorkspace(context.organizationId, data);
  });

export const setDealsEnabled = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(setDealsEnabledSchema)
  .handler(async ({ data, context }) => {
    requireOrgPermission(context, { workspace: ["manage"] });
    return WorkspaceService.setDealsEnabled(
      context.organizationId,
      data.enabled,
    );
  });
