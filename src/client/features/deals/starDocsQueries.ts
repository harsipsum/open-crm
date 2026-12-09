import { queryOptions } from "@tanstack/react-query";
import { getStarDocsLink } from "@/serverFunctions/stardocs";

// Whether this person gets Create proposal changes only with a grant in Manage
// workspace, so one answer per session is enough.
export const starDocsLinkQueryOptions = () =>
  queryOptions({
    queryKey: ["stardocs-link"],
    queryFn: () => getStarDocsLink(),
    staleTime: 10 * 60_000,
    retry: false,
  });
