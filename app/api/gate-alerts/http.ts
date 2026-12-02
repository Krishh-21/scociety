import { getMe, currentSessionId } from "@/lib/session";
import { requireSocietyMember, SocietyAccessError } from "@/lib/society-access";

export function json(body: object, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", "Vary": "Cookie" },
  });
}

export function isAlertId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

export async function alertResident() {
  const sessionId = await currentSessionId();
  const me = sessionId ? await getMe() : null;
  if (!sessionId || !me) return json({ error: "Sign in to respond to your gate." }, 401);
  try {
    requireSocietyMember(me);
  } catch (error) {
    if (error instanceof SocietyAccessError) return json({ error: error.message }, 403);
    throw error;
  }
  return { me, sessionId };
}
