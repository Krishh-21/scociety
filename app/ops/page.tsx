import Link from "next/link";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { isDemoMode } from "@/lib/auth-mode";
import { openDisputes, opsBoard, recentEvents, revisitsForOps } from "@/lib/deals";
import { formatRevisitDate } from "@/lib/revisits";
import { funnel } from "@/lib/analytics";
import { countdown, formatDate, rupees } from "@/lib/pricing";
import { getMe, type Me } from "@/lib/session";
import { can } from "@/lib/authz";
import ConsoleGate from "@/components/ConsoleGate";
import {
  ApproveDealForm, LeadStatusForm, OpsDealActions, ResetDemoButton, ResolveDisputeForm, SimulateJoins,
} from "@/components/forms";
import { listLeads, type Lead } from "@/lib/leads";
import { timeAgo } from "@/lib/pricing";
import { StatusPill } from "@/components/ui";
import {
  EmptyState, mastButtonClass, SectionNav, StaffMasthead, StaffSection, StaffTally, StaffWorkspace,
} from "@/components/StaffWorkspace";
import { signOut } from "@/app/actions";

export const dynamic = "force-dynamic";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const revisitStatusLabels = {
  awaiting_schedule: "Awaiting scheduling",
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Completed",
};

export default async function OpsPage() {
  const me = await getMe();
  if (!me) redirect("/login");
  const demoMode = isDemoMode();
  if (!(await can(me, { kind: "console.ops" }))) {
    if (!demoMode) notFound();
    return <ConsoleGate console="ops" phone="9000000099" you={me.user.name} />;
  }
  const leads = await listLeads(30);
  const actions = (
    <>
      {demoMode && (
        <Link href="/vendor" className={mastButtonClass}>
          Vendor console
        </Link>
      )}
      <form action={signOut}>
        <button className={mastButtonClass}>Sign out</button>
      </form>
    </>
  );

  if (!demoMode) {
    return (
      <StaffWorkspace role="ops" as="main">
        <StaffMasthead
          role="JODO ops"
          title="Website sign-ups"
          context="Requests from the society and partner forms."
          actions={actions}
          tally={
            <StaffTally
              label="Sign-ups"
              items={[
                { label: "societies", value: leads.filter((l) => l.kind === "society").length },
                { label: "vendors", value: leads.filter((l) => l.kind === "vendor").length },
              ]}
            />
          }
        />
        <div className="sw-body">
          <WebsiteLeads leads={leads} />
        </div>
      </StaffWorkspace>
    );
  }
  return <DemoOpsBoard me={me} leads={leads} actions={actions} />;
}

async function DemoOpsBoard({ me, leads, actions }: { me: Me; leads: Lead[]; actions: ReactNode }) {
  const { deals, atRisk, pending, gmvPaise, commissionPaise, refundsPaise, fillRate } = await opsBoard();
  const [disputes, allRevisits, f, events, demo] = await Promise.all([
    openDisputes(), revisitsForOps(), funnel(), recentEvents(15), can(me, { kind: "demo.reset" }),
  ]);
  const openIssues = disputes
    .filter((d) => d.status === "open")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const closedIssues = disputes.filter((d) => d.status !== "open");
  const revisits = allRevisits
    .filter((visit) => visit.status !== "completed")
    .sort((a, b) => Number(b.status === "awaiting_schedule") - Number(a.status === "awaiting_schedule"));
  const unscheduled = revisits.filter((visit) => visit.status === "awaiting_schedule").length;
  const open = deals.filter((d) => d.status === "open");
  const medianFlats = (() => {
    const closed = deals.filter((d) => ["locked", "in_progress", "completed"].includes(d.status));
    if (!closed.length) return 0;
    const sorted = closed.map((d) => d.flatsJoined).sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  })();
  const amountAtStake = openIssues.reduce((sum, d) => sum + d.amountPaise, 0);

  const primary = openIssues.length
    ? { href: "#ops-issues", label: `Resolve ${plural(openIssues.length, "open issue")}`, urgent: true }
    : atRisk.length
      ? { href: "#ops-at-risk", label: `Review ${plural(atRisk.length, "at-risk deal")}`, urgent: true }
      : pending.length
        ? { href: "#ops-approvals", label: `Review ${plural(pending.length, "group")} for approval` }
        : unscheduled
          ? { href: "#ops-revisits", label: `Review ${plural(unscheduled, "unscheduled revisit")}` }
          : undefined;

  return (
    <StaffWorkspace role="ops" as="main">
      <StaffMasthead
        role="Ops triage"
        title="Deals board"
        context={
          openIssues.length
            ? <><span className="tnum">{rupees(amountAtStake)}</span> in disputed service charges</>
            : atRisk.length === 1 ? `${atRisk[0].sku.name} · ${atRisk[0].society.name}` : undefined
        }
        actions={actions}
        primary={primary}
        tally={
          <StaffTally
            label="Needs attention"
            items={[
              { label: openIssues.length === 1 ? "open issue" : "open issues", value: openIssues.length, urgent: true, href: "#ops-issues" },
              { label: atRisk.length === 1 ? "deal at risk" : "deals at risk", value: atRisk.length, urgent: true, href: "#ops-at-risk" },
              { label: "awaiting approval", value: pending.length, href: "#ops-approvals" },
              { label: revisits.length === 1 ? "open revisit" : "open revisits", value: revisits.length, href: "#ops-revisits" },
            ]}
          />
        }
      />
      <SectionNav
        label="Ops board sections"
        items={[
          { href: "#ops-issues", label: "Issues", count: openIssues.length, urgent: true },
          { href: "#ops-at-risk", label: "At risk", count: atRisk.length, urgent: true },
          { href: "#ops-approvals", label: "Approvals", count: pending.length },
          { href: "#ops-revisits", label: "Revisits", count: revisits.length, urgent: unscheduled > 0 },
          { href: "#ops-deals", label: "All deals", count: deals.length },
          { href: "#ops-signups", label: "Sign-ups", count: leads.length },
          { href: "#ops-metrics", label: "Metrics" },
          { href: "#ops-audit", label: "Audit trail" },
          ...(demo ? [{ href: "#ops-demo", label: "Demo controls" }] : []),
        ]}
      />

      <div className="sw-body">
        <div className="sw-triage">
          <StaffSection
            id="ops-issues" title="Issues" count={openIssues.length} tone={openIssues.length ? "urgent" : undefined}
            lead={openIssues.length ? "Oldest complaint first." : undefined}
          >
            {openIssues.length ? (
              <ul className="sw-queue">
                {openIssues.map((d) => (
                  <li key={d.id}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <p className="text-sm font-bold">{d.reason}</p>
                      <p className="text-[12px] text-ink-500 whitespace-nowrap">Raised {timeAgo(d.createdAt)}</p>
                    </div>
                    <p className="text-[13px] text-ink-500">
                      {d.dealName} · {d.societyName} · {d.name} ({d.flat}) · at risk{" "}
                      <span className="tnum font-bold text-ink-700">{rupees(d.amountPaise)}</span>
                    </p>
                    {d.detail && <p className="text-[13px] text-ink-700 mt-1">“{d.detail}”</p>}
                    <div className="mt-2">
                      <ResolveDisputeForm disputeId={d.id} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No open service issues" />
            )}
            {closedIssues.length > 0 && (
              <details className="text-sm">
                <summary className="w-fit cursor-pointer text-[13px] font-bold text-brand-700">
                  Resolved issues ({closedIssues.length})
                </summary>
                <ul className="sw-queue mt-2">
                  {closedIssues.map((d) => (
                    <li key={d.id}>
                      <p className="text-sm font-bold">
                        {d.reason} <span className="pill ml-1 bg-canvas-alt text-ink-500">{d.status}</span>
                      </p>
                      <p className="text-[13px] text-ink-500">
                        {d.dealName} · {d.societyName} · {d.name} ({d.flat}) · {rupees(d.amountPaise)}
                      </p>
                      {d.detail && <p className="text-[13px] text-ink-700 mt-1">“{d.detail}”</p>}
                      {d.resolution && <p className="text-[12px] text-save-700 mt-1">{d.resolution}</p>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </StaffSection>

          <StaffSection
            id="ops-at-risk" title="At risk" count={atRisk.length} tone={atRisk.length ? "urgent" : undefined}
            lead={atRisk.length ? "Below the booking minimum with less than 48 hours to join." : undefined}
          >
            {atRisk.length ? (
              <ul className="sw-queue">
                {atRisk.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 justify-between">
                    <p className="text-sm min-w-0">
                      <strong>{d.sku.name}</strong> · {d.society.name} ·{" "}
                      <span className="tnum">{d.basisCount}/{d.mvs} {d.basisLabel}</span> ·{" "}
                      <span className="tnum font-bold text-warn-600">{d.msToDeadline > 0 ? `${countdown(d.msToDeadline)} left` : "Booking closed"}</span>
                    </p>
                    <OpsDealActions deal={d} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No deals at risk." />
            )}
          </StaffSection>

          <StaffSection
            id="ops-approvals" title="Waiting for committee approval" count={pending.length}
            tone={pending.length ? "attention" : undefined}
          >
            {pending.length ? (
              <ul className="sw-queue">
                {pending.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm min-w-0">
                      <strong>{d.sku.name}</strong> · {d.society.name} · {formatDate(d.serviceDate)}
                    </p>
                    <div className="w-full sm:w-72">
                      <ApproveDealForm dealId={d.id} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nothing waiting for approval." />
            )}
          </StaffSection>

          <StaffSection
            id="ops-revisits" headingId="revisit-follow-ups-heading" title="Revisit follow-ups" count={revisits.length}
            tone={unscheduled ? "attention" : undefined}
            lead={unscheduled ? `Waiting for the vendor to schedule ${plural(unscheduled, "revisit")}.` : undefined}
          >
            {revisits.length === 0 ? (
              <EmptyState title="No outstanding revisits." />
            ) : (
              <ul className="sw-queue">
                {revisits.map((visit) => (
                  <li key={visit.id} className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold">{visit.serviceName} · {visit.societyName}</p>
                        <span className={`pill ${visit.status === "awaiting_schedule" ? "bg-warn-50 text-warn-600" : "bg-brand-50 text-brand-700"}`}>
                          {revisitStatusLabels[visit.status]}
                        </span>
                      </div>
                      <p className="text-[13px] text-ink-500">{visit.residentName} ({visit.flat}) · {visit.vendorName}</p>
                      {visit.serviceDate && (
                        <p className="text-[13px] text-ink-700">
                          <time dateTime={visit.serviceDate}>{formatRevisitDate(visit.serviceDate)}</time>
                          {visit.slot && ` · ${visit.slot}`}
                          {visit.technician && ` · ${visit.technician}`}
                        </p>
                      )}
                    </div>
                    <Link
                      href={`/vendor?vendor=${encodeURIComponent(visit.vendorId)}#revisit-${encodeURIComponent(visit.id)}`}
                      className="btn btn-quiet h-10 min-h-10 text-[13px]"
                      aria-label={`Open route sheet for ${visit.residentName} at ${visit.societyName}, ${visit.flat}`}
                    >
                      Open route sheet
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </StaffSection>
        </div>

        <StaffSection id="ops-deals" headingId="all-deals-heading" title="All deals" count={deals.length}>
          {deals.length ? (
            <div className="card overflow-x-auto px-4 md:px-0" role="region" aria-labelledby="all-deals-heading" tabIndex={0}>
              <table className="sw-table w-full md:min-w-[780px] text-sm">
                <thead className="bg-canvas-alt">
                  <tr className="text-left text-[12px] text-ink-500">
                    <th className="px-4 py-2 font-semibold">Deal</th>
                    <th className="font-semibold">Society</th>
                    <th className="font-semibold">Service date</th>
                    <th className="font-semibold">Bookings</th>
                    <th className="font-semibold">Price</th>
                    <th className="font-semibold">Deadline</th>
                    <th className="font-semibold">Status</th>
                    <th className="px-4 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {deals.map((d) => (
                    <tr key={d.id} className="border-t border-line align-middle">
                      <td className="md:px-4 py-3">
                        <Link href={`/deal/${d.id}`} className="font-bold text-brand-700">
                          {d.sku.name}
                        </Link>
                        <p className="text-[12px] text-ink-500">{d.vendor.name}</p>
                      </td>
                      <td data-label="Society">{d.society.name}</td>
                      <td data-label="Service date" className="tnum">{formatDate(d.serviceDate)}</td>
                      <td data-label="Bookings" className="tnum">
                        {d.basisCount}
                        <span className="text-ink-300">/{d.targetFlats}</span>
                        {` ${d.basisLabel}`}
                        <span className="text-[11px] text-ink-500"> (min {d.mvs})</span>
                      </td>
                      <td data-label="Price" className="tnum font-bold text-save-700">{rupees(d.currentPricePaise)}</td>
                      <td data-label="Deadline" className="tnum text-[12px] text-ink-500">
                        {d.status === "open" ? countdown(d.msToDeadline) : "—"}
                      </td>
                      <td data-label="Status">
                        <StatusPill deal={d} />
                      </td>
                      <td className="md:px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <OpsDealActions deal={d} />
                          {(d.status === "locked" || d.status === "in_progress") && (
                            <Link
                              href={`/vendor?vendor=${encodeURIComponent(d.vendorId)}#deal-${encodeURIComponent(d.id)}`}
                              className="btn btn-quiet h-10 min-h-10 text-[13px] whitespace-nowrap"
                              aria-label={`Open route sheet for ${d.sku.name} at ${d.society.name}`}
                            >
                              Open route sheet
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No deals yet." />
          )}
        </StaffSection>

        <WebsiteLeads leads={leads} />

        <StaffSection id="ops-metrics" title="Metrics" lead="Across every deal on the board.">
          <dl className="sw-metrics">
            {[
              ["GMV booked", rupees(gmvPaise)],
              ["Commission @15%", rupees(commissionPaise)],
              ["Fill rate", `${fillRate}%`],
              ["Median flats / deal", String(medianFlats)],
              ["Deals at risk", String(atRisk.length)],
              ["Refunds paid", rupees(refundsPaise)],
              ["Open issues", String(openIssues.length)],
              ["Deal view → join", `${f.viewToJoinPct}%`],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="tnum">{value}</dd>
              </div>
            ))}
          </dl>
        </StaffSection>

        <StaffSection
          id="ops-audit" title="Audit trail"
          lead="Recorded changes to group prices, bookings and service status."
        >
          <ul tabIndex={0} aria-label="Audit events" className="card p-4 flex flex-col gap-1.5 max-h-72 overflow-auto">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap gap-2 text-[13px] border-b border-line pb-1.5">
                <span className="pill bg-canvas-alt text-ink-700">{e.type}</span>
                <span className="text-ink-700">
                  {e.dealName} · {e.societyName}
                </span>
                <span className="text-ink-300 tnum ml-auto">
                  {new Date(e.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
                <span className="text-ink-500 w-full break-all">{e.payload}</span>
              </li>
            ))}
            {!events.length && <li className="text-sm text-ink-500">No events yet.</li>}
          </ul>
        </StaffSection>

        {demo && (
          <StaffSection
            id="ops-demo" title="Demo controls" aside={<ResetDemoButton />}
            lead="Simulated joins apply the same pricing rules as resident bookings."
          >
            {open.length ? (
              <div className="grid md:grid-cols-3 gap-3">
                {open.map((d) => (
                  <div key={d.id} className="card p-3">
                    <p className="text-sm font-bold mb-1">{d.sku.name}</p>
                    <p className="text-[12px] text-ink-500 mb-2">
                      {d.basisCount} {d.basisLabel} · {rupees(d.currentPricePaise)}
                      {d.nextSlab && ` · ${d.nextSlab.away} more → ${rupees(d.nextSlab.pricePaise)}`}
                    </p>
                    <SimulateJoins dealId={d.id} />
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No open deals to simulate joins on." />
            )}
          </StaffSection>
        )}
      </div>
    </StaffWorkspace>
  );
}

function WebsiteLeads({ leads }: { leads: Lead[] }) {
  return (
    <section id="ops-signups" tabIndex={-1} aria-labelledby="ops-signups-title" className="card p-4 scroll-mt-16">
      <div className="flex items-baseline justify-between gap-3 mb-3 flex-wrap">
        <h2 id="ops-signups-title" className="sw-section__title">Sign-ups from the website</h2>
        <p className="text-[12px] text-ink-500">
          {leads.filter((l) => l.kind === "society").length} societies ·{" "}
          {leads.filter((l) => l.kind === "vendor").length} vendors
        </p>
      </div>
      {leads.length === 0 ? (
        <p className="text-sm text-ink-500">
          No society or service partner requests yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="sw-table w-full text-sm md:min-w-[640px]">
            <thead>
              <tr className="text-left text-[12px] text-ink-500">
                <th className="py-1 font-semibold">Kind</th>
                <th className="font-semibold">Who</th>
                <th className="font-semibold">Society / business</th>
                <th className="font-semibold">Detail</th>
                <th className="font-semibold">When</th>
                <th className="font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id} className="border-t border-line align-top">
                  <td className="py-2">
                    <span className={`pill ${l.kind === "society" ? "bg-brand-50 text-brand-700" : "bg-save-50 text-save-700"}`}>
                      {l.kind}
                    </span>
                  </td>
                  <td data-label="Who" className="py-2">
                    <p className="font-bold">{l.name}</p>
                    <p className="text-[12px] text-ink-500 tnum">{l.phone}</p>
                  </td>
                  <td data-label="Society / business" className="py-2">
                    {l.org}
                    <p className="text-[12px] text-ink-500">{l.city}</p>
                  </td>
                  <td data-label="Detail" className="py-2 text-[12px] text-ink-700">
                    {l.kind === "society"
                      ? `${String(l.detail.role ?? "resident")}${l.detail.flats ? ` · ${l.detail.flats} flats` : ""}`
                      : `${(l.detail.services as string[] | undefined)?.join(", ") ?? ""}${l.detail.crew ? ` · crew ${l.detail.crew}` : ""}`}
                  </td>
                  <td data-label="When" className="py-2 text-[12px] text-ink-500 whitespace-nowrap">{timeAgo(l.createdAt)}</td>
                  <td className="py-2">
                    <LeadStatusForm leadId={l.id} status={l.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
