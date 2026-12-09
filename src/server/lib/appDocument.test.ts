import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The deal page for someone the gateway doesn't give Star Docs is the page as
// rendered, byte for byte, whether the gateway says no, fails, times out or
// isn't bound at all. Only a gated person's page carries the pilot's tag.
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/db", () => ({ db: {} }));

import { IDENTITY_HEADER } from "@every-app/sdk/internal";
import type { EveryAppUser } from "@every-app/sdk/server";
import {
  pilotScriptTag,
  serveStarDocsPilot,
} from "@/server/features/stardocs/starDocsPilot";
import { appFetch } from "./appDocument";

const HTML =
  '<!doctype html><html><head><script nonce="n">1</script></head><body><div id="app"></div></body></html>';

const render = vi.fn((_request: Request) =>
  Promise.resolve(
    new Response(HTML, {
      headers: { "content-type": "text/html; charset=utf-8", "x-app": "1" },
    }),
  ),
);

function page(path = "/deals?record=deal:d_s1") {
  return new Request(`https://crm.example.test${path}`, {
    headers: { accept: "text/html", [IDENTITY_HEADER]: "signed.identity.jwt" },
  });
}

function gateway(answer: () => Promise<Response>) {
  return { GATEWAY: { fetch: vi.fn((_request: Request) => answer()) } };
}

const yes = () =>
  Promise.resolve(
    Response.json({ apps: [{ id: "crm" }, { id: "stardocs", name: "Docs" }] }),
  );

async function served(env: unknown) {
  const response = await appFetch(page(), env, render);
  return { response, body: await response.text() };
}

describe("app document and the Star Docs gate", () => {
  beforeEach(() => {
    vi.stubEnv("GATEWAY_URL", "https://os.example.test");
    render.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("is the rendered page, unchanged, when the gate says no or fails", async () => {
    const envs: unknown[] = [
      {},
      { GATEWAY: undefined },
      gateway(() => Promise.resolve(Response.json({ apps: [{ id: "crm" }] }))),
      gateway(() => Promise.resolve(new Response("nope", { status: 401 }))),
      gateway(() =>
        Promise.resolve(new Response("{not json", { status: 200 })),
      ),
      gateway(() => Promise.resolve(Response.json({ apps: "stardocs" }))),
      gateway(() => Promise.reject(new Error("timed out"))),
    ];
    for (const env of envs) {
      const { response, body } = await served(env);
      expect(body).toBe(HTML);
      expect(response.status).toBe(200);
      expect(response.headers.get("x-app")).toBe("1");
      expect(response.headers.get("content-security-policy")).toMatch(
        /^frame-ancestors 'self'; img-src .*; script-src 'self' 'nonce-[A-Za-z0-9+/=]+'$/,
      );
    }
  });

  it("is unchanged when GATEWAY_URL is unset, without asking the gateway", async () => {
    vi.stubEnv("GATEWAY_URL", "");
    const env = gateway(yes);
    const { body } = await served(env);
    expect(body).toBe(HTML);
    expect(env.GATEWAY.fetch).not.toHaveBeenCalled();
  });

  it("adds the pilot's script, under the page's nonce, when the gate says yes", async () => {
    const env = gateway(yes);
    const { response, body } = await served(env);
    const nonce = /'nonce-([^']+)'/.exec(
      response.headers.get("content-security-policy") ?? "",
    )?.[1];
    expect(nonce).toBeTruthy();
    expect(body).toBe(
      HTML.replace("</body>", `${pilotScriptTag(nonce ?? "")}</body>`),
    );
    const [asked] = env.GATEWAY.fetch.mock.calls[0] ?? [];
    expect(asked).toBeInstanceOf(Request);
    if (asked instanceof Request) {
      expect(asked.url).toBe("https://os.example.test/api/me/apps");
      expect(asked.headers.get(IDENTITY_HEADER)).toBe("signed.identity.jwt");
    }
  });

  it("doesn't ask the gateway for anything but a page load", async () => {
    const env = gateway(yes);
    await appFetch(
      new Request("https://crm.example.test/_serverFn/x", {
        method: "POST",
        headers: { [IDENTITY_HEADER]: "signed.identity.jwt" },
      }),
      env,
      render,
    );
    expect(env.GATEWAY.fetch).not.toHaveBeenCalled();
  });

  it("serves the pilot's routes only to gated people", async () => {
    const user: EveryAppUser = {
      id: "s1",
      email: "sam@a.test",
      orgId: "org_a",
      orgRole: "member",
      channel: "web",
      actor: { sub: "s1" },
      scopes: [],
      jti: "j",
    };
    const call = (env: unknown) =>
      serveStarDocsPilot(page("/stardocs-pilot/app.js"), env, user);
    expect((await call({})).status).toBe(404);
    expect(
      (await call(gateway(() => Promise.resolve(Response.json({ apps: [] })))))
        .status,
    ).toBe(404);
    const gated = await call(gateway(yes));
    expect(gated.status).toBe(200);
    expect(gated.headers.get("content-type")).toContain("javascript");
    expect(await gated.text()).toContain("Create proposal");
  });
});
