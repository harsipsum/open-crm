import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDealSchema, type DealListInput } from "@/types/schemas/deals";

// Where a deal came from: its track, UTM tags and payment reference, written
// with it, changed only as an update says, and filtered on.
const { database } = await vi.hoisted(async () => {
  const { createSqliteTestDb } = await import("@/server/testing/testDb");
  return { database: await createSqliteTestDb() };
});
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/db", () => ({ db: database.db }));
vi.mock("@/db/runBatch", () => database.runBatchModule);

import { DealService } from "./DealService";

const A = "org_a";

const listInput: DealListInput = {
  q: "",
  owner: [],
  archived: false,
  fields: {},
  sort: "name",
  dir: "asc",
  status: "all",
  stage: [],
  closing: [],
  page: 1,
  pageSize: 25,
};

const create = (
  name: string,
  input: Partial<Parameters<typeof DealService.createDeal>[1]> = {},
) =>
  DealService.createDeal(A, {
    name,
    companyId: "acme",
    ownerId: "user_a",
    ...input,
  });

const names = async (input: Partial<DealListInput> = {}) =>
  (await DealService.listDeals(A, { ...listInput, ...input })).rows.map(
    (row) => row.name,
  );

describe("DealService attribution", () => {
  beforeEach(async () => {
    await database.exec(`
        DELETE FROM activity; DELETE FROM deal_contact; DELETE FROM deal; DELETE FROM company;
        DELETE FROM workspace; DELETE FROM member; DELETE FROM organization; DELETE FROM "user";
      `);
    await database.seedTwoOrganizations();
    await database.exec(`
        INSERT INTO company (id, organization_id, name) VALUES ('acme', 'org_a', 'Acme');
      `);
  });

  it("keeps where a deal came from, changes only what an update gives, and filters the list by it", async () => {
    const booked = await create("Booked", {
      track: "t1uae",
      utm: {
        source: "linkedin",
        medium: "dm",
        campaign: "ralveto_t1uae_202612",
      },
      paymentRef: "  t1uae-d1093 ",
    });
    await create("Paid", {
      track: "t4consult",
      utm: { source: "email", campaign: "byhars_t4consult_202612" },
    });
    await create("Plain");
    const attribution = () =>
      database.rows(
        "SELECT name, track, utm_source, utm_medium, utm_campaign, utm_content, utm_term, payment_ref FROM deal ORDER BY name",
      );
    expect((await attribution())[0]).toEqual({
      name: "Booked",
      track: "t1uae",
      utm_source: "linkedin",
      utm_medium: "dm",
      utm_campaign: "ralveto_t1uae_202612",
      utm_content: null,
      utm_term: null,
      payment_ref: "t1uae-d1093",
    });

    // A tag left out stays, a blank one clears, and the rest are untouched.
    await DealService.updateDeal(A, {
      id: booked.id,
      utm: { medium: "", content: "video-a" },
      description: "Follow up",
    });
    expect((await attribution())[0]).toMatchObject({
      track: "t1uae",
      utm_source: "linkedin",
      utm_medium: null,
      utm_content: "video-a",
      payment_ref: "t1uae-d1093",
    });

    expect(await names({ track: "t1uae" })).toEqual(["Booked"]);
    expect(
      await names({ utm: { campaign: "byhars_t4consult_202612" } }),
    ).toEqual(["Paid"]);
    expect(
      await names({ utm: { source: "linkedin", content: "video-a" } }),
    ).toEqual(["Booked"]);
    expect(await names({ paymentRef: "t1uae-d1093" })).toEqual(["Booked"]);
    const [row] = (
      await DealService.listDeals(A, { ...listInput, track: "t4consult" })
    ).rows;
    expect(row).toMatchObject({
      track: "t4consult",
      utmSource: "email",
      paymentRef: null,
    });

    // null clears; utm: null clears every tag.
    await DealService.updateDeal(A, {
      id: booked.id,
      track: null,
      utm: null,
      paymentRef: null,
    });
    expect((await attribution())[0]).toMatchObject({
      track: null,
      utm_source: null,
      utm_campaign: null,
      utm_content: null,
      payment_ref: null,
    });
    expect(await names({ track: "t1uae" })).toEqual([]);
  });

  it("takes a track as a short slug, stored lowercase, and refuses control characters in UTM tags", () => {
    const base = { name: "Deal", companyId: "acme", ownerId: "user_a" };
    expect(createDealSchema.parse({ ...base, track: " T1UAE " }).track).toBe(
      "t1uae",
    );
    expect(
      createDealSchema.safeParse({ ...base, track: "t1 uae" }).success,
    ).toBe(false);
    expect(
      createDealSchema.safeParse({ ...base, utm: { source: "a\nb" } }).success,
    ).toBe(false);
    expect(
      createDealSchema.safeParse({ ...base, utm: { gclid: "x" } }).success,
    ).toBe(false);
    expect(
      createDealSchema.safeParse({ ...base, paymentRef: "" }).success,
    ).toBe(false);
  });
});
