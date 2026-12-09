import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StarDocsProposalLink } from "./StarDocsProposalLink";

function render(starDocsUrl: string | null | undefined) {
  return renderToStaticMarkup(
    createElement(StarDocsProposalLink, { starDocsUrl, dealId: "e67696b3" }),
  );
}

describe("StarDocsProposalLink", () => {
  it("renders nothing for anyone without Star Docs", () => {
    expect(render(null)).toBe("");
    expect(render(undefined)).toBe("");
  });

  it("links the pilot to the from-deal page in a new tab", () => {
    const html = render("https://os.vistar.me/stardocs");
    expect(html).toContain(
      'href="https://os.vistar.me/stardocs/from-deal?deal_id=e67696b3&amp;kind=proposal"',
    );
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener"');
    expect(html).not.toContain("noreferrer");
    expect(html).toContain('referrerPolicy="strict-origin"');
    expect(html).toContain("Create proposal");
    expect(html).not.toContain("<button");
  });
});
