import { beforeEach, describe, expect, it, vi } from "vitest";

// The deal sheet's Create proposal shows only when the Gateway's
// `GET /api/me/apps`, asked as the signed-in person over EVERY_APP_GATEWAY,
// lists Star Docs. Everything else is "no".
const { workerEnv, gateway } = vi.hoisted(() => {
  const fake = {
    calls: [] as Request[],
    answer: (_request: Request): Promise<Response> =>
      Promise.resolve(Response.json({ apps: [] })),
  };
  const values: Record<string, unknown> = {
    EVERY_APP_GATEWAY: {
      fetch: (request: Request) => {
        fake.calls.push(request);
        return fake.answer(request);
      },
    },
    EVERYAPP_APP_ID: "viscrm",
    STARDOCS_URL: "https://os.vistar.me/stardocs",
  };
  return { workerEnv: values, gateway: fake };
});
vi.mock("cloudflare:workers", () => ({ env: workerEnv }));

import { IDENTITY_HEADER } from "@every-app/sdk/internal";
import type { EveryAppUser } from "@every-app/sdk/server";
import { serveEveryAppRequest } from "@/server/lib/gateway-attribution";
import { starDocsUrlForViewer } from "./starDocsLink";

function base64url(value: object) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

// A forwarded identity as the Gateway shapes one (only its expiry is read
// here; the Gateway verifies it on the other side).
const IDENTITY = [
  base64url({ alg: "RS256", typ: "JWT" }),
  base64url({ sub: "user_1", exp: Math.floor(Date.now() / 1000) + 120 }),
  "signature",
].join(".");

const USER: EveryAppUser = {
  id: "user_1",
  email: "pilot@example.com",
  orgId: "org_1",
  orgRole: "member",
  channel: "web",
  actor: { sub: "user_1" },
  scopes: [],
  jti: "jti_1",
};

function asViewer() {
  const request = new Request("https://viscrm.os.vistar.me/_serverFn/x", {
    headers: { [IDENTITY_HEADER]: IDENTITY },
  });
  return serveEveryAppRequest(request, USER, () => starDocsUrlForViewer());
}

beforeEach(() => {
  gateway.calls.length = 0;
  workerEnv["STARDOCS_URL"] = "https://os.vistar.me/stardocs";
});

describe("starDocsUrlForViewer", () => {
  it("gives the pilot Star Docs' base URL from STARDOCS_URL", async () => {
    gateway.answer = () =>
      Promise.resolve(
        Response.json({
          apps: [
            { id: "stardocs", name: "Star Docs" },
            { id: "viscrm", name: "Star CRM" },
          ],
        }),
      );
    await expect(asViewer()).resolves.toBe("https://os.vistar.me/stardocs");
    expect(gateway.calls).toHaveLength(1);
    const [call] = gateway.calls;
    expect(call?.method).toBe("GET");
    expect(new URL(call?.url ?? "").pathname).toBe("/api/me/apps");
    // As the person: their forwarded identity, nothing else of theirs.
    expect(call?.headers.get(IDENTITY_HEADER)).toBe(IDENTITY);
    expect(call?.headers.get("cookie")).toBeNull();
  });

  it("is null for someone Star Docs isn't open to", async () => {
    gateway.answer = () =>
      Promise.resolve(Response.json({ apps: [{ id: "viscrm", name: "CRM" }] }));
    await expect(asViewer()).resolves.toBeNull();
  });

  it("fails closed on a refusal, an error, a timeout or an odd body", async () => {
    const answers: Array<() => Promise<Response>> = [
      () => Promise.resolve(Response.json({ code: "x" }, { status: 401 })),
      () => Promise.resolve(Response.json({ code: "x" }, { status: 503 })),
      () => Promise.reject(new Error("binding down")),
      () => Promise.reject(new DOMException("timed out", "TimeoutError")),
      () => Promise.resolve(new Response("<html>", { status: 200 })),
      () => Promise.resolve(Response.json({ apps: "stardocs" })),
      () => Promise.resolve(Response.json([{ id: "stardocs" }])),
    ];
    for (const answer of answers) {
      gateway.answer = answer;
      await expect(asViewer()).resolves.toBeNull();
    }
  });

  it("asks nothing without STARDOCS_URL, or with an unsafe one", async () => {
    gateway.answer = () =>
      Promise.resolve(Response.json({ apps: [{ id: "stardocs" }] }));
    for (const value of [undefined, "", "http://os.vistar.me/stardocs"]) {
      workerEnv["STARDOCS_URL"] = value;
      await expect(asViewer()).resolves.toBeNull();
    }
    expect(gateway.calls).toHaveLength(0);
  });

  it("asks nothing outside a person's request", async () => {
    gateway.answer = () =>
      Promise.resolve(Response.json({ apps: [{ id: "stardocs" }] }));
    await expect(starDocsUrlForViewer()).resolves.toBeNull();
    expect(gateway.calls).toHaveLength(0);
  });
});
