import { decideVisit, GateAlertAccessError, GateError } from "@/lib/society-gate";
import { alertResident, isAlertId, json } from "../http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return json({ error: "Open the alert from JODO." }, 403);
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return json({ error: "Expected a JSON gate decision." }, 415);
  }
  const data = await request.json().catch(() => null);
  if (!data || !isAlertId(data.visitId) || !isAlertId(data.binding)
      || (data.decision !== "approved" && data.decision !== "denied")) {
    return json({ error: "Choose Approve or Deny on a valid gate alert." }, 400);
  }
  const resident = await alertResident();
  if (resident instanceof Response) return resident;
  try {
    await decideVisit(resident.me, data.visitId, data.decision, undefined, {
      sessionId: resident.sessionId, binding: data.binding,
    });
    return json({ ok: true, status: data.decision });
  } catch (error) {
    if (error instanceof GateAlertAccessError) return json({ error: error.message }, 403);
    if (error instanceof GateError) return json({ error: error.message }, 409);
    throw error;
  }
}
