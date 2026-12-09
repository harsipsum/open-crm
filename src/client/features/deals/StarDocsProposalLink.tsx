import { ExternalLink } from "lucide-react";
import { Button } from "@/client/components/ui/button";
import { starDocsProposalHref } from "@/shared/stardocs";

/**
 * The deal sheet's Create proposal: a link to Star Docs' from-deal page in a
 * new tab, for the people the Gateway opens Star Docs for (`starDocsUrl`
 * from the workspace query). Nothing for everyone else.
 */
export function StarDocsProposalLink({
  starDocsUrl,
  dealId,
}: {
  starDocsUrl: string | null | undefined;
  dealId: string;
}) {
  if (!starDocsUrl) return null;
  return (
    <Button
      variant="outline"
      size="sm"
      nativeButton={false}
      render={
        <a
          href={starDocsProposalHref(starDocsUrl, dealId)}
          target="_blank"
          rel="noopener noreferrer"
        />
      }
    >
      Create proposal
      <ExternalLink data-icon="inline-end" aria-hidden />
    </Button>
  );
}
