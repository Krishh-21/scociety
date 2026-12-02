import { gatePushBindingMatches } from "@/lib/gate-push";
import { GATE_TICKET_WINDOW_MINUTES, residentPendingVisits } from "@/lib/society-gate";
import { alertResident, isAlertId, json } from "../http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const visitId = params.get("visitId");
  const binding = params.get("binding");
  if (!isAlertId(visitId) || !isAlertId(binding)) return json({ error: "Invalid gate alert." }, 400);
  const resident = await alertResident();
  if (resident instanceof Response) return resident;
  if (!(await gatePushBindingMatches(resident.sessionId, binding, visitId))) {
    return json({ error: "This alert is no longer linked to your signed-in flat." }, 403);
  }
  const visits = await residentPendingVisits(resident.me);
  const ticket = visits.find(visit => visit.id === visitId);
  if (!ticket) return json({ error: "This visitor is no longer waiting for an answer." }, 410);
  return json({
    visitId, visitorName: ticket.visitorName, kind: ticket.kind, flat: ticket.flat,
    expiresAt: new Date(Date.parse(ticket.createdAt) + GATE_TICKET_WINDOW_MINUTES * 60_000).toISOString(),
  });
}
