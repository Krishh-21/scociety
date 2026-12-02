import Link from "next/link";
import { isDemoMode } from "@/lib/auth-mode";
import { listSkus } from "@/lib/deals";
import { rupees } from "@/lib/pricing";
import { FAQ } from "@/lib/faq";
import type { Sku } from "@/lib/types";
import { FaqList, MarketingShell, WRAP } from "./marketing";
import { SocietyLeadForm } from "./marketing-client";
import { BRAND_HI } from "./landing/brand";
import { LandingDock } from "./landing/LandingDock";
import { SocietyScene } from "./landing/SocietyScene";
import "./landing/landing.css";

const basisOf = (s: Sku) => (s.ladderBasis === "units" ? `${s.unitLabel}s` : "flats");

/* Display faces for the landing page only. React hoists these into <head>. */
const FONTS =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..650&family=Instrument+Serif&display=swap";
const FONT_HI = `https://fonts.googleapis.com/css2?family=Yatra+One&display=swap&text=${encodeURIComponent(BRAND_HI)}`;

export default async function Landing() {
  const demo = isDemoMode();
  const skus = demo ? await listSkus() : [];
  const services = skus
    .map((s) => {
      const slabs = [...s.defaultSlabs].sort((a, b) => a.minFlats - b.minFlats);
      const best = slabs.at(-1);
      return best ? { sku: s, best } : null;
    })
    .filter((x) => x !== null);

  return (
    <MarketingShell>
      <link rel="stylesheet" href={FONTS} precedence="default" />
      <link rel="stylesheet" href={FONT_HI} precedence="default" />
      <div className="lx">
        {/* ------------------------------------------------------------ hero */}
        <section aria-labelledby="hero-title" className="lx-hero">
          <div className={`${WRAP} lx-hero__grid`}>
            <div className="lx-hero__copy lx-tour-intro">
              <p className="lx-kicker">For housing societies</p>
              <h1 id="hero-title" className="lx-title">
                From the gate to your flat
              </h1>
              <p className="lx-lede">
                Let a delivery into B-1204, reserve the court for six or find out who’s fixing the lift.
              </p>
              <div id="lx-hero-cta" className="lx-cta">
                <Link href="/login?join=1" className="btn btn-primary h-12 px-5 text-[16px]">
                  Join your society
                </Link>
                <Link href="/login" className="btn mk-btn-outline h-12 px-1 text-[16px]">
                  Sign in
                </Link>
              </div>
              <Link href="#request" className="lx-setup-link">Set up a new society</Link>
            </div>
            <SocietyScene demo={demo} />
          </div>
        </section>

        {/* -------------------------------------------------------- features */}
        <section id="features" aria-labelledby="features-title" className="lx-sec lx-floors scroll-mt-20">
          {/* Older links pointed at #how. */}
          <span id="how" className="block scroll-mt-20" aria-hidden="true" />
          <div className={`${WRAP} py-16 sm:py-24`}>
            <div className="lx-floors__head">
              <div>
                <h2 id="features-title" className="lx-h2">
                  Around the society
                </h2>
              </div>
              <p className="lx-sublede">
                Follow a visitor from arrival to checkout, a maintenance bill to its receipt, or a repair through to completion.
              </p>
            </div>

            <div className="lx-building">
              <nav aria-label="Society features" className="lx-lift">
                <ol>
                  {FLOORS.map((f) => (
                    <li key={f.id}>
                      <a href={`#floor-${f.id}`} data-tone={f.tone}>
                        {f.short}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>

              <ol className="lx-stack">
                {FLOORS.map((f) => (
                  <li key={f.id} id={`floor-${f.id}`} className="lx-floor scroll-mt-24" data-tone={f.tone}>
                    <div className="lx-floor__body">
                      <h3 className="lx-h3">{f.title}</h3>
                      <p className="lx-floor__who">{f.who}</p>
                      <ul className="lx-points">
                        {f.points.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                      {f.note && <p className="lx-floor__note">{f.note}</p>}
                    </div>
                    {/* A small sketch with sample data — decorative; the list says it all. */}
                    <div className="lx-floor__art" aria-hidden="true">
                      <FloorArt id={f.id} />
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="lx-terrace">
              <ul>
                {TERRACE.map(([t, b]) => (
                  <li key={t}>
                    <h3 className="lx-h4">{t}</h3>
                    <p>{b}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------- roles */}
        <section id="roles" aria-labelledby="roles-title" className="lx-sec lx-night scroll-mt-20">
          <div className={`${WRAP} py-16 sm:py-24`}>
            <h2 id="roles-title" className="lx-h2 max-w-3xl">
              Who does what
            </h2>
            <ul className="lx-keys">
              {ROLES(demo).map((r) => (
                <li key={r.role} className="lx-key" data-tone={r.tone}>
                  <div className="lx-key__tag">
                    <h3 className="lx-key__role">{r.role}</h3>
                    <ul className="lx-key__list">
                      {r.items.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ------------------------------------------------- home services */}
        {demo && (
          <section id="services" aria-labelledby="services-title" className="lx-sec lx-services scroll-mt-20">
            <span id="ladder" className="block scroll-mt-20" aria-hidden="true" />
            <div className={`${WRAP} py-16 sm:py-24 lx-services__grid`}>
              <div>
                <h2 id="services-title" className="lx-h2">
                  Book a service with your neighbours
                </h2>
                <p className="lx-sublede mt-5">
                  AC servicing, deep cleaning and other routine jobs can be booked as a group: one verified vendor, one
                  day, and a published price ladder that falls as more flats join. Everyone pays the final group price,
                  and the committee can choose to approve each group before it opens.
                </p>
                <div className="flex flex-wrap gap-x-6 gap-y-3 mt-6 text-[15px] font-semibold">
                  <Link href="/help#home-services" className="lx-link">
                    How group booking works <span aria-hidden="true">→</span>
                  </Link>
                  <Link href="/partners" className="lx-link">
                    For service partners <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>

              {services.length > 0 && (
                <div className="flex flex-col gap-6 min-w-0">
                  <div className="lx-table">
                    <table className="w-full text-[14px]">
                      <caption className="sr-only">Current catalogue: solo price and best group price per service</caption>
                      <thead>
                        <tr>
                          <th scope="col">Service</th>
                          <th scope="col" className="text-right">Solo</th>
                          <th scope="col" className="text-right">In a group</th>
                        </tr>
                      </thead>
                      <tbody>
                        {services.map(({ sku, best }) => (
                          <tr key={sku.id}>
                            <th scope="row">
                              {sku.name}
                              <span>
                                per {sku.unitLabel} · group price at {best.minFlats}+ {basisOf(sku)}
                              </span>
                            </th>
                            <td className="tnum text-right lx-table__solo">{rupees(sku.listPricePaise)}</td>
                            <td className="tnum text-right lx-table__group">{rupees(best.pricePaise)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ------------------------------------------------- expectations */}
        <section id="trust" aria-labelledby="trust-title" className="lx-sec lx-trust scroll-mt-20">
          <span id="promises" className="block scroll-mt-20" aria-hidden="true" />
          <div className={`${WRAP} py-16 sm:py-24 lx-trust__grid`}>
            <div>
              <h2 id="trust-title" className="lx-h2">
                Your society’s records
              </h2>
            </div>
            <div className="lx-notice">
              <dl className="lx-rules">
                {TRUST.map(([t, b]) => (
                  <div key={t}>
                    <dt>{t}</dt>
                    <dd>{b}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------- request */}
        <section id="request" aria-labelledby="request-title" className="lx-sec lx-request scroll-mt-20">
          <span id="societies" className="block scroll-mt-20" aria-hidden="true" />
          <div className={`${WRAP} relative py-16 sm:py-24 lx-request__grid`}>
            <div>
              <h2 id="request-title" className="lx-h2">
                Set up your society
              </h2>
              <p className="lx-sublede mt-5">
                Residents, secretaries and facility managers can all ask. Tell us a little about the society and we’ll
                call to plan the setup with your committee.
              </p>
              <ol className="lx-path-steps">
                {[
                  ["We call you", "We talk through your towers, flats, committee members and gate."],
                  ["We set up the society", "Committee roles and guard access are in place before residents arrive."],
                  ["Residents sign in", demo
                    ? "In the demo, residents choose a society and claim an available flat."
                    : "Each resident requests their flat. The secretary reviews the request."],
                ].map(([t, b], i) => (
                  <li key={t}>
                    <span className="tnum" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-[16px]">{t}</p>
                      <p className="text-[15px] text-ink-700 leading-relaxed">{b}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div className="lx-form">
              <h3 className="text-[22px] font-semibold mb-1">Request a setup call</h3>
              <p className="text-[14px] text-ink-500 mb-6">All fields are required unless marked optional.</p>
              <SocietyLeadForm />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------- faq */}
        <section id="faq" aria-labelledby="faq-title" className="lx-sec scroll-mt-20">
          <div className={`${WRAP} py-16 sm:py-24 grid lg:grid-cols-[1fr_1.6fr] gap-10 lg:gap-16 [&>*]:min-w-0`}>
            <div>
              <h2 id="faq-title" className="lx-h2">
                Questions from committees
              </h2>
              <p className="text-[15px] text-ink-500 mt-5">
                More in{" "}
                <Link href="/help" className="text-brand-700 font-semibold underline underline-offset-2">
                  Help
                </Link>
                .
              </p>
            </div>
            <FaqList items={FAQ} />
          </div>
        </section>

        <LandingDock />
      </div>
    </MarketingShell>
  );
}

/* ---------------------------------------------------------------- content */

type Tone = "gate" | "notices" | "dues" | "help";

const FLOORS: {
  id: "gate" | "notices" | "dues" | "helpdesk";
  short: string;
  tone: Tone;
  title: string;
  who: string;
  points: string[];
  note?: string;
}[] = [
  {
    id: "gate",
    short: "Gate",
    tone: "gate",
    title: "Visitors & the gate",
    who: "Residents · Guards",
    points: [
      "The guard logs a guest, delivery or home help against a flat.",
      "The resident approves or denies from their phone.",
      "Check-in and check-out build a daily log the committee can review.",
      "Expecting someone? A guest pass has a 12-character code, valid for 24 hours.",
    ],
  },
  {
    id: "notices",
    short: "Community",
    tone: "notices",
    title: "Notices, meetings & polls",
    who: "Committee · Residents",
    points: [
      "Post notices and pin the one everybody must read.",
      "Schedule a meeting, collect RSVPs, record attendance and publish the minutes.",
      "Run a poll with two to six options — one vote per member, counted live.",
    ],
  },
  {
    id: "dues",
    short: "Accounts",
    tone: "dues",
    title: "Maintenance dues & accounts",
    who: "Committee · Residents",
    points: [
      "Issue each month’s dues to every flat, with line items.",
      "Record payments by UPI, bank transfer, cash or cheque — the flat gets a receipt.",
      "Log expenses and vendor bills, note the bank balance and share a monthly statement.",
      "Remind flats with outstanding dues in the app.",
    ],
    note: "JODO keeps the record; it doesn’t collect the money.",
  },
  {
    id: "helpdesk",
    short: "Helpdesk",
    tone: "help",
    title: "Complaints helpdesk",
    who: "Residents · Committee",
    points: [
      "Raise an issue by category — lift, water, electricity, parking, waste or security.",
      "The committee assigns it to a staff member or team.",
      "It moves from Open to Assigned to In progress to Resolved, every update on record.",
    ],
  },
];

const TERRACE: [string, string][] = [
  ["Amenity reservations", "Book the clubhouse, hall or court for a time slot. Overlapping bookings are refused."],
  ["One notification centre", "Visitor requests, new notices and dues reminders land in the app’s notification centre."],
  ["Committee dashboard", "Dues collected this month, outstanding dues, open complaints and today’s visitors at a glance."],
];

const ROLES = (demo: boolean) =>
  [
    {
      role: "Residents",
      tone: "gate" as Tone,
      items: [
        "Approve or deny visitors waiting at the gate",
        "Create guest passes for expected visitors",
        "Read notices, RSVP to meetings and vote in polls",
        "See maintenance bills, payments and receipts",
        "Raise complaints and follow their status",
        "Reserve amenities",
      ],
    },
    {
      role: "Committee",
      tone: "notices" as Tone,
      items: [
        "Publish and pin notices; schedule meetings and record minutes",
        "Issue monthly dues and record collections",
        "Track expenses, vendor bills and the bank balance",
        "Assign complaints and update their progress",
        "Give security staff access to the gate log",
        ...(demo ? [] : ["Review flat requests and update resident access"]),
        ...(demo ? ["Approve home-service groups before they go live"] : []),
      ],
    },
    {
      role: "Security guard",
      tone: "help" as Tone,
      items: [
        "Lands straight on the visitor log after signing in",
        "Logs guests, deliveries and home help against a flat",
        "Sees the resident’s decision as soon as it’s made",
        "Redeems guest-pass codes",
        "Records check-in and check-out",
      ],
    },
  ] as const;

const TRUST: [string, string][] = [
  ["Private to your society", "Only verified residents see your society’s notices, polls and neighbours. Each flat can be claimed by one verified account."],
  ["Roles, not group admins", "Committee tools are only for committee members. Guards see the visitor log for their gate — not dues or complaints."],
  ["A visitor at your gate", "Verified residents can turn on phone alerts for their flat. Approve or deny the visitor from a supported notification, or open the entry ticket in JODO."],
  ["Records you can trace", "Payments, complaint updates and visitor decisions are saved with who made them and when."],
];

/* ----------------------------------------------------------------- pieces */

function FloorArt({ id }: { id: (typeof FLOORS)[number]["id"] }) {
  if (id === "gate") {
    return (
      <div className="lx-sheet">
        <p className="lx-sheet__bar">
          <span>Main gate · today</span>
          <span>Guard</span>
        </p>
        <ul className="lx-log">
          {[
            ["Delivery", "B-1204", "Approved", "ok"],
            ["Guest pass", "A-402", "Checked in", "quiet"],
            ["Home help", "C-801", "Waiting", "amber"],
          ].map(([k, flat, s, tone]) => (
            <li key={flat}>
              <span className="min-w-0 truncate">
                <strong>{k}</strong> <span className="mk-flat">{flat}</span>
              </span>
              <span className={`mk-chip mk-chip--${tone}`}>{s}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (id === "notices") {
    return (
      <div className="lx-sheet lx-sheet--tilt">
        <p className="flex items-center gap-2 min-w-0">
          <span className="mk-chip mk-chip--quiet">Pinned</span>
          <strong className="truncate">Water supply off Sat, 10 am–1 pm</strong>
        </p>
        <p className="lx-sheet__q">Repaint Tower B this year?</p>
        <PollBar label="Yes" pct={64} />
        <PollBar label="Next year" pct={36} quiet />
      </div>
    );
  }
  if (id === "dues") {
    return (
      <div className="lx-sheet lx-bill">
        <p className="lx-sheet__bar">
          <span className="tnum">Flat B-1204 · November</span>
          <span>Bill</span>
        </p>
        <dl>
          <div>
            <dt>Maintenance</dt>
            <dd className="tnum">₹3,000</dd>
          </div>
          <div>
            <dt>Sinking fund</dt>
            <dd className="tnum">₹450</dd>
          </div>
          <div className="lx-bill__total">
            <dt>Total</dt>
            <dd className="tnum">₹3,450</dd>
          </div>
        </dl>
        <span className="lx-stamp">Paid · UPI</span>
      </div>
    );
  }
  return (
    <div className="lx-sheet">
      <p className="flex items-start justify-between gap-3">
        <strong className="min-w-0">Lift stuck at 7th floor · Tower A</strong>
      </p>
      <ol className="lx-status">
        {["Open", "Assigned", "In progress", "Resolved"].map((s, i) => (
          <li key={s} data-on={i <= 2 ? "" : undefined} data-now={i === 2 ? "" : undefined}>
            {s}
          </li>
        ))}
      </ol>
      <p className="text-ink-500 text-[12px] mt-2">Assigned to: Lift AMC team</p>
    </div>
  );
}

function PollBar({ label, pct, quiet = false }: { label: string; pct: number; quiet?: boolean }) {
  return (
    <div className="lx-poll">
      <div className="flex justify-between gap-3">
        <span className="truncate min-w-0">{label}</span>
        <span className="tnum font-semibold">{pct}%</span>
      </div>
      <div className="lx-poll__track">
        <div data-quiet={quiet ? "" : undefined} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
