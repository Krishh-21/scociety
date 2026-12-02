import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions";
import AutoRefresh from "@/components/AutoRefresh";
import { AppHeader, Icon, NotificationBell, Phone, TabBar } from "@/components/ui";
import { unreadCount } from "@/lib/notify";
import { getMe, type Me } from "@/lib/session";
import { translator } from "@/lib/i18n";
import { requireSocietyGuard, requireSocietyMember, SocietyAccessError } from "@/lib/society-access";
import { mastButtonClass, SectionNav, StaffMasthead, StaffTally, StaffWorkspace, type SectionTone } from "@/components/StaffWorkspace";
import {
  committeeGateVisits, GATE_TICKET_WINDOW_MINUTES, gateDirectory, gateKindLabels, gateSummary, guardVisits, residentPasses, residentVisits,
  type GateStatus, type GateVisit,
} from "@/lib/society-gate";
import {
  CancelVisitForm, CreateGuestPassForm, LogVisitForm, RedeemGuestPassForm, RevokeGuestPassForm, VisitDecisionForm, VisitMovementForm,
} from "./VisitorForms";

export const dynamic = "force-dynamic";

const gateTime = new Intl.DateTimeFormat("en-IN", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
});

const visitStatus: Record<GateStatus, { label: string; style: string }> = {
  pending: { label: "Awaiting approval", style: "bg-warn-50 text-warn-600" },
  approved: { label: "Approved", style: "bg-brand-50 text-brand-700" },
  denied: { label: "Denied", style: "bg-danger-50 text-danger-600" },
  checked_in: { label: "Checked in", style: "bg-save-50 text-save-700" },
  checked_out: { label: "Checked out", style: "bg-canvas-alt text-ink-700" },
  cancelled: { label: "Cancelled", style: "bg-canvas-alt text-ink-700" },
  expired: { label: "Expired", style: "bg-canvas-alt text-ink-700" },
  host_unavailable: { label: "Host unavailable", style: "bg-canvas-alt text-ink-700" },
};

const mainClass = "flex flex-1 flex-col gap-5 px-4 py-4 pb-7 sm:px-6 lg:px-8";

const shiftDate = new Intl.DateTimeFormat("en-IN", {
  weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata",
});

function Stamp({ label, value }: { label: string; value: string }) {
  return (
    <span>
      {label} <time dateTime={value}>{gateTime.format(new Date(value))}</time>
    </span>
  );
}

function VisitCard({ id, visit, alert = false, children }: { id: string; visit: GateVisit; alert?: boolean; children?: ReactNode }) {
  const status = visitStatus[visit.status];
  return (
    <li
      id={id}
      tabIndex={-1}
      aria-labelledby={`${id}-name`}
      className={`jd-target block scroll-mt-28 focus-visible:ring-2 focus-visible:ring-brand-500 ${alert ? "jd-alert" : "card p-4"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {alert && <p className="jd-alert__kicker">Waiting at the gate</p>}
          <p id={`${id}-name`} className="text-[15px] font-extrabold break-words">{visit.visitorName}</p>
          <p className="mt-0.5 text-[13px] text-ink-500">
            {gateKindLabels[visit.kind]} · Flat {visit.flat}{visit.passId ? " · Guest pass" : ""}
          </p>
        </div>
        <span className={`pill shrink-0 ${status.style}`}>{visit.status === "expired" && visit.passId ? "Pass expired" : status.label}</span>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-ink-500">
        <Stamp label="Logged" value={visit.createdAt} />
        {visit.decidedAt && <Stamp label={visit.status === "denied" ? "Denied" : "Approved"} value={visit.decidedAt} />}
        {visit.checkedInAt && <Stamp label="In" value={visit.checkedInAt} />}
        {visit.checkedOutAt && <Stamp label="Out" value={visit.checkedOutAt} />}
        {visit.cancelledAt && <Stamp label="Cancelled" value={visit.cancelledAt} />}
      </div>
      {children}
    </li>
  );
}

function VisitList({
  id, title, description, visits, empty, live, action, heading: Heading = "h2", cardIdPrefix = "visit", alertPending = false, tone,
}: {
  id?: string;
  title: string;
  description?: string;
  visits: GateVisit[];
  empty?: string;
  live?: boolean;
  action?: (visit: GateVisit) => ReactNode;
  heading?: "h2" | "h3";
  cardIdPrefix?: string;
  /** Pending requests addressed to this resident get the alert treatment. */
  alertPending?: boolean;
  /** Staff register lanes get a coloured edge for how urgent they are. */
  tone?: SectionTone;
}) {
  if (!visits.length && !empty) return null;
  return (
    <section
      id={id} tabIndex={id ? -1 : undefined} data-tone={tone}
      className={`scroll-mt-28 space-y-2.5 ${tone ? "sw-lane" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <Heading className={Heading === "h3" && !tone ? "text-sm font-bold text-ink-700" : "jd-section-title"}>
          {title}
          {visits.length > 0 && <span className="ms-2 tnum text-ink-500 font-bold">{visits.length}</span>}
        </Heading>
        {live && <AutoRefresh intervalMs={6_000} />}
      </div>
      {description && <p className="text-[13px] text-ink-500">{description}</p>}
      {visits.length ? (
        <ul className="space-y-2.5">
          {visits.map((visit) => (
            <VisitCard
              key={visit.id}
              id={`${cardIdPrefix}-${visit.id}`}
              visit={visit}
              alert={alertPending && visit.status === "pending"}
            >
              {action?.(visit)}
            </VisitCard>
          ))}
        </ul>
      ) : (
        <p className="card p-4 text-sm text-ink-500">{empty}</p>
      )}
    </section>
  );
}

function SignOutButton({ className = "btn btn-quiet min-h-9 px-3 text-[13px]" }: { className?: string }) {
  return (
    <form action={signOut}>
      <button className={className}>Sign out</button>
    </form>
  );
}

async function renderGuardDesk(me: Me) {
  const { societyId, societyName } = await requireSocietyGuard(me);
  const now = new Date();
  const [flats, visits, { visitorsToday }] = await Promise.all([
    gateDirectory(me), guardVisits(me, now), gateSummary(societyId, now),
  ]);
  const inside = visits.filter(({ status }) => status === "checked_in");
  const approved = visits.filter(({ status }) => status === "approved");
  const pending = visits.filter(({ status }) => status === "pending");
  const history = visits.filter(({ status }) => status !== "checked_in" && status !== "approved" && status !== "pending");

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const primary = approved.length
    ? { href: "#gate-ready", label: `Check in ${plural(approved.length, "approved visitor")}`, urgent: true }
    : { href: "#log-arrival", label: "Log an arrival" };

  return (
    <StaffWorkspace role="guard">
      <StaffMasthead
        role="Gate shift register"
        title={societyName}
        context={shiftDate.format(now)}
        actions={<SignOutButton className={mastButtonClass} />}
        primary={primary}
        tally={
          <StaffTally
            label="Gate right now"
            items={[
              { label: "approved to enter", value: approved.length, urgent: true, href: "#gate-ready" },
              { label: "waiting for resident", value: pending.length, href: "#gate-waiting" },
              { label: "on site", value: inside.length, href: "#gate-on-site" },
              { label: visitorsToday === 1 ? "arrival today" : "arrivals today", value: visitorsToday },
            ]}
          />
        }
      />
      <SectionNav
        label="Gate desk sections"
        items={[
          { href: "#log-arrival", label: "Log arrival" },
          { href: "#redeem-pass", label: "Guest pass" },
          { href: "#gate-ready", label: "Ready", count: approved.length, urgent: true },
          { href: "#gate-waiting", label: "Waiting", count: pending.length },
          { href: "#gate-on-site", label: "On site", count: inside.length },
          { href: "#gate-history", label: "Recent" },
        ]}
      />
      <main className="sw-body">
        <div className="sw-guard">
          <div className="sw-guard__desk">
            <section id="log-arrival" tabIndex={-1} aria-labelledby="log-arrival-title" className="sw-desk">
              <h2 id="log-arrival-title" className="sw-desk__title">Log an arrival</h2>
              <p className="sw-desk__note">
                Allow {GATE_TICKET_WINDOW_MINUTES} minutes for a reply. Approval lasts {GATE_TICKET_WINDOW_MINUTES} minutes. If offline or unanswered, call the flat by phone or intercom.
              </p>
              <LogVisitForm flats={flats} />
            </section>
            <section id="redeem-pass" tabIndex={-1} aria-labelledby="redeem-pass-title" className="sw-desk">
              <h2 id="redeem-pass-title" className="sw-desk__title">Guest pass</h2>
              <p className="sw-desk__note">A guest with a valid pass already has approval.</p>
              <RedeemGuestPassForm />
            </section>
          </div>

          <div className="sw-guard__register">
            <div className="flex items-center justify-between gap-2">
              <h2 className="sw-section__title">Register</h2>
              <AutoRefresh intervalMs={6_000} />
            </div>
            <VisitList
              id="gate-ready" heading="h3" title="Ready to check in" visits={approved} tone="urgent"
              empty="No visitors ready to check in."
              action={(visit) => (
                <div className="flex flex-wrap items-start gap-x-2">
                  <VisitMovementForm visitId={visit.id} direction="in" />
                  <CancelVisitForm visitId={visit.id} />
                </div>
              )}
            />
            <VisitList
              id="gate-waiting" heading="h3" title="Waiting for resident" visits={pending} tone="attention"
              empty="No requests awaiting a reply."
              action={(visit) => <CancelVisitForm visitId={visit.id} />}
            />
            <VisitList
              id="gate-on-site" heading="h3" title="On site" visits={inside} tone="active"
              empty="Nobody is checked in right now."
              action={(visit) => <VisitMovementForm visitId={visit.id} direction="out" />}
            />
          </div>
        </div>
        <VisitList
          id="gate-history" title="Recent activity" visits={history}
          empty="No past visits."
        />
      </main>
    </StaffWorkspace>
  );
}

async function renderResidentVisitors(me: Me) {
  const residency = requireSocietyMember(me);
  const now = new Date();
  const [visits, passes, committeeActivity, unread] = await Promise.all([
    residentVisits(me, now),
    residentPasses(me),
    me.user.role === "secretary" ? committeeGateVisits(me, now) : null,
    unreadCount(me.user.id),
  ]);
  const pending = visits.filter(({ status }) => status === "pending");
  const history = visits.filter(({ status }) => status !== "pending");
  const at = now.toISOString();
  const passActivity = passes.map((pass) => ({
    ...pass,
    status: pass.usedAt ? "Used" : pass.revokedAt ? "Revoked" : pass.expiresAt <= at ? "Expired" : "Active",
  }));

  return (
    <Phone>
      <AppHeader
        brand title="Visitors" subtitle={`${residency.societyName} · Flat ${residency.flat}`}
        right={<NotificationBell unread={unread} />}
      />
      <main className={mainClass}>
        <VisitList
          id="gate-entry-requests" title="Entry requests" visits={pending} empty="No visitors waiting for your flat." live
          description={`Each request expires after ${GATE_TICKET_WINDOW_MINUTES} minutes. Once approved, the visitor has ${GATE_TICKET_WINDOW_MINUTES} minutes to check in.`}
          action={(visit) => <VisitDecisionForm visitId={visit.id} />} alertPending
        />
        <section id="invite-guest" tabIndex={-1} aria-labelledby="invite-guest-title" className="card space-y-3 p-4 sm:p-5 scroll-mt-28">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="w-10 h-10 shrink-0 rounded-xl bg-brand-50 text-brand-700 grid place-items-center">
              <Icon name="key" size={18} />
            </span>
            <div>
              <h2 id="invite-guest-title" className="jd-section-title">Invite a guest</h2>
              <p className="mt-1 text-[13px] text-ink-500">Create a pass for one guest to use at the gate within 24 hours.</p>
            </div>
          </div>
          <CreateGuestPassForm activePassIds={passActivity.filter(({ status }) => status === "Active").map(({ id }) => id)} />
        </section>
        {passActivity.length > 0 && (
          <section className="card p-4 sm:p-5">
            <h2 className="jd-section-title">Guest passes</h2>
            <ul className="mt-2 divide-y divide-line">
              {passActivity.map((pass) => {
                const { status } = pass;
                return (
                  <li key={pass.id} className="py-2.5 last:pb-0">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 break-words">
                        <p className="text-sm font-bold">{pass.guestName}</p>
                        <p className="text-[12px] text-ink-500">
                          <Stamp label={status === "Active" ? "Expires" : status} value={pass.usedAt ?? pass.revokedAt ?? pass.expiresAt} />
                        </p>
                      </div>
                      <span className={`pill ${status === "Active" ? "bg-save-50 text-save-700" : "bg-canvas-alt text-ink-700"}`}>{status}</span>
                    </div>
                    {status === "Active" && <RevokeGuestPassForm passId={pass.id} />}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <VisitList title="Visit activity" visits={history} />
        {committeeActivity && (
          <VisitList id="society-gate-activity" title="Society gate activity" visits={committeeActivity} empty="The gate has not logged any visits yet." cardIdPrefix="committee-visit" />
        )}
      </main>
      <TabBar active="visitors" t={translator(me.user.lang)} context={{ society: residency.societyName, flat: residency.flat }} />
    </Phone>
  );
}

export default async function VisitorsPage() {
  const me = await getMe();
  if (!me) redirect("/login");
  if ((me.user.role === "resident" || me.user.role === "secretary") && me.residency?.status !== "verified") redirect("/onboarding");

  try {
    return await (me.user.role === "guard" ? renderGuardDesk(me) : renderResidentVisitors(me));
  } catch (error) {
    if (!(error instanceof SocietyAccessError)) throw error;
    return (
      <Phone>
        <AppHeader title="Visitors" right={<SignOutButton />} />
        <main className="p-4">
          <p className="card p-4 text-sm text-ink-700">{error.message}</p>
        </main>
      </Phone>
    );
  }
}
