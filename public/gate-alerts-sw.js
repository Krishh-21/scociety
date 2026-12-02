/* Only Web Push and notification events are handled here. App pages stay on the network. */
const TICKETS = "/api/gate-alerts/ticket";
const DECISIONS = "/api/gate-alerts/decision";
const CACHE = "jodo-gate-alerts-v1";
const RECEIPTS = "/.jodo/gate-delivery-receipts";
const LABELS = { guest: "Guest", delivery: "Delivery", help: "Home help" };
const MAX_WINDOW = 30 * 60 * 1000;
let receipts = {};
let queue = Promise.resolve();

self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// A worker may receive two deliveries, or competing action clicks, before its first
// asynchronous handler has finished. Serialize the read/decision/write sequence.
function run(event, action) {
  const work = queue.then(action);
  queue = work.catch(() => {});
  event.waitUntil(work);
}

function requestInfo(value) {
  if (!value || typeof value.visitId !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(value.visitId) ||
      typeof value.binding !== "string" || !/^[a-zA-Z0-9_-]{12,160}$/.test(value.binding) ||
      typeof value.expiresAt !== "string" || !Number.isFinite(Date.parse(value.expiresAt))) return null;
  return { visitId: value.visitId, binding: value.binding, expiresAt: value.expiresAt };
}

function deliveryKey(info) {
  return info.binding + "." + info.visitId;
}

async function receipt(info) {
  try {
    const cached = await (await caches.open(CACHE)).match(RECEIPTS);
    if (cached) receipts = await cached.json();
  } catch { /* Memory still deduplicates this worker when local storage is unavailable. */ }
  for (const [key, record] of Object.entries(receipts)) {
    if (record.until <= Date.now()) delete receipts[key];
  }
  return receipts[deliveryKey(info)]?.state;
}

async function remember(info, state) {
  receipts[deliveryKey(info)] = { state, until: Math.min(Date.parse(info.expiresAt), Date.now() + MAX_WINDOW) };
  try {
    const cache = await caches.open(CACHE);
    await cache.put(RECEIPTS, new Response(JSON.stringify(receipts)));
  } catch { /* The OS notification tag also coalesces duplicate deliveries. */ }
}

function tag(info) {
  return "jodo-gate-" + info.visitId;
}

function ticketPath(info) {
  return "/society/visitors#visit-" + encodeURIComponent(info.visitId);
}

async function api(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    return await fetch(path, {
      ...options, signal: controller.signal, credentials: "same-origin", cache: "no-store",
      redirect: "error", referrerPolicy: "same-origin",
    });
  } finally { clearTimeout(timeout); }
}

// Service workers cannot play audio. A single visible tab may play the chime and
// acknowledge it; otherwise leave alert sound to the device's notification channel.
async function foregroundChime(info) {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const focused = clients.find((client) => client.focused && client.visibilityState === "visible");
  if (!focused) return false;
  const channel = new MessageChannel();
  const deadline = Date.now() + 1000;
  return new Promise((resolve) => {
    const done = (played) => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(played);
    };
    const timeout = setTimeout(() => done(false), deadline - Date.now());
    channel.port1.onmessage = (e) => done(e.data?.played === true);
    try { focused.postMessage({ type: "jodo-gate-chime", binding: info.binding, deadline }, [channel.port2]); }
    catch { done(false); }
  });
}

function show(info, title, body, options = {}) {
  return self.registration.showNotification(title, {
    tag: tag(info), data: info, icon: "/icon.svg", body, ...options,
  });
}

async function deliver(payload) {
  if (payload?.type !== "gate_request") return;
  const info = requestInfo(payload);
  if (!info || Date.parse(info.expiresAt) <= Date.now() || await receipt(info)) return;
  const existing = await self.registration.getNotifications();
  if (existing.some((entry) => entry.data?.visitId === info.visitId && entry.data?.binding === info.binding)) return;

  let ticket;
  try {
    const query = new URLSearchParams({ visitId: info.visitId, binding: info.binding });
    const response = await api(TICKETS + "?" + query);
    if ([401, 403, 404, 409, 410].includes(response.status)) return;
    if (response.ok) ticket = await response.json();
  } catch { /* A temporary connection failure can still offer a link to the log. */ }

  if (Date.parse(info.expiresAt) <= Date.now()) return;
  if (ticket?.visitId !== info.visitId || !Object.hasOwn(LABELS, ticket?.kind) ||
      !ticket.visitorName || !ticket.flat || !Number.isFinite(Date.parse(ticket.expiresAt))) {
    await show(info, "Gate update", "Open the visitor log to check your entry requests.");
  } else {
    if (Date.parse(ticket.expiresAt) <= Date.now()) return;
    if (Date.parse(ticket.expiresAt) < Date.parse(info.expiresAt)) info.expiresAt = ticket.expiresAt;
    const played = await foregroundChime(info);
    if (Date.parse(info.expiresAt) <= Date.now()) return;
    await show(info, "Visitor at the gate", LABELS[ticket.kind] + " · " + ticket.visitorName + " · Flat " + ticket.flat, {
      silent: played, tag: played ? "jodo-gate-quiet-" + info.visitId : tag(info), data: { ...info, actionable: true },
      actions: [{ action: "approved", title: "Approve entry" }, { action: "denied", title: "Deny entry" }],
    });
  }
  await remember(info, "shown");
}

self.addEventListener("push", (event) => {
  run(event, async () => {
    let payload;
    try { payload = event.data?.json(); } catch { return; }
    await deliver(payload);
  });
});

self.addEventListener("message", (event) => {
  if (event.origin !== self.location.origin || event.data?.type !== "jodo-gate-signout") return;
  run(event, async () => {
    for (const notice of await self.registration.getNotifications()) {
      if (notice.tag.startsWith("jodo-gate-")) notice.close();
    }
  });
});

async function openApp(path) {
  const target = new URL(path, self.location.origin);
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const existing = clients.find((client) => {
    const url = new URL(client.url);
    return url.origin === target.origin && url.pathname === target.pathname;
  });
  if (existing) {
    const destination = existing.url === target.href ? existing : await existing.navigate(target.href);
    if (destination) return destination.focus();
  }
  return self.clients.openWindow(target.href);
}

async function answer(info, decision, originalTag) {
  if (await receipt(info) === "answered") return;
  await remember(info, "answered");
  let title = "Decision unconfirmed";
  let body = "Open the entry ticket to check its current status.";
  if (Date.parse(info.expiresAt) <= Date.now()) {
    title = "Entry request expired";
  } else {
    try {
      const res = await api(DECISIONS, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitId: info.visitId, binding: info.binding, decision }) });
      if (res.ok) {
        const result = await res.json();
        if (result.ok === true && result.status === decision) {
          title = decision === "approved" ? "Entry approved" : "Entry denied";
          body = "The gate register has your decision.";
        }
      } else if ([404, 409, 410].includes(res.status)) {
        title = "Entry request closed";
      } else if ([401, 403].includes(res.status)) {
        title = "Sign in to review the gate";
        body = "Open JODO with the account for this flat.";
      }
    } catch { /* A response may be lost after the server has acted. Never retry a decision here. */ }
  }
  await show(info, title, body, { silent: true, tag: originalTag });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  run(event, async () => {
    const info = requestInfo(event.notification.data);
    if (!info) return;
    if (!event.action) return openApp(ticketPath(info));
    if (event.notification.data.actionable && ["approved", "denied"].includes(event.action)) {
      await answer(info, event.action, event.notification.tag);
    }
  });
});
