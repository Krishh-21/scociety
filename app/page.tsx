import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { isDemoMode } from "@/lib/auth-mode";
import { feed } from "@/lib/deals";
import { formatDate, timeAgo } from "@/lib/pricing";
import { getMe, type Me } from "@/lib/session";
import { listNotifications, unreadCount, type Notification } from "@/lib/notify";
import { translator, type T } from "@/lib/i18n";
import {
  formatSocietyDateTime, listSocietyAmenities, listSocietyMeetings, listSocietyNotices, listSocietyPolls,
} from "@/lib/society-community";
import {
  committeeGateVisits, gateKindLabels, gateSummary, residentPendingVisits, type GateVisit,
} from "@/lib/society-gate";
import { listMembershipRequests } from "@/lib/society-membership";
import { listSocietyGuards } from "@/lib/society-access";
import { COMPLAINT_STATUS, complaintPreview } from "@/lib/society-complaints";
import {
  financeDateLabel, financeMoney, financeMonthLabel, financeSummary, financeToday, listFinanceBills,
} from "@/lib/society-finance";
import {
  AppHeader, EmptyNote, Icon, type IconName, NotificationBell, Panel, Phone, TabBar,
} from "@/components/ui";
import {
  Desk, DeskCard, GateTicket, NextAction, SectionTitle, type Task, TaskStrip,
} from "@/components/ResidentWorkspace";
import AutoRefresh from "@/components/AutoRefresh";
import Landing from "@/components/Landing";
import { VisitDecisionForm } from "@/app/society/visitors/VisitorForms";
import { notificationArea, notificationHref } from "@/app/notifications/links";

export const dynamic = "force-dynamic";

const IST = "Asia/Kolkata";
const todayLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: IST });
const istHour = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: IST });

/** How many gate requests the dashboard answers inline before pointing to the full queue. */
const GATE_INLINE = 3;

export default async function HomePage() {
  const me = await getMe();
  // Signed out, "/" is the public landing page; signed in, it's your society.
  if (!me) return <Landing />;
  if (me.user.role === "vendor") redirect("/vendor");
  if (me.user.role === "ops") redirect("/ops");
  if (me.user.role === "guard") redirect("/society/visitors");
  if (me.residency?.status !== "verified") redirect("/onboarding");

  const t = translator(me.user.lang);
  const hour = Number(istHour.format(new Date()));
  const greeting =
    hour < 12 ? t("feed.goodMorning", "Good morning")
      : hour < 17 ? t("feed.goodAfternoon", "Good afternoon")
        : t("feed.goodEvening", "Good evening");
  const firstName = me.user.name.split(" ")[0];
  const [unread, updates] = await Promise.all([unreadCount(me.user.id), listNotifications(me.user.id, 6)]);

  return (
    <Phone wide>
      <AppHeader
        brand
        kicker={todayLabel.format(new Date())}
        title={me.residency.societyName}
        subtitle={`${t("home.flat", "Flat")} ${me.residency.flat} · ${greeting}, ${firstName}`}
        right={
          <>
            <NotificationBell unread={unread} />
            <Link
              href="/profile"
              aria-label="Account"
              className="jd-icon-btn bg-canvas-alt text-ink-900 font-semibold border-transparent"
            >
              <span aria-hidden="true">{me.user.name.slice(0, 1)}</span>
            </Link>
          </>
        }
      />
      <ResidentDashboard me={me} t={t} updates={updates} />
      <TabBar active="home" t={t} context={{ society: me.residency.societyName, flat: me.residency.flat }} />
    </Phone>
  );
}

/* --------------------------------------------------------------- verified */

type Hero = Omit<Parameters<typeof NextAction>[0], "headingId" | "then" | "children"> & { key: string; icon: IconName; short: string; meta?: string; href: string };

async function ResidentDashboard({ me, t, updates }: { me: Me; t: T; updates: Notification[] }) {
  const residency = me.residency!;
  const { societyId } = residency;
  const committee = me.user.role === "secretary";
  const [gate, bills, { count: openCount, recent: openTickets }, notices, meetings, polls, amenities, services, desk] = await Promise.all([
    residentPendingVisits(me),
    listFinanceBills(me, "mine"),
    complaintPreview(me),
    listSocietyNotices(societyId, 3),
    listSocietyMeetings(societyId, me.user.id),
    listSocietyPolls(societyId, me.user.id),
    listSocietyAmenities(societyId, me.user.id),
    feed(societyId, me.user.id),
    committee
      ? Promise.all([
          financeSummary(societyId, financeToday().slice(0, 7)),
          financeSummary(societyId),
          gateSummary(societyId),
          committeeGateVisits(me),
          listMembershipRequests(me),
          listSocietyGuards(me),
        ])
      : null,
  ]);

  const now = new Date().toISOString();
  const unpaid = bills.filter((b) => !b.paidOn).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const duePaise = unpaid.reduce((sum, b) => sum + b.totalPaise, 0);
  const overdueBills = unpaid.filter((bill) => bill.daysOverdue > 0);
  const overdue = overdueBills.length > 0;
  const overduePaise = overdueBills.reduce((total, bill) => total + bill.totalPaise, 0);
  const lastPaid = bills.find((b) => b.paidOn);
  const nextMeeting = meetings.find((m) => m.startsAt > now);
  const rsvpMeeting = meetings.find((meeting) => meeting.startsAt > now && !meeting.myResponse);
  const openPolls = polls.filter((p) => !p.closedAt);
  const unvoted = openPolls.filter((p) => !p.myVote);
  const myReservations = amenities
    .flatMap((a) => a.reservations.filter((r) => r.mine).map((r) => ({ ...r, amenity: a.name })))
    .filter((r) => r.startsAt > now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const pinned = notices.find((n) => n.pinned);
  const latest = notices.filter((n) => n !== pinned).slice(0, pinned ? 2 : 3);
  const myUpcoming = [...services.confirmed, ...services.live]
    .filter((d) => d.joinedByMe)
    .sort((a, b) => a.serviceDate.localeCompare(b.serviceDate));
  const approvalsWaiting = committee ? services.pending.length : 0;

  /* ---------------------------------------------- what needs you, in order */
  // Every candidate comes from a real record; the first becomes the headline
  // and the next few sit beside it. Gate requests are handled separately
  // because they carry inline decisions and a live region.
  const oldest = unpaid[0];
  const candidates: Hero[] = [];
  if (oldest && overdue) {
    candidates.push({
      key: "dues", tone: "urgent", icon: "wallet", href: `/society/finance/${oldest.id}`,
      kicker: t("home.next.overdue", "Maintenance overdue"),
      title: overdueBills.length === 1 ? `${financeMonthLabel(oldest.month)} bill is overdue` : `${overdueBills.length} bills overdue`,
      figure: financeMoney(overduePaise),
      detail: <p>Oldest is <strong>{oldest.daysOverdue} {oldest.daysOverdue === 1 ? "day" : "days"} overdue</strong> for flat {residency.flat}.</p>,
      primary: { href: `/society/finance/${oldest.id}`, label: "View bill", srLabel: `for ${financeMonthLabel(oldest.month)}` },
      secondary: { href: "/society/finance", label: "All bills" },
      short: `${financeMoney(overduePaise)} overdue`, meta: `${financeMonthLabel(oldest.month)} maintenance`,
    });
  }
  if (rsvpMeeting) {
    candidates.push({
      key: "meeting", tone: "due", icon: "users", href: `/society/community#meeting-${rsvpMeeting.id}`,
      kicker: t("home.next.rsvp", "RSVP needed"),
      title: rsvpMeeting.title,
      detail: <p><time dateTime={rsvpMeeting.startsAt}>{formatSocietyDateTime(rsvpMeeting.startsAt)}</time> · let the committee know if you’ll attend.</p>,
      primary: { href: `/society/community#meeting-${rsvpMeeting.id}`, label: "Reply to invite" },
      short: rsvpMeeting.title, meta: `RSVP · ${formatSocietyDateTime(rsvpMeeting.startsAt)}`,
    });
  }
  if (unvoted.length) {
    candidates.push({
      key: "poll", tone: "due", icon: "vote", href: "/society/community#polls",
      kicker: unvoted.length === 1 ? t("home.next.poll", "Your vote is open") : `${unvoted.length} polls need your vote`,
      title: unvoted[0].question,
      detail: <p>Voting is open to every verified flat until the committee closes it.</p>,
      primary: { href: "/society/community#polls", label: "Cast your vote" },
      short: unvoted[0].question, meta: unvoted.length > 1 ? `Open poll · ${unvoted.length - 1} more` : "Open poll",
    });
  }
  if (oldest && !overdue) {
    candidates.push({
      key: "dues", tone: "due", icon: "wallet", href: `/society/finance/${oldest.id}`,
      kicker: t("home.next.due", "Maintenance due"),
      title: unpaid.length === 1 ? `${financeMonthLabel(oldest.month)} bill` : `${unpaid.length} bills to pay`,
      figure: financeMoney(duePaise),
      detail: <p>Due {financeDateLabel(oldest.dueOn)} for flat {residency.flat}.</p>,
      primary: { href: `/society/finance/${oldest.id}`, label: "View bill", srLabel: `for ${financeMonthLabel(oldest.month)}` },
      secondary: { href: "/society/finance", label: "All bills" },
      short: `${financeMoney(duePaise)} due`, meta: `By ${financeDateLabel(oldest.dueOn)}`,
    });
  }
  if (!committee && openTickets[0]) {
    candidates.push({
      key: "complaint", tone: "calm", icon: "wrench", href: "/society/complaints",
      kicker: t("home.next.complaint", "Your open complaint"),
      title: openTickets[0].title,
      detail: <p>{openTickets[0].category} · {COMPLAINT_STATUS[openTickets[0].status]}{openCount > 1 ? ` · ${openCount - 1} more open` : ""}</p>,
      primary: { href: "/society/complaints", label: "Track complaint" },
      short: openTickets[0].title, meta: `${COMPLAINT_STATUS[openTickets[0].status]}`,
    });
  }
  if (myReservations[0]) {
    candidates.push({
      key: "reservation", tone: "calm", icon: "calendar", href: "/society/community#amenities",
      kicker: t("home.next.reservation", "Your next booking"),
      title: myReservations[0].amenity,
      detail: <p><time dateTime={myReservations[0].startsAt}>{formatSocietyDateTime(myReservations[0].startsAt)}</time></p>,
      primary: { href: "/society/community#amenities", label: "See reservation" },
      short: myReservations[0].amenity, meta: formatSocietyDateTime(myReservations[0].startsAt),
    });
  }
  const [headline, ...rest] = candidates;
  const then = rest.slice(0, 3).map((c) => ({ href: c.href, label: c.short, meta: c.meta, icon: c.icon }));

  const everyday: Task[] = [
    {
      href: "/society/visitors", icon: "gate", label: t("nav.visitors", "Visitors"),
      note: gate.length ? `${gate.length} waiting` : "Gate log",
      badge: gate.length || undefined, badgeLabel: gate.length ? `${gate.length} waiting` : undefined,
    },
    { href: "/society/visitors#invite-guest", icon: "key", label: t("home.inviteGuest", "Invite a guest"), note: "One-time code" },
    {
      href: "/society/finance", icon: "wallet", label: t("home.dues", "Dues"),
      note: unpaid.length ? `${unpaid.length} unpaid` : bills.length ? "Paid up" : "Bills",
      badge: unpaid.length || undefined, badgeLabel: unpaid.length ? `${unpaid.length} unpaid` : undefined,
    },
    {
      href: "/society/complaints", icon: "wrench", label: t("nav.helpdesk", "Helpdesk"),
      note: committee ? "Society queue" : openCount ? `${openCount} open` : "Report an issue",
      badge: !committee && openCount ? openCount : undefined,
      badgeLabel: !committee && openCount ? `${openCount} open` : undefined,
    },
    { href: "/society/community#amenities", icon: "calendar", label: t("home.amenities", "Amenities"), note: "Reserve a space" },
    { href: "/society/community#notices", icon: "megaphone", label: t("home.notices", "Notices"), note: pinned ? "1 pinned" : "From the committee" },
  ];

  const deskSection = desk && (
    <CommitteeDesk
      t={t}
      month={desk[0]} society={desk[1]} today={desk[2]} visits={desk[3]} requests={desk[4].length} guards={desk[5]}
      openCount={openCount} openTickets={openTickets} approvalsWaiting={approvalsWaiting}
    />
  );
  const gateFirst = gate.length > 0;

  return (
    <div className="flex-1 px-4 py-4 sm:px-6 lg:px-8 lg:pt-2 flex flex-col gap-5 sm:gap-6">
      {/* The live region stays mounted so a refresh that brings a new request is announced. */}
      <div aria-live="polite" className={gateFirst ? undefined : "sr-only"}>
        {gateFirst && <GateAction visits={gate} then={candidates.slice(0, 3)} />}
      </div>
      <span className="sr-only"><AutoRefresh intervalMs={8_000} /></span>

      {/* A secretary's desk sits right under the header; their own flat follows. */}
      {committee && deskSection}

      {!gateFirst && (headline || !committee) && (
        headline ? (
          <NextAction
            headingId="home-next"
            tone={headline.tone}
            kicker={headline.kicker}
            title={headline.title}
            figure={headline.figure}
            detail={headline.detail}
            primary={headline.primary}
            secondary={headline.secondary}
            then={then}
          />
        ) : (
          <NextAction
            headingId="home-next"
            tone="calm"
            kicker={`${t("home.flat", "Flat")} ${residency.flat}`}
            title={t("home.next.clear", "Nothing needs you right now")}
            detail={
              <p>
                No one at the gate{bills.length ? ", dues are paid" : ""}
                {committee ? "" : ", no open complaints"} and no votes or RSVPs pending.
              </p>
            }
            primary={{ href: "/society/visitors#invite-guest", label: "Invite a guest" }}
            secondary={amenities.length ? { href: "/society/community#amenities", label: "Reserve an amenity" } : undefined}
          />
        )
      )}

      <TaskStrip label={t("home.shortcuts", "Society shortcuts")} tasks={everyday} />

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="flex flex-col gap-4 sm:gap-5 min-w-0">
          <SectionTitle id="home-digest" kicker={residency.societyName} title={t("home.digest", "Around the building")} />

          {/* ---------------------------------------------------- notice board */}
          <Panel
            id="home-notices" icon="megaphone" title={t("home.noticeBoard", "Notice board")}
            action={{ href: "/society/community#notices", label: "All notices" }}
          >
            {pinned && (
              <Link href={`/society/community#notice-${pinned.id}`} className="jd-pinned">
                <span className="text-[12px] font-medium text-ink-500">
                  {t("feed.announcement", "Society announcement")} · pinned
                </span>
                <span className="jd-row__title block text-[16px] mt-1">{pinned.title}</span>
                <span className="block text-[13.5px] text-ink-700 mt-1 line-clamp-3 whitespace-pre-line break-words">
                  {pinned.body}
                </span>
                <span className="jd-row__meta block mt-2">
                  {pinned.authorName} · {timeAgo(pinned.createdAt)}
                  {pinned.dealName ? ` · linked booking: ${pinned.dealName}` : ""}
                </span>
              </Link>
            )}
            {latest.length > 0 && (
              <ul className="jd-rows" role="list">
                {latest.map((n) => (
                  <li key={n.id}>
                    <Link href={`/society/community#notice-${n.id}`} className="jd-row">
                      <span className="min-w-0 flex-1">
                        <span className="jd-row__title block">{n.title}</span>
                        <span className="jd-row__meta block">{n.authorName} · {timeAgo(n.createdAt)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {notices.length === 0 && (
              <EmptyNote action={committee ? { href: "/society/community#notices", label: "Post the first notice" } : undefined}>
                The committee hasn’t published a notice yet.
              </EmptyNote>
            )}
          </Panel>

          {/* ------------------------------------------------- coming up */}
          <Panel
            id="home-coming-up" icon="calendar" title={t("home.comingUp", "Coming up")}
            action={{ href: "/society/community#meetings", label: "Community" }}
          >
            {nextMeeting || openPolls.length || myReservations.length ? (
              <ul className="jd-rows" role="list">
                {nextMeeting && (
                  <li>
                    <Link href={`/society/community#meeting-${nextMeeting.id}`} className="jd-row">
                      <RowIcon name="users" />
                      <span className="min-w-0 flex-1">
                        <span className="jd-row__title block">{nextMeeting.title}</span>
                        <span className="jd-row__meta block">
                          <time dateTime={nextMeeting.startsAt}>{formatSocietyDateTime(nextMeeting.startsAt)}</time>
                          {" · "}
                          {nextMeeting.myResponse === "going"
                            ? "You’re going"
                            : nextMeeting.myResponse === "not_going"
                              ? "You can’t attend"
                              : "RSVP needed"}
                        </span>
                      </span>
                    </Link>
                  </li>
                )}
                {openPolls.slice(0, 2).map((p) => (
                  <li key={p.id}>
                    <Link href="/society/community#polls" className="jd-row">
                      <RowIcon name="vote" />
                      <span className="min-w-0 flex-1">
                        <span className="jd-row__title block">{p.question}</span>
                        <span className="jd-row__meta block">Open poll · {p.myVote ? "you’ve voted" : "you haven’t voted"}</span>
                      </span>
                    </Link>
                  </li>
                ))}
                {myReservations.slice(0, 2).map((r) => (
                  <li key={r.id}>
                    <Link href="/society/community#amenities" className="jd-row">
                      <RowIcon name="calendar" />
                      <span className="min-w-0 flex-1">
                        <span className="jd-row__title block">{r.amenity}</span>
                        <span className="jd-row__meta block">
                          Your booking · <time dateTime={r.startsAt}>{formatSocietyDateTime(r.startsAt)}</time>
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyNote
                action={amenities.length ? { href: "/society/community#amenities", label: "Reserve an amenity" } : undefined}
              >
                No meetings, open polls or amenity bookings ahead.
              </EmptyNote>
            )}
          </Panel>

          {/* -------------------------------------------------------- updates */}
          <Panel
            id="home-updates" icon="bell" title={t("home.updates", "Updates for you")}
            action={updates.length ? { href: "/notifications", label: "All updates" } : undefined}
          >
            <UpdatesList updates={updates} />
          </Panel>
        </div>

        {/* ------------------------------------------- your flat (right rail) */}
        <aside className="flex flex-col gap-4 sm:gap-5 min-w-0" aria-label={t("home.yourFlat", "Your flat")}>
          <SectionTitle id="home-flat" kicker={t("home.yourFlat", "Your flat")} title={`${t("home.flat", "Flat")} ${residency.flat}`} />
          <Panel
            id="home-dues" icon="wallet" title={t("home.yourDues", "Maintenance")}
            action={{ href: "/society/finance", label: bills.length ? "Bills" : "Open" }}
          >
            {unpaid.length > 0 ? (
              <div className="flex flex-col gap-1">
                <p className="text-[15px] font-semibold">
                  {financeMoney(duePaise)} outstanding
                </p>
                <p className="text-[13px] text-ink-700">
                  {unpaid.length === 1
                    ? `${financeMonthLabel(oldest!.month)} bill · `
                    : `${unpaid.length} unpaid bills · oldest `}
                  {oldest!.daysOverdue > 0 ? (
                    <strong className="text-warn-600">
                      {oldest!.daysOverdue} {oldest!.daysOverdue === 1 ? "day" : "days"} overdue
                    </strong>
                  ) : (
                    <>due {financeDateLabel(oldest!.dueOn)}</>
                  )}
                </p>
                {headline?.key !== "dues" && (
                  <Link href={`/society/finance/${oldest!.id}`} className="jd-empty__action self-start">
                    View bill<span className="sr-only"> for {financeMonthLabel(oldest!.month)}</span> <span aria-hidden="true">›</span>
                  </Link>
                )}
              </div>
            ) : lastPaid ? (
              <div className="flex flex-col gap-1">
                <p className="text-[15px] font-semibold text-save-700">All dues paid</p>
                <p className="text-[13px] text-ink-500">
                  {financeMonthLabel(lastPaid.month)} paid on {financeDateLabel(lastPaid.paidOn!)}
                </p>
                <Link href={`/society/finance/${lastPaid.id}/receipt`} className="jd-empty__action self-start">
                  Receipt <span aria-hidden="true">›</span>
                </Link>
              </div>
            ) : (
              <EmptyNote>No maintenance bills for flat {residency.flat} yet.</EmptyNote>
            )}
          </Panel>

          {!committee && (
            <Panel
              id="home-helpdesk" icon="wrench" title={t("nav.helpdesk", "Helpdesk")}
              action={openCount ? { href: "/society/complaints", label: "Report an issue" } : undefined}
            >
              {openTickets.length > 0 ? (
                <ul className="jd-rows" role="list">
                  {openTickets.map((c) => (
                    <li key={c.id}>
                      <Link href="/society/complaints" className="jd-row">
                        <span className="min-w-0 flex-1">
                          <span className="jd-row__title block">{c.title}</span>
                          <span className="jd-row__meta block">{c.category} · {COMPLAINT_STATUS[c.status]}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                  {openCount > openTickets.length && (
                    <li>
                      <Link href="/society/complaints" className="jd-row jd-row__meta font-medium">
                        +{openCount - openTickets.length} more open
                      </Link>
                    </li>
                  )}
                </ul>
              ) : (
                <EmptyNote action={{ href: "/society/complaints", label: "Report an issue" }}>
                  No open complaints for this flat.
                </EmptyNote>
              )}
            </Panel>
          )}

          {isDemoMode() && <Panel
            id="home-services" icon="services" title={t("home.services", "Home services")}
            action={{ href: "/bookings", label: t("nav.bookings", "Bookings") }}
          >
            {myUpcoming.length > 0 ? (
              <Link href={`/bookings#booking-${myUpcoming[0].id}`} className="jd-row">
                <span className="min-w-0 flex-1">
                  <span className="jd-row__meta block">Your next booking</span>
                  <span className="jd-row__title block">{myUpcoming[0].sku.name}</span>
                  <span className="jd-row__meta block">
                    {formatDate(myUpcoming[0].serviceDate)} · {myUpcoming[0].status === "open" ? "group still filling" : "confirmed"}
                  </span>
                </span>
              </Link>
            ) : (
              <p className="text-[13.5px] text-ink-500">
                Book cleaning, repairs and servicing with neighbours on one visit day.
              </p>
            )}
            <Link href="/explore" className="btn btn-quiet min-h-11 text-[14px]">
              {services.live.length > 0
                ? `${services.live.length} ${services.live.length === 1 ? "group" : "groups"} filling in your society`
                : t("home.browseServices", "Browse group services")}
            </Link>
          </Panel>}
        </aside>
      </div>
      <div className="h-2" />
    </div>
  );
}

/** Gate requests for your own flat: the headline whenever someone is waiting. */
function GateAction({ visits, then }: { visits: GateVisit[]; then: Hero[] }) {
  const shown = visits.slice(0, GATE_INLINE);
  return (
    <NextAction
      headingId="home-gate"
      tone="urgent"
      kicker="Needs your answer"
      title={visits.length === 1 ? "Visitor at the gate" : `${visits.length} visitors at the gate`}
      primary={visits.length > GATE_INLINE ? { href: "/society/visitors#gate-entry-requests", label: `Review all ${visits.length} requests` } : undefined}
      then={then.map((c) => ({ href: c.href, label: c.short, meta: c.meta, icon: c.icon }))}
    >
      <ul className="rw-tickets" role="list">
        {shown.map((visit) => (
          <GateTicket
            key={visit.id}
            name={visit.visitorName}
            kind={gateKindLabels[visit.kind]}
            flat={visit.flat}
            waited={timeAgo(visit.createdAt)}
            ticketHref={`/society/visitors#visit-${visit.id}`}
          >
            <VisitDecisionForm visitId={visit.id} />
          </GateTicket>
        ))}
      </ul>
    </NextAction>
  );
}

/* ---------------------------------------------------------- committee desk */

type FinanceTotals = Awaited<ReturnType<typeof financeSummary>>;

function CommitteeDesk({
  t, month, society, today, visits, requests, guards, openCount, openTickets, approvalsWaiting,
}: {
  t: T;
  month: FinanceTotals;
  society: FinanceTotals;
  today: { visitorsToday: number };
  visits: GateVisit[];
  requests: number;
  guards: { isActive: 0 | 1 }[];
  openCount: number;
  openTickets: { id: string; title: string; flat: string; category: string; status: keyof typeof COMPLAINT_STATUS }[];
  approvalsWaiting: number;
}) {
  const waiting = visits.filter((v) => v.status === "pending").length;
  const inside = visits.filter((v) => v.status === "checked_in").length;
  const expected = visits.filter((v) => v.status === "approved").length;
  const activeGuards = guards.filter((g) => g.isActive).length;
  const attention = [
    waiting && `${waiting} at the gate`,
    !activeGuards && "No active guards",
    society.overduePaise > 0 && `${financeMoney(society.overduePaise)} overdue`,
    openCount && `${openCount} open ${openCount === 1 ? "complaint" : "complaints"}`,
    requests && `${requests} flat ${requests === 1 ? "request" : "requests"}`,
    approvalsWaiting && `${approvalsWaiting} group ${approvalsWaiting === 1 ? "booking" : "bookings"} to approve`,
  ].filter(Boolean) as string[];

  return (
    <Desk
      headingId="home-committee"
      kicker={t("home.committeeDesk", "Committee desk")}
      title={attention.length ? t("home.desk.work", "Today’s work") : t("home.desk.clear", "No items waiting for review")}
      summary={attention.length ? attention.join(" · ") : "No one waiting at the gate, no overdue dues, no open complaints."}
      footer={[
        { href: "/society/community#notices", label: "Post a notice" },
        { href: "/society/community#meetings", label: "Schedule a meeting" },
        { href: "/society/community#polls", label: "Start a poll" },
        ...(approvalsWaiting > 0 ? [{ href: "/society#society-pending-groups", label: `Approve ${approvalsWaiting} group ${approvalsWaiting === 1 ? "booking" : "bookings"}` }] : []),
        { href: "/society", label: "Society overview" },
      ]}
    >
      <DeskCard
        headingId="desk-gate" icon="gate" title="Gate"
        tone={waiting ? "urgent" : undefined}
        figure={String(waiting)} figureLabel={waiting === 1 ? "request waiting" : "requests waiting"}
        lines={[
          `${inside} inside now${expected ? ` · ${expected} expected` : ""}`,
          `${today.visitorsToday} checked in today`,
        ]}
        primary={{ href: "/society/visitors#society-gate-activity", label: "View gate activity" }}
      />
      <DeskCard
        headingId="desk-dues" icon="wallet" title="Dues"
        tone={society.overduePaise > 0 ? "urgent" : undefined}
        empty={society.outstandingCount === 0 ? (society.billCount ? "Every bill is settled" : "No bills issued yet") : undefined}
        figure={financeMoney(society.outstandingPaise)}
        figureLabel={`outstanding · ${society.outstandingCount} ${society.outstandingCount === 1 ? "bill" : "bills"}`}
        lines={[
          ...(society.overduePaise > 0 ? [<><strong>{financeMoney(society.overduePaise)}</strong> past due date</>] : []),
          `${financeMoney(month.collectedPaise)} collected this month`,
        ]}
        primary={society.outstandingCount
          ? { href: "/society/finance?status=outstanding", label: "View unpaid bills" }
          : { href: "/society/finance", label: "Issue dues" }}
        secondary={{ href: "/society/finance/expenses", label: "Expenses" }}
      />
      <DeskCard
        headingId="desk-helpdesk" icon="wrench" title="Helpdesk"
        tone={openCount ? "urgent" : undefined}
        empty={openCount ? undefined : "No open complaints"}
        figure={String(openCount)} figureLabel={openCount === 1 ? "open complaint" : "open complaints"}
        items={openTickets.map((c) => ({
          href: "/society/complaints", label: c.title, meta: `Flat ${c.flat} · ${c.category} · ${COMPLAINT_STATUS[c.status]}`,
        }))}
        primary={{ href: "/society/complaints", label: openCount ? "Review complaints" : "Open helpdesk" }}
      />
      <DeskCard
        headingId="desk-people" icon="users" title="Residents & guards"
        tone={requests || !activeGuards ? "urgent" : undefined}
        figure={String(requests)} figureLabel={requests === 1 ? "flat request to review" : "flat requests to review"}
        lines={[
          guards.length
            ? `${activeGuards} of ${guards.length} ${guards.length === 1 ? "guard" : "guards"} active`
            : <strong key="no-guards">No guard added — the gate can’t log visitors</strong>,
        ]}
        primary={{ href: "/society/membership", label: requests ? "Review requests" : "Residents" }}
        secondary={{ href: "/society/guard-access", label: "Guard access" }}
      />
    </Desk>
  );
}

/* ----------------------------------------------------------------- shared */

const AREA_ICON: Record<ReturnType<typeof notificationArea>, IconName> = {
  gate: "gate", notice: "megaphone", dues: "wallet", helpdesk: "wrench", meeting: "users", booking: "services",
};

function UpdatesList({ updates }: { updates: Notification[] }) {
  if (!updates.length) {
    return <EmptyNote>Gate, notice, dues and booking updates for you will collect here.</EmptyNote>;
  }
  return (
    <ul className="jd-rows" role="list">
      {updates.map((n) => {
        const href = notificationHref(n);
        const body: ReactNode = (
          <>
            <RowIcon name={AREA_ICON[notificationArea(n.type)]} />
            <span className="min-w-0 flex-1">
              <span className={`jd-row__title block ${n.readAt ? "font-semibold" : ""}`}>{n.title}</span>
              <span className="jd-row__meta block line-clamp-2">{n.body}</span>
            </span>
            <span className="text-[12px] text-ink-500 shrink-0 flex items-center gap-1.5">
              {!n.readAt && (
                <>
                  <span aria-hidden="true" className="w-2 h-2 rounded-full bg-brand-600" />
                  <span className="sr-only">Unread,</span>
                </>
              )}
              {timeAgo(n.createdAt)}
            </span>
          </>
        );
        return (
          <li key={n.id}>
            {href ? <Link href={href} className="jd-row">{body}</Link> : <div className="jd-row">{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

function RowIcon({ name }: { name: IconName }) {
  return (
    <span aria-hidden="true" className="w-8 h-8 shrink-0 rounded-lg bg-canvas-alt text-ink-700 grid place-items-center">
      <Icon name={name} size={16} />
    </span>
  );
}
