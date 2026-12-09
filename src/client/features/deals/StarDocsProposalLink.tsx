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
          rel="noopener"
          // Star Docs starts the document at once only when it sees it came
          // from a Star OS app; it needs the CRM's origin (never the path).
          referrerPolicy="strict-origin"
        />
      }
    >
      Create proposal
      <ExternalLink data-icon="inline-end" aria-hidden />
    </Button>
  );
}
