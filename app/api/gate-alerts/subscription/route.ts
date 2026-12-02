import { GatePushError, gatePushPublicKey, removeGateSubscription, storeGateSubscription } from "@/lib/gate-push";
import { alertResident, json } from "../http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function jsonBody(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin) throw new GatePushError(403, "Open JODO to manage alerts.");
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new GatePushError(415, "Send a JSON request.");
  }
  const maxBytes = 8192;
  if (Number(req.headers.get("content-length")) > maxBytes) throw new GatePushError(413, "Subscription is too large.");
  const reader = req.body?.getReader();
  if (!reader) throw new GatePushError(400, "Invalid subscription request.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new GatePushError(413, "Subscription is too large.");
      }
      chunks.push(value);
    }
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    return data as Record<string, unknown>;
  } catch (error) {
    if (error instanceof GatePushError) throw error;
    throw new GatePushError(400, "Invalid subscription request.");
  } finally {
    reader.releaseLock();
  }
}

async function subscription(req: Request) {
  try {
    const resident = await alertResident();
    if (resident instanceof Response) return resident;
    const { me, sessionId } = resident;
    if (req.method === "GET") return json({ publicKey: gatePushPublicKey() });
    const body = await jsonBody(req);
    if (req.method === "DELETE") {
      await removeGateSubscription(sessionId, body.endpoint);
      return json({ ok: true });
    }
    if (!gatePushPublicKey()) throw new GatePushError(503, "Phone alerts are unavailable at the moment.");
    const binding = await storeGateSubscription(sessionId, me.residency!.id, body.subscription, body.check === true);
    return json({ binding });
  } catch (error) {
    if (error instanceof GatePushError) return json({ error: error.message }, error.status);
    return json({ error: "Could not update gate alerts. Please try again." }, 503);
  }
}

export const GET = subscription;
export const POST = subscription;
export const DELETE = subscription;
