import { sendSignInCode } from "@/app/actions";
import { isDemoMode } from "@/lib/auth-mode";
import { one } from "@/lib/db";
import { listNotifications } from "@/lib/notify";
import { normalizePhone, smsAuth } from "@/lib/phone-auth";
import {
  claimResidency, findOrCreateUser, getNativeMember, issueSession, ResidencyError, revokeNativeSession,
  signInDestination, societies, type Me,
} from "@/lib/session";
import { SocietyAccessError } from "@/lib/society-access";
import { createComplaint, listComplaints, ComplaintError } from "@/lib/society-complaints";
import { listSocietyAmenities, listSocietyNotices } from "@/lib/society-community";
import { listFinanceBills } from "@/lib/society-finance";
import {
  createGuestPass, decideVisit, GateError, gateDirectory, guardVisits, logVisit, recordVisitMovement, residentVisits,
} from "@/lib/society-gate";

export const dynamic = "force-dynamic";

const demoAccounts = [
  { label: "Resident", phone: "9000000001" },
  { label: "Committee", phone: "9000000002" },
  { label: "Gate staff", phone: "9000000098" },
];

function localDemo() {
  return isDemoMode() && process.env.JODO_NATIVE_DEMO === "1" && process.env.VERCEL !== "1" && !process.env.DATABASE_URL;
}

function reply(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

function bearer(request: Request) {
  return request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
}

async function workspace(me: Me, section: string) {
  if (section === "account") return { role: me.user.role, name: me.user.name, residency: me.residency };
  if (me.user.role === "guard" && section === "gate") {
    return { visits: await guardVisits(me), directory: await gateDirectory(me) };
  }
  if (!["resident", "secretary"].includes(me.user.role)) return null;
  if (section === "join") return { societies: await societies(), residency: me.residency };
  if (me.residency?.status !== "verified") return null;
  const societyId = me.residency.societyId;
  switch (section) {
    case "home": return {
      visits: (await residentVisits(me)).filter(visit => visit.status === "pending"),
      notices: await listSocietyNotices(societyId, 3),
    };
    case "gate": return { visits: await residentVisits(me) };
    case "society": return { notices: await listSocietyNotices(societyId, 40), amenities: await listSocietyAmenities(societyId, me.user.id) };
    case "dues": return { bills: await listFinanceBills(me, "mine") };
    case "helpdesk": return { complaints: await listComplaints(me) };
    case "inbox": return { notifications: await listNotifications(me.user.id) };
    default: return null;
  }
}

export async function GET(request: Request) {
  const section = new URL(request.url).searchParams.get("section") ?? "account";
  if (section === "config") return reply({ demoAccounts: localDemo() ? demoAccounts : [], sms: !isDemoMode() && !!smsAuth(), captcha: !!process.env.JODO_TURNSTILE_SITE_KEY?.trim() });
  const member = await getNativeMember(bearer(request));
  if (!member) return reply({ error: "Sign in again to open JODO." }, 401);
  try {
    const data = await workspace(member, section);
    return data ? reply(data) : reply({ error: "This section is unavailable for your account." }, 403);
  } catch (error) {
    if (error instanceof SocietyAccessError) return reply({ error: error.message }, 403);
    throw error;
  }
}

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({ error: "Expected JSON." }, 415);
  const reader = request.body?.getReader();
  if (!reader) return reply({ error: "Invalid request." }, 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 12_288) { await reader.cancel(); return reply({ error: "Request too large." }, 413); }
    chunks.push(value);
  }
  let body: Record<string, unknown>;
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    body = value;
  } catch { return reply({ error: "Invalid request." }, 400); }
  const value = (key: string) => typeof body[key] === "string" ? body[key] as string : "";
  const action = value("action");
  const phone = normalizePhone(value("phone"));
  if (action === "demo") {
    if (!localDemo() || !phone || !demoAccounts.some(account => account.phone === phone)) return reply({ error: "Demo sign-in is unavailable." }, 403);
    const user = await one<{ id: string }>("SELECT id FROM user WHERE phone = ?", phone);
    return user ? reply({ token: await issueSession(user.id) }) : reply({ error: "This sample account is unavailable." }, 404);
  }
  if (action === "send") {
    const form = new FormData();
    form.set("phone", value("phone"));
    form.set("cf-turnstile-response", value("captcha"));
    const result = await sendSignInCode({}, form);
    return result.error ? reply({ error: result.error }, 400) : reply({ ok: true });
  }
  if (action === "verify") {
    const auth = isDemoMode() ? null : smsAuth();
    if (!auth) return reply({ error: "SMS sign-in is unavailable." }, 503);
    const code = value("code");
    if (!phone || !/^\d{6}$/.test(code)) return reply({ error: "Enter your phone number and the six-digit SMS code." }, 400);
    const { data, error } = await auth.verifyOtp({ phone: "+91" + phone, token: code, type: "sms" });
    if (error?.status === 429) return reply({ error: "Too many attempts. Try again later." }, 429);
    if (error || !data.session || !data.user?.phone_confirmed_at || normalizePhone(data.user.phone) !== phone) {
      return reply({ error: "This code could not be verified. Request a new code if it expired." }, 401);
    }
    const user = await findOrCreateUser(phone);
    if (!(await signInDestination(user))) return reply({ error: "This account has no active access." }, 403);
    return reply({ token: await issueSession(user.id) });
  }
  const token = bearer(request);
  const me = await getNativeMember(token);
  if (!me) return reply({ error: "Sign in again to open JODO." }, 401);
  try {
    switch (action) {
      case "signout": await revokeNativeSession(token); return reply({ ok: true });
      case "claim": {
        const type = value("type");
        if (!["resident", "secretary"].includes(me.user.role) || (type !== "owner" && type !== "tenant")) return reply({ error: "Choose owner or tenant." }, 400);
        await claimResidency({ userId: me.user.id, name: value("name"), societyId: value("societyId"), flat: value("flat"), type });
        return reply({ ok: true });
      }
      case "decide": await decideVisit(me, value("id"), value("decision")); return reply({ ok: true });
      case "arrival": await logVisit(me, { residencyId: value("residencyId"), kind: value("kind"), name: value("name") }); return reply({ ok: true });
      case "movement": await recordVisitMovement(me, value("id"), value("direction")); return reply({ ok: true });
      case "pass": return reply(await createGuestPass(me, value("name")));
      case "complaint": await createComplaint(me, value("category"), value("title"), value("detail")); return reply({ ok: true });
      default: return reply({ error: "Unknown action." }, 400);
    }
  } catch (error) {
    if (error instanceof SocietyAccessError) return reply({ error: error.message }, 403);
    if (error instanceof GateError || error instanceof ComplaintError || error instanceof ResidencyError) return reply({ error: error.message }, 409);
    throw error;
  }
}
