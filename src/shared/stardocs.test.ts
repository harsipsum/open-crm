import { describe, expect, it } from "vitest";
import { starDocsBase, starDocsProposalHref } from "@/shared/stardocs";

describe("starDocsBase", () => {
  it("keeps an https base, without its trailing slash", () => {
    expect(starDocsBase("https://os.vistar.me/stardocs")).toBe(
      "https://os.vistar.me/stardocs",
    );
    expect(starDocsBase(" https://os.vistar.me/stardocs/ ")).toBe(
      "https://os.vistar.me/stardocs",
    );
  });

  it("is null for a missing or unsafe setting, so the link hides", () => {
    for (const value of [
      undefined,
      null,
      "",
      "not a url",
      "http://os.vistar.me/stardocs",
      "javascript:alert(1)",
      "https://user:pass@os.vistar.me/stardocs",
      "https://os.vistar.me/stardocs?next=https://evil.example",
      "https://os.vistar.me/stardocs#x",
    ]) {
      expect(starDocsBase(value)).toBeNull();
    }
  });
});

describe("starDocsProposalHref", () => {
  it("opens the from-deal page for a proposal on that deal", () => {
    expect(
      starDocsProposalHref("https://os.vistar.me/stardocs", "e67696b3-1"),
    ).toBe(
      "https://os.vistar.me/stardocs/from-deal?deal_id=e67696b3-1&kind=proposal",
    );
  });

  it("encodes the deal id", () => {
    expect(starDocsProposalHref("https://x.example/sd", "a&kind=sow#")).toBe(
      "https://x.example/sd/from-deal?deal_id=a%26kind%3Dsow%23&kind=proposal",
    );
  });
});
