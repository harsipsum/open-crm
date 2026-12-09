import { beforeEach, describe, expect, it, vi } from "vitest";

// Star Docs reads a deal as the signed-in person, over its service binding
// only: the person's CRM role decides what they see (a seller can't read
// another seller's deal), and neither the key nor `asUser` works on the
// public route.
const { database } = await vi.hoisted(async () => {
  const { createSqliteTestDb } = await import("@/server/testing/testDb");
  return { database: await createSqliteTestDb() };
});
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/db", () => ({ db: database.db }));
vi.mock("@/db/runBatch", () => database.runBatchModule);

import { IDENTITY_HEADER, PUBLIC_HEADER } from "@every-app/sdk/internal";
import { productsFromDealName } from "../dealName";
import {
  isVisBindingRequest,
  serveVisApi,
  serveVisBindingApi,
} from "../visApiRoute";
import { KeyService } from "./KeyService";

const A = "org_a";
const BASE = "https://viscrm.example/api/vis/v1";

function bindingCall(path: string, key: string) {
  return serveVisBindingApi(
    new Request(`${BASE}${path}`, { headers: { "x-viscrm-key": key } }),
  );
}

function publicCall(path: string, key: string) {
  return serveVisApi(
    new Request(`${BASE}${path}`, {
      headers: { "x-viscrm-key": key, [PUBLIC_HEADER]: "signed-marker" },
    }),
  );
}

describe("Star Docs deal read", () => {
  let starDocsKey = "";

  beforeEach(async () => {
    await database.exec(`
      DELETE FROM vis_app_key; DELETE FROM deal_order; DELETE FROM crm_role;
      DELETE FROM deal_contact; DELETE FROM deal; DELETE FROM contact; DELETE FROM company;
      DELETE FROM workspace; DELETE FROM member; DELETE FROM organization; DELETE FROM "user";
    `);
    await database.seedTwoOrganizations();
    await database.exec(`
      INSERT INTO workspace (organization_id, name, deals_enabled) VALUES ('org_a', 'A', 1);
      INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at) VALUES
        ('mgr', 'Mia', 'mia@a.test', 1, 0, 0),
        ('s1', 'Sam', 'sam@a.test', 1, 0, 0),
        ('s2', 'Sol', 'sol@a.test', 1, 0, 0),
        ('adm', 'Ada', 'ada@a.test', 1, 0, 0);
      INSERT INTO member (id, organization_id, user_id, role, created_at) VALUES
        ('m_mgr', 'org_a', 'mgr', 'member', 0),
        ('m_s1', 'org_a', 's1', 'member', 0),
        ('m_s2', 'org_a', 's2', 'member', 0),
        ('m_adm', 'org_a', 'adm', 'member', 0);
      INSERT INTO crm_role (organization_id, user_id, role, manager_id) VALUES
        ('org_a', 'mgr', 'manager', NULL),
        ('org_a', 's1', 'seller', 'mgr'),
        ('org_a', 's2', 'seller', NULL),
        ('org_a', 'adm', 'admin', NULL);
      INSERT INTO company (id, organization_id, name, country) VALUES
        ('acme', 'org_a', 'Acme Trading', 'AE');
      INSERT INTO contact (id, organization_id, first_name, last_name, email, title, company_id) VALUES
        ('c1', 'org_a', 'Noor', 'Haddad', 'noor@acme.example', 'CFO', 'acme');
      INSERT INTO deal (id, organization_id, name, company_id, owner_id, amount, currency) VALUES
        ('d_s1', 'org_a', 'Acme Trading - New - ClearTax, Freshdesk', 'acme', 's1', 12000, 'AED'),
        ('d_s2', 'org_a', 'Acme Trading - Renewal - Asana', 'acme', 's2', 5000, 'USD');
      INSERT INTO deal_contact (deal_id, contact_id, organization_id) VALUES ('d_s1', 'c1', 'org_a');
    `);
    starDocsKey = (await KeyService.mint(A, "VISSTARDOCS", "user_a")).key;
  });

  it("returns the richer view to the deal's own seller", async () => {
    const response = await bindingCall(
      "/deals/d_s1?asUser=SAM@a.test",
      starDocsKey,
    );
    expect(response.status).toBe(200);
    const body: unknown = await response.json();
    expect(body).toMatchObject({
      dealId: "d_s1",
      company: { name: "Acme Trading", country: "AE" },
      contacts: [
        { name: "Noor Haddad", email: "noor@acme.example", title: "CFO" },
      ],
      owner: { name: "Sam", email: "sam@a.test" },
      amount: 12000,
      currency: "AED",
      products: ["ClearTax", "Freshdesk"],
    });
  });

  it("gives a seller 404 for another seller's deal", async () => {
    const response = await bindingCall(
      "/deals/d_s1?asUser=sol@a.test",
      starDocsKey,
    );
    expect(response.status).toBe(404);
  });

  it("shows a manager their team's deals and not others'", async () => {
    expect(
      (await bindingCall("/deals/d_s1?asUser=mia@a.test", starDocsKey)).status,
    ).toBe(200);
    expect(
      (await bindingCall("/deals/d_s2?asUser=mia@a.test", starDocsKey)).status,
    ).toBe(404);
  });

  it("shows a CRM admin every deal", async () => {
    for (const id of ["d_s1", "d_s2"]) {
      const response = await bindingCall(
        `/deals/${id}?asUser=ada@a.test`,
        starDocsKey,
      );
      expect(response.status).toBe(200);
    }
  });

  it("shows the organization's owner every deal, as the team list does", async () => {
    for (const id of ["d_s1", "d_s2"]) {
      const response = await bindingCall(
        `/deals/${id}?asUser=ana@a.test`,
        starDocsKey,
      );
      expect(response.status).toBe(200);
    }
  });

  it("refuses an email that is no member, and a missing asUser", async () => {
    expect(
      (await bindingCall("/deals/d_s1?asUser=bo@b.test", starDocsKey)).status,
    ).toBe(403);
    expect(
      (await bindingCall("/deals/d_s1?asUser=nobody@a.test", starDocsKey))
        .status,
    ).toBe(403);
    expect((await bindingCall("/deals/d_s1", starDocsKey)).status).toBe(422);
  });

  it("serves only the deal read, only to the VISSTARDOCS key", async () => {
    const agent = (await KeyService.mint(A, "VISAGENT", "user_a")).key;
    expect(
      (await bindingCall("/deals/d_s1?asUser=sam@a.test", agent)).status,
    ).toBe(403);
    expect(
      (await bindingCall("/deals/d_s1/order?asUser=sam@a.test", starDocsKey))
        .status,
    ).toBe(404);
    expect(
      (await bindingCall("/deals/d_s1?asUser=sam@a.test", "vck_wrong")).status,
    ).toBe(401);
  });

  it("refuses asUser and the VISSTARDOCS key on the public route", async () => {
    const agent = (await KeyService.mint(A, "VISAGENT", "user_a")).key;
    expect(
      (await publicCall("/deals/d_s1?asUser=sam@a.test", agent)).status,
    ).toBe(403);
    expect((await publicCall("/deals/d_s1", starDocsKey)).status).toBe(403);
  });

  it("writes nothing: the key's last use isn't recorded", async () => {
    await bindingCall("/deals/d_s1?asUser=sam@a.test", starDocsKey);
    const rows = await database.db.query.visAppKey.findMany();
    expect(rows.map((row) => row.lastUsedAt)).toEqual([null]);
  });

  it("tells a binding call from one the gateway forwarded", () => {
    const at = (headers: Record<string, string>, path = "/deals/d_s1") =>
      isVisBindingRequest(new Request(`${BASE}${path}`, { headers }));
    expect(at({})).toBe(true);
    expect(at({ [PUBLIC_HEADER]: "x" })).toBe(false);
    expect(at({ [IDENTITY_HEADER]: "x" })).toBe(false);
    expect(
      isVisBindingRequest(new Request("https://viscrm.example/deals")),
    ).toBe(false);
  });
});

describe("products from the deal name", () => {
  it("reads Company - Type - Product", () => {
    expect(productsFromDealName("Acme - New - ClearTax")).toEqual(["ClearTax"]);
    expect(productsFromDealName("Acme - Renewal - Asana + Freshdesk")).toEqual([
      "Asana",
      "Freshdesk",
    ]);
    expect(productsFromDealName("Acme – Upsell – CT")).toEqual(["ClearTax"]);
    expect(productsFromDealName("Acme - Tools - New - Asana")).toEqual([
      "Asana",
    ]);
  });

  it("is empty when the name has no type", () => {
    expect(productsFromDealName("Acme Trading")).toEqual([]);
    expect(productsFromDealName("Acme - New")).toEqual([]);
  });
});
