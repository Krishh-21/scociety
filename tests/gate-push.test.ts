import { randomBytes, randomUUID } from "node:crypto";
import webpush from "web-push";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, { value: string }>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => jar.get(name),
    set: (name: string, value: string) => jar.set(name, { value }),
  }),
}));
process.env.JODO_DB = ":memory:";
const { all, inTransaction, one, run } = await import("@/lib/db");
const { createSession, currentSessionId, destroySession, getMe } = await import("@/lib/session");
const { gatePushBindingMatches, gatePushPublicKey, storeGateSubscription, sendGatePush } = await import("@/lib/gate-push");
const { logVisit } = await import("@/lib/society-gate");
const subscriptionRoute = await import("@/app/api/gate-alerts/subscription/route");
const vapid = webpush.generateVAPIDKeys();

function device() {
  return {
    endpoint: "https://fcm.googleapis.com/fcm/send/" + randomUUID(),
    keys: { p256dh: webpush.generateVAPIDKeys().publicKey, auth: randomBytes(16).toString("base64url") },
  };
}
async function login(user = "usr_rahul") {
  jar.clear(); // A different browser, leaving earlier sessions signed in.
  await createSession(user);
  return { session: (await currentSessionId())!, me: (await getMe())! };
}
function request(data: unknown, method = "POST", origin = "https://jodo.example") {
  return new Request("https://jodo.example/api/gate-alerts/subscription", {
    method, headers: { "Content-Type": "application/json", origin }, body: JSON.stringify(data),
  });
}

beforeEach(() => {
  jar.clear();
  vi.stubEnv("JODO_AUTH_MODE", "demo");
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("GATE_PUSH_PUBLIC_KEY", vapid.publicKey);
  vi.stubEnv("GATE_PUSH_PRIVATE_KEY", vapid.privateKey);
  vi.stubEnv("GATE_PUSH_SUBJECT", "mailto:staff@jodo.example");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 201 })));
});
afterEach(() => {
  globalThis.__jodoDb?.close();
  globalThis.__jodoDb = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Android browser gate push", () => {
  it("reports configuration only to a verified member and fails closed for mismatched VAPID keys", async () => {
    const get = () => subscriptionRoute.GET(new Request("https://jodo.example/api/gate-alerts/subscription"));
    expect((await get()).status).toBe(401);
    await login("usr_guard_green");
    expect((await get()).status).toBe(403);
    await login();
    expect(await (await get()).json()).toEqual({ publicKey: vapid.publicKey });
    vi.stubEnv("GATE_PUSH_PUBLIC_KEY", webpush.generateVAPIDKeys().publicKey);
    expect(gatePushPublicKey()).toBeNull();
    expect((await subscriptionRoute.POST(request({ subscription: device() }))).status).toBe(503);
  });

  it("has a read-only device check, idempotent registration and same-origin removal", async () => {
    await login();
    const subscription = device();
    const post = async (check?: boolean) => (await subscriptionRoute.POST(request({ subscription, check }))).json();
    expect(await post(true)).toEqual({ binding: null });
    const first = await post();
    expect(first.binding).toEqual(expect.any(String));
    expect(await post()).toEqual(first);
    expect(await post(true)).toEqual(first);
    expect((await subscriptionRoute.DELETE(request({ endpoint: subscription.endpoint }, "DELETE", "https://elsewhere.example"))).status).toBe(403);
    expect(await post(true)).toEqual(first);
    expect((await subscriptionRoute.DELETE(request({ endpoint: subscription.endpoint }, "DELETE"))).status).toBe(200);
    expect(await post(true)).toEqual({ binding: null });
  });

  it("refuses unknown endpoints, invalid curve keys and oversized subscription bodies", async () => {
    await login();
    const subscription = device();
    for (const endpoint of ["http://fcm.googleapis.com/fcm/send/a", "https://example.org/fcm/send/a", "https://fcm.googleapis.com/other", "https://fcm.googleapis.com:8443/fcm/send/a"]) {
      expect((await subscriptionRoute.POST(request({ subscription: { ...subscription, endpoint } }))).status).toBe(400);
    }
    const invalid = { ...subscription, keys: { ...subscription.keys, p256dh: Buffer.alloc(65).toString("base64url") } };
    expect((await subscriptionRoute.POST(request({ subscription: invalid }))).status).toBe(400);
    expect((await subscriptionRoute.POST(request({ large: "a".repeat(9000) }))).status).toBe(413);
    expect(await all("SELECT binding FROM gate_push_subscription")).toHaveLength(0);
  });

  it("allows one owner under simultaneous registrations and never transfers or removes someone else's browser", async () => {
    const a = await login(), b = await login("usr_kulkarni"), sub = device();
    const results = await Promise.allSettled([a, b].map(({ session, me }) => storeGateSubscription(session, me.residency!.id, sub, false)));
    expect(results.filter(x => x.status === "fulfilled")).toHaveLength(1);
    expect(results.find(x => x.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    const isA = results[0].status === "fulfilled";
    const owner = isA ? a : b, other = isA ? b : a;
    const second = await storeGateSubscription(other.session, other.me.residency!.id, sub, true);
    expect(second).toBeNull();
    const { removeGateSubscription } = await import("@/lib/gate-push");
    await removeGateSubscription(other.session, sub.endpoint);
    expect(await storeGateSubscription(owner.session, owner.me.residency!.id, sub, true)).toEqual(expect.any(String));
  });

  it("delivers only encrypted, actionable references for a committed ticket to its resident's active devices", async () => {
    const a = await login(), second = await login(), other = await login("usr_kulkarni");
    const devices = [device(), device(), device()];
    const owners = [a, second, other];
    const bindings = await Promise.all(owners.map(({ session, me }, i) => storeGateSubscription(session, me.residency!.id, devices[i], false)));
    const generate = vi.spyOn(webpush, "generateRequestDetails");
    let committedDeliveries = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      // This also rejects if delivery still runs inside logVisit's transaction.
      await inTransaction(() => run("SELECT 1"));
      committedDeliveries++;
      return new Response(null, { status: 201 });
    }));
    const guard = await login("usr_guard_green");
    const id = await logVisit(guard.me, { kind: "delivery", name: "Private name", residencyId: a.me.residency!.id });
    const destinations = vi.mocked(fetch).mock.calls.map(([url]) => url);
    expect(committedDeliveries).toBe(2);
    expect(destinations.sort()).toEqual([devices[0].endpoint, devices[1].endpoint].sort());
    expect(generate.mock.calls.map(([, body]) => JSON.parse(String(body)))).toEqual(expect.arrayContaining(bindings.slice(0, 2).map(binding => ({
      type: "gate_request", visitId: id, expiresAt: expect.any(String), binding,
    }))));
    for (const [, options] of vi.mocked(fetch).mock.calls) {
      const headers = new Headers(options?.headers);
      expect(headers.get("content-encoding")).toBe("aes128gcm");
      expect(headers.get("urgency")).toBe("high");
      expect(Buffer.from(options!.body as Uint8Array).includes(Buffer.from(id))).toBe(false);
      expect(options?.redirect).toBe("error");
    }
    expect(await gatePushBindingMatches(a.session, bindings[0], id)).toBe(true);
    expect(await gatePushBindingMatches(a.session, bindings[1], id)).toBe(false);
    expect(await gatePushBindingMatches(other.session, bindings[2], id)).toBe(false);
  });

  it("suppresses expired sessions, revoked flat access, signed-out devices, and expired or answered tickets", async () => {
    const a = await login(), sub = device();
    const binding = await storeGateSubscription(a.session, a.me.residency!.id, sub, false);
    const guard = await login("usr_guard_green");
    const id = await logVisit(guard.me, { kind: "guest", name: "Guest", residencyId: a.me.residency!.id });
    const counts = async (sql: string, ...args: string[]) => {
      vi.mocked(fetch).mockClear();
      await run(sql, ...args);
      await sendGatePush(id, 30);
      expect(fetch).not.toHaveBeenCalled();
    };
    await counts("UPDATE gate_visit SET status = 'approved' WHERE id = ?", id);
    await counts("UPDATE gate_visit SET status = 'pending',createdAt = '2000-01-01' WHERE id = ?", id);
    await run("UPDATE gate_visit SET createdAt = ? WHERE id = ?", new Date().toISOString(), id);
    await counts("UPDATE session SET expiresAt = '2000-01-01' WHERE token = ?", a.session);
    expect(await gatePushBindingMatches(a.session, binding, id)).toBe(false);
    await run("UPDATE session SET expiresAt = '2099-01-01' WHERE token = ?", a.session);
    await counts("UPDATE residency SET status = 'revoked' WHERE id = ?", a.me.residency!.id);
    expect(await gatePushBindingMatches(a.session, binding, id)).toBe(false);
    await run("UPDATE residency SET status = 'verified' WHERE id = ?", a.me.residency!.id);
    const signedIn = await login();
    await storeGateSubscription(signedIn.session, signedIn.me.residency!.id, device(), false);
    await destroySession();
    expect(await one("SELECT binding FROM gate_push_subscription WHERE sessionId = ?", signedIn.session)).toBeNull();
  });

  it("drops retired endpoints by binding and preserves the in-app ticket on provider failure", async () => {
    const a = await login(), b = await login();
    const binding = await storeGateSubscription(a.session, a.me.residency!.id, device(), false);
    const retired = device();
    await storeGateSubscription(b.session, b.me.residency!.id, retired, false);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === retired.endpoint) return new Response(null, { status: 410 });
      throw new Error("delivery unavailable");
    }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const guard = await login("usr_guard_green");
    const id = await logVisit(guard.me, { kind: "guest", name: "A guest", residencyId: a.me.residency!.id });
    expect(await all("SELECT binding FROM gate_push_subscription")).toEqual([{ binding }]);
    expect(await one("SELECT status FROM gate_visit WHERE id = ?", id)).toEqual({ status: "pending" });
    expect(await one("SELECT userId FROM notification WHERE gateVisitId = ?", id)).toEqual({ userId: a.me.user.id });
  });
});
