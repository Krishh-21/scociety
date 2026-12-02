import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isDemoMode } from "@/lib/auth-mode";
import { jobsForDeal, listVendors, revisitsForVendor, vendorDeals } from "@/lib/deals";
import { commission, formatDate, rupees } from "@/lib/pricing";
import { formatRevisitDate, isRevisitDue, revisitToday } from "@/lib/revisits";
import { getMe } from "@/lib/session";
import { can } from "@/lib/authz";
import ConsoleGate from "@/components/ConsoleGate";
import { CompleteJobForm, OpsDealActions, SlabEditor, StartJobForm } from "@/components/forms";
import Countdown from "@/components/Countdown";
import {
  EmptyState, mastButtonClass, SectionNav, StaffMasthead, StaffSection, StaffTally, StaffWorkspace,
} from "@/components/StaffWorkspace";
import RevisitScheduleForm from "@/components/RevisitScheduleForm";
import { signOut } from "@/app/actions";

export const dynamic = "force-dynamic";

// In a real deployment the crew gets the code from the resident at the door; the
// hint exists so one person can drive the whole demo from one browser.
const DEMO = process.env.NODE_ENV !== "production";

const REVISIT_ORDER = { in_progress: 0, awaiting_schedule: 1, scheduled: 2, completed: 3 } as const;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const REVISIT_STATUS = {
  awaiting_schedule: "Awaiting scheduling",
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Completed",
};

export default async function VendorPage({
  searchParams,
}: {
  searchParams: Promise<{ vendor?: string | string[] }>;
}) {
  if (!isDemoMode()) notFound();
  const me = await getMe();
  if (!me) redirect("/login");
  if (!(await can(me, { kind: "console.vendor" }))) {
    return <ConsoleGate console="vendor" phone="9000000010" you={me.user.name} />;
  }
  const isOps = await can(me, { kind: "console.ops" });
  const requestedVendor = isOps ? (await searchParams).vendor : me.user.vendorId;
  const vendors = (await listVendors()).sort((a, b) => a.name.localeCompare(b.name));
  const vendor = vendors.find((v) => v.id === requestedVendor) ?? (isOps ? vendors[0] : undefined);
  if (!vendor) notFound();
  const [deals, revisits] = await Promise.all([vendorDeals(vendor.id), revisitsForVendor(vendor.id)]);
  const earliestRevisitDate = revisitToday();

  const open = deals.filter((d) => d.status === "open");
  const confirmed = deals.filter((d) => d.status === "locked" || d.status === "in_progress");
  const done = deals.filter((d) => d.status === "completed");
  // Route order: the day already underway first, then the nearest service date.
  const confirmedVisits = (await Promise.all(confirmed.map(async (deal) => ({ deal, jobs: await jobsForDeal(deal.id) }))))
    .sort((a, b) =>
      Number(b.deal.status === "in_progress") - Number(a.deal.status === "in_progress")
      || a.deal.serviceDate.localeCompare(b.deal.serviceDate));
  const sortedRevisits = [...revisits].sort((a, b) =>
    REVISIT_ORDER[a.status] - REVISIT_ORDER[b.status]
    || (a.serviceDate ?? "9999").localeCompare(b.serviceDate ?? "9999"));

  const earnings = [...confirmed, ...done].reduce(
    (sum, d) => sum + d.members.reduce((s, m) => s + (m.finalPricePaise ?? d.currentPricePaise) * m.units, 0),
    0,
  );
  const commissionPaise = commission(earnings);

  const live = confirmedVisits.find(({ deal }) => deal.status === "in_progress");
  const flatsOnRoute = confirmedVisits.reduce((n, { jobs }) => n + jobs.filter((j) => j.status !== "completed").length, 0);
  const toSchedule = revisits.filter((r) => r.status === "awaiting_schedule").length;
  const openRevisits = revisits.filter((r) => r.status !== "completed").length;
  const primary = live
    ? { href: `#deal-${live.deal.id}`, label: `Continue route · ${live.deal.society.name}` }
    : toSchedule
      ? { href: "#revisits", label: `Schedule ${plural(toSchedule, "revisit")}`, urgent: true }
      : confirmedVisits[0]
        ? { href: `#deal-${confirmedVisits[0].deal.id}`, label: `Next service day · ${formatDate(confirmedVisits[0].deal.serviceDate)}` }
        : open.length
          ? { href: "#groups-filling", label: open.length === 1 ? "View open group" : "View open groups" }
          : undefined;

  return (
    <StaffWorkspace role="vendor" as="main">
      <StaffMasthead
        role="Vendor route sheet"
        title={vendor.name}
        context={<>★ {vendor.rating} · {vendor.jobsDone.toLocaleString("en-IN")} jobs done</>}
        primary={primary}
        tally={
          <StaffTally
            label="Crew workload"
            items={[
              { label: confirmedVisits.length === 1 ? "service day" : "service days", value: confirmedVisits.length, href: "#service-days" },
              { label: flatsOnRoute === 1 ? "flat still to visit" : "flats still to visit", value: flatsOnRoute },
              { label: toSchedule === 1 ? "revisit to schedule" : "revisits to schedule", value: toSchedule, urgent: true, href: "#revisits" },
              { label: open.length === 1 ? "group filling" : "groups filling", value: open.length, href: "#groups-filling" },
            ]}
          />
        }
        actions={
          <>
            {isOps && (
              <Link href="/ops" className={mastButtonClass}>
                Ops deals board
              </Link>
            )}
            <form action={signOut}>
              <button className={mastButtonClass}>Sign out</button>
            </form>
          </>
        }
      />
      <SectionNav
        label="Route sheet sections"
        items={[
          { href: "#service-days", label: "Service days", count: confirmedVisits.length },
          { href: "#revisits", label: "Revisits", count: openRevisits, urgent: toSchedule > 0 },
          { href: "#groups-filling", label: "Groups filling", count: open.length },
          { href: "#payouts", label: "Payouts" },
        ]}
      />

      <div className="sw-body">
        {isOps && (
          <form action="/vendor" method="get" className="card p-4 flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-64">
              <label htmlFor="vendor-select" className="block text-sm font-bold mb-1">Viewing as vendor</label>
              <select id="vendor-select" name="vendor" defaultValue={vendor.id} className="card h-11 w-full px-3 text-sm">
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <button className="btn btn-primary h-11 min-h-11 text-[13px]" type="submit">Open vendor</button>
          </form>
        )}

        <StaffSection
          id="service-days" title="Service days" count={confirmedVisits.length} tone={live ? "active" : undefined}
          lead={confirmedVisits.length ? "Ask the resident for the start code on arrival and the end code when you finish." : undefined}
        >
          {confirmedVisits.length ? (
            <div className="flex flex-col gap-4">
              {confirmedVisits.map(({ deal: d, jobs }) => {
                const finished = jobs.filter((j) => j.status === "completed").length;
                const underway = d.status === "in_progress";
                return (
                  <article
                    key={d.id} id={`deal-${d.id}`} tabIndex={-1} className="sw-route" data-live={underway || undefined}
                    aria-labelledby={`deal-${d.id}-title`}
                  >
                    <div className="sw-route__day">
                      <p className="sw-route__date">{formatDate(d.serviceDate)}</p>
                      <p className="sw-route__state">{underway ? "Underway" : "Confirmed"}</p>
                    </div>
                    <div className="sw-route__main">
                      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                        <div className="min-w-0">
                          <h3 id={`deal-${d.id}-title`} className="font-bold">
                            {d.sku.name} · {d.society.name}
                          </h3>
                          <p className="text-[13px] text-ink-500 tnum">
                            {finished} of {plural(jobs.length, "flat")} done · {rupees(d.currentPricePaise)} per {d.sku.unitLabel}
                          </p>
                        </div>
                        <OpsDealActions deal={d} />
                      </div>
                      {jobs.length ? (
                        <div
                          className="overflow-x-auto"
                          role="region"
                          aria-label={`Route sheet for ${d.sku.name} at ${d.society.name}`}
                          tabIndex={0}
                        >
                          <table className="sw-table w-full md:min-w-[660px] text-sm">
                            <thead>
                              <tr className="text-ink-500 text-left text-[12px]">
                                <th scope="col" className="py-1 font-semibold">Flat</th>
                                <th scope="col" className="font-semibold">Resident</th>
                                <th scope="col" className="font-semibold">Slot</th>
                                <th scope="col" className="font-semibold">Technician</th>
                                <th scope="col" className="font-semibold">Status</th>
                                <th scope="col" className="font-semibold">Job action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {jobs.map((j) => {
                                const now = underway && (j.status === "en_route" || j.status === "in_progress");
                                return (
                                  <tr key={j.id} className="border-t border-line" data-now={now || undefined}>
                                    <th scope="row" className="py-2 font-bold tnum text-left">{j.flat}</th>
                                    <td data-label="Resident">{j.name}</td>
                                    <td data-label="Slot" className="tnum">{j.slot}</td>
                                    <td data-label="Technician">{j.technician}</td>
                                    <td data-label="Status">
                                      <span
                                        className={`pill ${
                                          j.status === "completed" ? "bg-save-50 text-save-700"
                                            : now ? "bg-brand-50 text-brand-700" : "bg-canvas-alt text-ink-700"
                                        }`}
                                      >
                                        {j.status.replace("_", " ")}
                                      </span>
                                    </td>
                                    <td className="py-2">
                                      {underway && j.status === "en_route" && (
                                        <StartJobForm jobId={j.id} hint={DEMO ? j.startOtp : undefined} />
                                      )}
                                      {underway && j.status === "in_progress" && (
                                        <CompleteJobForm jobId={j.id} hint={DEMO ? j.endOtp : undefined} />
                                      )}
                                      {underway && j.status === "scheduled" && (
                                        <span className="text-[12px] text-ink-500">Waiting for the earlier slot</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <EmptyState title="No flats on this route yet." />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState title="No confirmed service days" />
          )}
        </StaffSection>

        <StaffSection
          id="revisits" headingId="revisit-route-sheet" title="Revisit route sheet" count={openRevisits}
          tone={toSchedule ? "urgent" : undefined}
          lead={toSchedule ? `Choose a date and time for ${plural(toSchedule, "revisit")}.` : undefined}
        >
          <div className="flex flex-col gap-3">
            {sortedRevisits.map((revisit) => {
              const headingId = `revisit-${revisit.id}`;
              return (
                <article key={revisit.id} aria-labelledby={headingId} className="card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 id={headingId} tabIndex={-1} className="font-bold scroll-mt-16">
                        {revisit.serviceName} · {revisit.societyName}
                      </h3>
                      <p className="text-[13px] text-ink-500">
                        {revisit.residentName} · Flat {revisit.flat}
                      </p>
                    </div>
                    <span
                      className={`pill ${
                        revisit.status === "completed" ? "bg-save-50 text-save-700"
                          : revisit.status === "awaiting_schedule" ? "bg-warn-50 text-warn-600" : "bg-canvas-alt text-ink-700"
                      }`}
                    >
                      {REVISIT_STATUS[revisit.status]}
                    </span>
                  </div>
                  {revisit.serviceDate && (
                    <p className="mt-3 text-sm tnum">
                      <time dateTime={revisit.serviceDate}>{formatRevisitDate(revisit.serviceDate)}</time>
                      {revisit.slot && <> · {revisit.slot}</>}
                      {revisit.technician && <> · {revisit.technician}</>}
                    </p>
                  )}
                  <dl className="mt-3 border-t border-line pt-3 space-y-2 text-[13px] wrap-break-word">
                    <div>
                      <dt className="font-bold">Reported issue</dt>
                      <dd className="text-ink-700">
                        {revisit.reason}
                        {revisit.detail && <p className="whitespace-pre-line">{revisit.detail}</p>}
                      </dd>
                    </div>
                    {revisit.instructions && (
                      <div>
                        <dt className="font-bold">Instructions from Ops</dt>
                        <dd className="text-ink-700 whitespace-pre-line">{revisit.instructions}</dd>
                      </div>
                    )}
                  </dl>
                  {revisit.status === "awaiting_schedule" && (
                    <div className="mt-3">
                      <RevisitScheduleForm jobId={revisit.id} earliestDate={earliestRevisitDate} />
                    </div>
                  )}
                  {revisit.status === "scheduled" && (
                    <div className="mt-3 space-y-3">
                      {isRevisitDue(revisit.serviceDate)
                        ? <StartJobForm jobId={revisit.id} hint={DEMO ? revisit.startOtp : undefined} />
                        : <p className="text-[13px] text-ink-500">Start code can be entered from the visit date.</p>}
                      <details key={`${revisit.serviceDate}-${revisit.slot}`}>
                        <summary className="w-fit cursor-pointer text-[13px] font-bold text-brand-700">Reschedule</summary>
                        <div className="mt-2">
                          <RevisitScheduleForm
                            jobId={revisit.id}
                            earliestDate={earliestRevisitDate}
                            currentDate={revisit.serviceDate ?? undefined}
                            currentSlot={revisit.slot}
                          />
                        </div>
                      </details>
                    </div>
                  )}
                  {revisit.status === "in_progress" && (
                    <div className="mt-3">
                      <CompleteJobForm jobId={revisit.id} hint={DEMO ? revisit.endOtp : undefined} />
                    </div>
                  )}
                </article>
              );
            })}
            {!revisits.length && (
              <EmptyState title="No revisits assigned" />
            )}
          </div>
        </StaffSection>

        <StaffSection
          id="groups-filling" title="Groups filling in your societies" count={open.length}
          lead={open.length ? "Update prices or confirm a group once it reaches its booking minimum." : undefined}
        >
          {open.length ? (
            <div className="grid md:grid-cols-2 gap-4">
              {open.map((d) => (
                <article key={d.id} className="card p-4">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <p className="font-bold">{d.sku.name}</p>
                      <p className="text-[13px] text-ink-500">
                        {d.society.name} · {formatDate(d.serviceDate)}
                      </p>
                    </div>
                    <Countdown to={d.joinDeadline} />
                  </div>
                  <p className="tnum text-[15px]">
                    <strong>{d.basisCount}</strong> {d.basisLabel} joined · you earn{" "}
                    <strong className="text-save-700">{rupees(d.currentPricePaise * d.unitsJoined)}</strong> if it locks
                    now
                  </p>
                  <p className="text-[13px] text-ink-500 mb-3">
                    Minimum {d.mvs} {d.basisLabel} · {d.flatsJoined} flats, {d.unitsJoined}{" "}
                    {d.sku.unitLabel}s in one trip
                  </p>
                  <SlabEditor deal={d} />
                  <div className="mt-3">
                    <OpsDealActions deal={d} />
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title="No groups filling right now." />
          )}
        </StaffSection>

        <StaffSection
          id="payouts" title="Payouts"
          lead={
            <span className="tnum">
              Booked {rupees(earnings)} · JODO commission (15%) {rupees(commissionPaise)} · net estimate{" "}
              <strong className="text-save-700">{rupees(earnings - commissionPaise)}</strong>
            </span>
          }
        >
          {confirmed.length + done.length ? (
            <div className="card p-4">
              <table className="sw-table w-full text-sm">
                <thead>
                  <tr className="text-ink-500 text-left text-[12px]">
                    <th className="py-1 font-semibold">Group</th>
                    <th className="font-semibold">Flats</th>
                    <th className="font-semibold">Gross</th>
                    <th className="font-semibold">Commission</th>
                    <th className="font-semibold">Net estimate</th>
                  </tr>
                </thead>
                <tbody>
                  {[...confirmed, ...done].map((d) => {
                    const gross = d.members.reduce((s, m) => s + (m.finalPricePaise ?? d.currentPricePaise) * m.units, 0);
                    const comm = commission(gross);
                    return (
                      <tr key={d.id} className="border-t border-line">
                        <td className="py-2 font-bold">
                          {d.sku.name} · {d.society.name}
                        </td>
                        <td data-label="Flats" className="tnum">{d.flatsJoined}</td>
                        <td data-label="Gross" className="tnum">{rupees(gross)}</td>
                        <td data-label="Commission" className="tnum text-ink-500">−{rupees(comm)}</td>
                        <td data-label="Net estimate" className="tnum font-bold text-save-700">{rupees(gross - comm)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No payout estimates yet" />
          )}
        </StaffSection>
      </div>
    </StaffWorkspace>
  );
}
