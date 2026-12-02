import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

process.env.JODO_DB = ":memory:";
const { GET, POST } = await import("@/app/api/mobile/route");

function request(section: string, token?: string, body?: object) {
  return new Request("http://localhost/api/mobile?section=" + section, {
    method: body ? "POST" : "GET",
    headers: { ...(token ? { authorization: "Bearer " + token } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function demo(phone: string) {
  const response = await POST(request("account", undefined, { action: "demo", phone }));
  expect(response.status).toBe(200);
  return (await response.json()).token as string;
}

beforeEach(() => {
  vi.stubEnv("JODO_AUTH_MODE", "demo");
  vi.stubEnv("JODO_NATIVE_DEMO", "1");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("DATABASE_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("mobile API", () => {
  it("never offers the local demo bypass on a Vercel deployment", async () => {
    vi.stubEnv("VERCEL", "1");
    const config = await (await GET(request("config"))).json();
    expect(config.demoAccounts).toEqual([]);
    expect((await POST(request("account", undefined, { action: "demo", phone: "9000000001" }))).status).toBe(403);
  });

  it("uses the shared gate register and revokes signed-out sessions", async () => {
    const guard = await demo("9000000098");
    const resident = await demo("9000000001");
    const { directory } = await (await GET(request("gate", guard))).json();
    const host = directory.find((row: { flat: string }) => row.flat === "A-402");
    expect((await POST(request("gate", guard, { action: "arrival", residencyId: host.id, kind: "delivery", name: "Mobile test courier" }))).status).toBe(200);
    const { visits } = await (await GET(request("home", resident))).json();
    const ticket = visits.find((row: { visitorName: string }) => row.visitorName === "Mobile test courier");
    expect(ticket.status).toBe("pending");
    expect((await POST(request("gate", guard, { action: "decide", id: ticket.id, decision: "approved" }))).status).toBe(403);
    expect((await POST(request("gate", resident, { action: "decide", id: ticket.id, decision: "approved" }))).status).toBe(200);
    const register = await (await GET(request("gate", guard))).json();
    expect(register.visits.find((row: { id: string }) => row.id === ticket.id).status).toBe("approved");
    await POST(request("account", resident, { action: "signout" }));
    expect((await GET(request("account", resident))).status).toBe(401);
  });
});
