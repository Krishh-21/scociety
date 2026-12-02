import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync("public/gate-alerts-sw.js", "utf8");
const origin = "https://jodo.example";
const request = () => ({ type: "gate_request", binding: "opaque-device-binding", visitId: "visit-9",
  expiresAt: new Date(Date.now() + 60_000).toISOString() });
type Notice = { tag: string; data: ReturnType<typeof request> & { actionable?: boolean }; silent?: boolean };

function browser() {
  const cache = new Map<string, Response>();
  const notices: { tag: string; close: () => void }[] = [];
  const show = vi.fn(async (_title: string, _options: Notice) => {});
  const open = vi.fn();
  const fetch = vi.fn(async (path: string, options: RequestInit) => {
    const info = request();
    if (path.startsWith("/api/gate-alerts/ticket?")) return Response.json({ ...info, visitorName: "Asha", flat: "B-402", kind: "guest" });
    if (path === "/api/gate-alerts/decision") return Response.json({ ok: true, status: JSON.parse(String(options.body)).decision });
    throw Error(path);
  });
  let handlers: Record<string, (event: object) => void>;
  function restart() {
    handlers = {};
    const self = { addEventListener: (key: string, fn: (event: object) => void) => { handlers[key] = fn; },
      location: new URL(origin), clients: { matchAll: async () => [], openWindow: open },
      registration: { getNotifications: async () => notices, showNotification: show } };
    runInNewContext(source, {
      self, fetch, URL, URLSearchParams, AbortController, Response, setTimeout, clearTimeout,
      caches: { open: async () => ({
        match: async (path: string) => cache.get(path)?.clone(),
        put: async (path: string, value: Response) => cache.set(path, value),
      }) },
    });
  }
  function fire(name: string, fields: object) {
    let pending!: Promise<unknown>;
    handlers[name]({ ...fields, waitUntil: (promise: Promise<unknown>) => { pending = promise; } });
    return pending;
  }
  const push = (info = request()) => fire("push", { data: { json: () => info } });
  const click = (action: string, notice: Notice) => fire("notificationclick", {
    action, notification: { ...notice, close: vi.fn() },
  });
  restart();
  return { fetch, show, open, push, click, restart, notices, fire };
}

describe("gate push notifications", () => {
  it("looks up the resident's ticket before offering both decisions", async () => {
    const b = browser();
    await b.push();
    expect(b.fetch).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/gate-alerts\/ticket\?/),
      expect.objectContaining({ credentials: "same-origin", cache: "no-store", redirect: "error" }));
    expect(b.show).toHaveBeenCalledWith("Visitor at the gate", expect.objectContaining({
      body: "Guest · Asha · Flat B-402", actions: [{ action: "approved", title: "Approve entry" }, { action: "denied", title: "Deny entry" }],
      data: expect.objectContaining({ actionable: true }), silent: false,
    }));
  });

  it.each(["approved", "denied"])("records %s without navigating and accepts only the first click", async (decision) => {
    const b = browser();
    await b.push();
    const notice = b.show.mock.calls[0][1];
    await Promise.all([b.click(decision, notice), b.click(decision === "approved" ? "denied" : "approved", notice)]);
    b.restart();
    await b.click(decision, notice);
    expect(b.fetch.mock.calls.filter(([path]) => path.endsWith("/decision"))).toHaveLength(1);
    expect(b.fetch).toHaveBeenCalledWith("/api/gate-alerts/decision", expect.objectContaining({
      method: "POST", body: JSON.stringify({ visitId: "visit-9", binding: "opaque-device-binding", decision }),
    }));
    expect(b.show).toHaveBeenLastCalledWith(decision === "approved" ? "Entry approved" : "Entry denied",
      expect.objectContaining({ silent: true, tag: notice.tag }));
    expect(b.open).not.toHaveBeenCalled();
  });

  it("suppresses redeliveries after dismissal and a worker restart", async () => {
    const b = browser();
    await Promise.all([b.push(), b.push()]);
    b.restart();
    await b.push();
    expect(b.fetch).toHaveBeenCalledTimes(1);
    expect(b.show).toHaveBeenCalledTimes(1);
  });

  it("rejects expired or malformed events before looking up a ticket", async () => {
    const b = browser();
    await b.push({ ...request(), expiresAt: new Date(Date.now() - 10_000).toISOString() });
    await b.push({ ...request(), visitId: "../other" });
    expect(b.fetch).not.toHaveBeenCalled();
    expect(b.show).not.toHaveBeenCalled();
  });

  it.each([401, 403, 404, 409, 410])("suppresses the notification when the ticket lookup returns %i", async (status) => {
    const b = browser();
    b.fetch.mockResolvedValueOnce(new Response(null, { status }));
    await b.push();
    expect(b.show).not.toHaveBeenCalled();
  });

  it("offers only an open link when visitor details cannot be verified", async () => {
    const b = browser();
    b.fetch.mockRejectedValueOnce(new TypeError("offline"));
    await b.push();
    const notice = b.show.mock.calls[0][1];
    expect(notice).not.toHaveProperty("actions");
    await b.click("approved", notice);
    expect(b.fetch).toHaveBeenCalledTimes(1);
    await b.click("", notice);
    expect(b.open).toHaveBeenCalledWith(origin + "/society/visitors#visit-visit-9");
  });

  it.each([[409, "Entry request closed"], [403, "Sign in to review the gate"], [503, "Decision unconfirmed"]])(
    "shows a quiet result for decision response %i with no navigation or automatic retry", async (status, title) => {
      const b = browser();
      await b.push();
      const notice = b.show.mock.calls[0][1];
      b.fetch.mockResolvedValueOnce(new Response(null, { status: Number(status) }));
      await b.click("denied", notice);
      await b.click("approved", notice);
      expect(b.fetch).toHaveBeenCalledTimes(2);
      expect(b.show).toHaveBeenLastCalledWith(title, expect.objectContaining({ silent: true }));
      expect(b.open).not.toHaveBeenCalled();
    });

  it("declines to submit an old action when its ticket has expired", async () => {
    const b = browser();
    await b.push();
    const notice = b.show.mock.calls[0][1];
    await b.click("approved", { ...notice, data: { ...notice.data, expiresAt: new Date(0).toISOString() } });
    expect(b.fetch).toHaveBeenCalledTimes(1);
    expect(b.show).toHaveBeenLastCalledWith("Entry request expired", expect.objectContaining({ silent: true }));
  });

  it("dismisses this site's gate alerts on resident sign-out", async () => {
    const b = browser();
    const active = { tag: "jodo-gate-123", close: vi.fn() };
    const unrelated = { tag: "other-feature", close: vi.fn() };
    b.notices.push(active, unrelated);
    await b.fire("message", { origin: "https://wrong.example", data: { type: "jodo-gate-signout" } });
    expect(active.close).not.toHaveBeenCalled();
    await b.fire("message", { origin, data: { type: "jodo-gate-signout" } });
    expect(active.close).toHaveBeenCalledTimes(1);
    expect(unrelated.close).not.toHaveBeenCalled();
  });
});
