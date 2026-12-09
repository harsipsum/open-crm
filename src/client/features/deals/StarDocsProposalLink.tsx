import { ExternalLink } from "lucide-react";
import { Button } from "@/client/components/ui/button";
import { starDocsProposalHref } from "@/shared/stardocs";

/**
 * The deal sheet's Create proposal: a link to Star Docs' from-deal page in a
 * new tab, for the people the Gateway opens Star Docs for (`starDocsUrl`
 * from the deal sheet's Star Docs link query). Nothing for everyone else.
 * On a phone it is the icon alone, so the deal's name keeps the header.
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
      <span className="max-sm:sr-only">Create proposal</span>
      <ExternalLink data-icon="inline-end" aria-hidden />
    </Button>
  );
}
