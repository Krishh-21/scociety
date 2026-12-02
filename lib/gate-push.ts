import { createECDH, createHash, ECDH, randomUUID } from "node:crypto";
import webpush, { type PushSubscription } from "web-push";
import { all, inTransaction, one, run } from "./db";

export class GatePushError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function vapidDetails() {
  const { GATE_PUSH_PUBLIC_KEY: publicKey, GATE_PUSH_PRIVATE_KEY: privateKey, GATE_PUSH_SUBJECT: subject } = process.env;
  if (!publicKey || !privateKey || !subject) return null;
  try {
    const contact = new URL(subject);
    if (!["https:", "mailto:"].includes(contact.protocol) || contact.username || contact.password) return null;
    const curve = createECDH("prime256v1");
    curve.setPrivateKey(Buffer.from(privateKey, "base64url"));
    if (curve.getPublicKey("base64url") !== publicKey || !validKey(privateKey, 32)) return null;
    return { publicKey, privateKey, subject };
  } catch { return null; }
}

export const gatePushPublicKey = () => vapidDetails()?.publicKey ?? null;

function validKey(key: unknown, bytes: number): key is string {
  if (typeof key !== "string" || key.length !== Math.ceil(bytes * 4 / 3)) return false;
  const decoded = Buffer.from(key, "base64url");
  return decoded.length === bytes && decoded.toString("base64url") === key;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function pushEndpoint(raw: unknown) {
  const invalid = () => new GatePushError(400, "This browser’s push service is not supported.");
  if (typeof raw !== "string" || raw.length > 4096) throw invalid();
  let url: URL;
  try { url = new URL(raw); } catch { throw invalid(); }
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash || url.href !== raw) throw invalid();
  const allowed = (url.hostname === "fcm.googleapis.com" && /^\/(fcm\/send|wp)\/.+/.test(url.pathname)) ||
    (url.hostname === "updates.push.services.mozilla.com" && /^\/wpush\/v[12]\/.+/.test(url.pathname)) ||
    (url.hostname === "web.push.apple.com" && url.pathname.length > 1) ||
    (url.hostname.endsWith(".notify.windows.com") && /^\/w\//.test(url.pathname));
  if (!allowed) throw invalid();
  return raw;
}

function parseSubscription(input: unknown): PushSubscription & { expiresAt: string | null } {
  if (!record(input) || !record(input.keys)) throw new GatePushError(400, "Invalid browser subscription.");
  const endpoint = pushEndpoint(input.endpoint);
  const { p256dh, auth } = input.keys;
  if (!validKey(p256dh, 65) || !validKey(auth, 16)) throw new GatePushError(400, "Invalid browser subscription keys.");
  try {
    const point = Buffer.from(p256dh, "base64url");
    if (point[0] !== 4) throw new Error();
    ECDH.convertKey(point, "prime256v1");
  } catch { throw new GatePushError(400, "Invalid browser subscription keys."); }
  let expiresAt = null;
  if (input.expirationTime != null) {
    const time = input.expirationTime;
    if (typeof time !== "number" || !Number.isSafeInteger(time) || !(time > Date.now()) || time > 253402300799999) {
      throw new GatePushError(400, "This browser subscription has expired or has an invalid expiry.");
    }
    expiresAt = new Date(time).toISOString();
  }
  return { endpoint, keys: { p256dh, auth }, expiresAt };
}

const endpointHash = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex");
const ACTIVE_HOST =
  `JOIN session s ON s.token = p.sessionId
   JOIN residency r ON r.id = p.residencyId AND r.userId = s.userId
   JOIN user u ON u.id = r.userId
   WHERE s.expiresAt > ? AND (p.expiresAt IS NULL OR p.expiresAt > ?)
     AND r.status = 'verified' AND u.role IN ('resident','secretary')`;
const HOST_VISIT = "v.residencyId = r.id AND v.residentId = r.userId AND v.societyId = r.societyId AND v.flat = r.flat";

export async function storeGateSubscription(sessionId: string, residencyId: string, input: unknown, checkOnly: boolean) {
  const { endpoint, keys, expiresAt } = parseSubscription(input);
  const hash = endpointHash(endpoint);
  return inTransaction(async () => {
    const now = new Date().toISOString();
    const active = await one(
      `SELECT 1 FROM session s JOIN residency r ON r.userId = s.userId JOIN user u ON u.id = s.userId
       WHERE s.token = ? AND s.expiresAt > ? AND r.id = ? AND r.status = 'verified' AND u.role IN ('resident','secretary')`,
      sessionId, now, residencyId,
    );
    if (!active) throw new GatePushError(403, "Sign in with a verified flat to turn on gate alerts.");
    const existing = await one<{ sessionId: string; residencyId: string; binding: string; p256dh: string; auth: string; expiresAt: string | null }>(
      "SELECT sessionId, residencyId, binding, p256dh, auth, expiresAt FROM gate_push_subscription WHERE endpointHash = ?", hash,
    );
    if (existing) {
      const matches = existing.sessionId === sessionId && existing.residencyId === residencyId &&
        existing.p256dh === keys.p256dh && existing.auth === keys.auth;
      if (matches && (!existing.expiresAt || existing.expiresAt > now)) return existing.binding;
      if (checkOnly) return null;
      throw new GatePushError(409, "Create a new browser subscription for this sign-in.");
    }
    if (checkOnly) return null;
    const count = await one<{ count: number | string }>(
      `SELECT COUNT(*) AS count FROM gate_push_subscription p ${ACTIVE_HOST} AND r.id = ?`, now, now, residencyId,
    );
    if (Number(count?.count) >= 12) throw new GatePushError(429, "Turn off gate alerts on an unused device before adding another.");
    const binding = randomUUID();
    await run(`INSERT INTO gate_push_subscription (endpointHash, binding, sessionId, residencyId, endpoint, p256dh, auth, expiresAt)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, hash, binding, sessionId, residencyId, endpoint, keys.p256dh, keys.auth, expiresAt);
    return binding;
  });
}

export async function removeGateSubscription(sessionId: string, endpoint: unknown) {
  await run("DELETE FROM gate_push_subscription WHERE sessionId = ? AND endpointHash = ?", sessionId, endpointHash(pushEndpoint(endpoint)));
}

/** A notification belongs to the still signed-in browser, and to this visit's current verified host. */
export async function gatePushBindingMatches(sessionId: string | null, binding: unknown, visitId: string) {
  if (!sessionId || typeof binding !== "string" || binding.length !== 36) return false;
  const now = new Date().toISOString();
  return !!(await one(
    `SELECT 1 FROM gate_push_subscription p JOIN gate_visit v ON v.id = ?
     ${ACTIVE_HOST} AND ${HOST_VISIT} AND p.binding = ? AND p.sessionId = ?`, visitId, now, now, binding, sessionId,
  ));
}

type PushTarget = { binding: string; endpoint: string; p256dh: string; auth: string; createdAt: string };

/** Called after the gate transaction commits. Provider failure must leave the resident's in-app ticket intact. */
export async function sendGatePush(visitId: string, windowMinutes: number) {
  const vapid = vapidDetails();
  if (!vapid) return;
  const now = new Date().toISOString();
  const cutoff = new Date(Date.now() - windowMinutes * 60000).toISOString();
  try {
    const targets = await all<PushTarget>(
      `SELECT p.binding, p.endpoint, p.p256dh, p.auth, v.createdAt
       FROM gate_push_subscription p JOIN gate_visit v ON v.id = ? ${ACTIVE_HOST}
       AND ${HOST_VISIT} AND v.status = 'pending' AND v.cancelledAt IS NULL AND v.createdAt > ?`,
      visitId, now, now, cutoff,
    );
    await Promise.all(targets.map(async (target) => {
      const expiry = Date.parse(target.createdAt) + windowMinutes * 60000;
      const ttl = Math.floor((expiry - Date.now()) / 1000);
      if (ttl < 1) return;
      const payload = { type: "gate_request", visitId, expiresAt: new Date(expiry).toISOString(), binding: target.binding };
      try {
        const endpoint = pushEndpoint(target.endpoint);
        const request = webpush.generateRequestDetails(
          { endpoint, keys: { auth: target.auth, p256dh: target.p256dh } }, JSON.stringify(payload),
          { TTL: ttl, urgency: "high", vapidDetails: vapid },
        );
        const result = await fetch(endpoint, {
          method: "POST", headers: Object.fromEntries(Object.entries(request.headers).map(([k, v]) => [k, String(v)])),
          body: new Uint8Array(request.body), redirect: "error", signal: AbortSignal.timeout(4000), cache: "no-store",
        });
        await result.body?.cancel();
        if (result.status === 404 || result.status === 410) {
          await run("DELETE FROM gate_push_subscription WHERE binding = ?", target.binding);
        } else if (!result.ok) {
          console.warn("Gate push provider returned HTTP", result.status);
        }
      } catch { console.warn("Gate push delivery unavailable"); }
    }));
  } catch { console.warn("Gate push subscriptions unavailable"); }
}
