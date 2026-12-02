import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, { value: string }>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (key: string) => jar.get(key),
    set: (key: string, value: string) => jar.set(key, { value }),
  }),
}));

process.env.JODO_AUTH_MODE = "demo";
process.env.JODO_DB = ":memory:";
const { GET } = await import("@/app/api/gate-alerts/ticket/route");
const { POST } = await import("@/app/api/gate-alerts/decision/route");
const { currentSessionId, createSession, getMe, destroySession } = await import("@/lib/session");
const { storeGateSubscription } = await import("@/lib/gate-push");
const { run } = await import("@/lib/db");
const origin = "https://jodo.test";

async function waiting() {
  await createSession("usr_rahul");
  const me = (await getMe())!;
  const resident = me.residency!;
  const key = createECDH("prime256v1");
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/" + randomUUID(),
    keys: { auth: randomBytes(16).toString("base64url"), p256dh: key.generateKeys().toString("base64url") },
  };
  const binding = await storeGateSubscription((await currentSessionId())!, resident.id, subscription, false);
  const visitId = randomUUID();
  await run(
    "INSERT INTO gate_visit (id,societyId,residencyId,residentId,flat,kind,visitorName,status,loggedBy,createdAt) VALUES (?,?,?,?,?,'delivery','Ravi','pending',?,?)",
    visitId, resident.societyId, resident.id, resident.userId, resident.flat, "usr_guard_green", new Date().toISOString(),
  );
  return { visitId, binding };
}

function details(alert: { visitId: string; binding: string | null }) {
  return GET(new Request(origin + "/api/gate-alerts/ticket?" + new URLSearchParams({ visitId: alert.visitId, binding: alert.binding! })));
}
function decide(alert: { visitId: string; binding: string | null }, decision = "approved", from = origin) {
  return POST(new Request(origin + "/api/gate-alerts/decision", {
    method: "POST", headers: { origin: from, "content-type": "application/json" },
    body: JSON.stringify({ ...alert, decision }),
  }));
}

beforeEach(() => jar.clear());

describe("gate alert actions", () => {
  it("shows the visitor and flat, then accepts exactly one competing decision", async () => {
    const alert = await waiting();
    const info = await details(alert);
    expect(info.status).toBe(200);
    expect(info.headers.get("cache-control")).toContain("no-store");
    expect(await info.json()).toMatchObject({ visitorName: "Ravi", flat: "A-402", kind: "delivery" });
    const results = await Promise.all([decide(alert), decide(alert, "denied")]);
    expect(results.map(response => response.status).sort()).toEqual([200, 409]);
    expect((await details(alert)).status).toBe(410);
  });

  it("rejects cross-origin actions, another flat and signed-out devices", async () => {
    const alert = await waiting();
    expect((await decide(alert, "approved", "https://other.test")).status).toBe(403);
    await createSession("usr_kulkarni");
    expect((await details(alert)).status).toBe(403);
    expect((await decide(alert)).status).toBe(403);
    await destroySession();
    expect((await decide(alert)).status).toBe(401);
  });

  it("keeps the request unanswered when an expired notification is tapped", async () => {
    const alert = await waiting();
    await run("UPDATE gate_visit SET createdAt = ? WHERE id = ?", new Date(Date.now() - 31 * 60_000).toISOString(), alert.visitId);
    expect((await details(alert)).status).toBe(410);
    expect((await decide(alert)).status).toBe(409);
  });
});
