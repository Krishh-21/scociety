import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui";
import "./resident-workspace.css";

/**
 * Presentational building blocks for the signed-in resident home and the
 * society page. Everything here is data-in, markup-out: no fetching, no
 * session, no lib imports, so the pages decide what is true and these decide
 * how it reads.
 */

export type WorkspaceLink = { href: string; label: string; srLabel?: string };

function ArrowLink({ link, className }: { link: WorkspaceLink; className: string }) {
  return (
    <Link href={link.href} className={className}>
      {link.label}
      {link.srLabel && <span className="sr-only"> {link.srLabel}</span>}
      <span aria-hidden="true" className="rw-arrow">›</span>
    </Link>
  );
}

/* ------------------------------------------------------------ next action */

/**
 * The one thing on the home screen that most deserves the resident's next
 * minute. Tone carries meaning: urgent (someone is waiting / money overdue),
 * due (something to do soon) or calm (nothing needs you).
 */
export function NextAction({
  headingId,
  tone,
  kicker,
  title,
  detail,
  figure,
  primary,
  secondary,
  children,
  then,
}: {
  headingId: string;
  tone: "urgent" | "due" | "calm";
  kicker: string;
  title: string;
  detail?: ReactNode;
  /** A large figure such as an amount due. */
  figure?: string;
  primary?: WorkspaceLink;
  secondary?: WorkspaceLink;
  /** Inline controls, e.g. approve / deny forms for gate requests. */
  children?: ReactNode;
  /** Smaller follow-on items that are also waiting. */
  then?: { href: string; label: string; meta?: string; icon: IconName }[];
}) {
  return (
    <section className="rw rw-next" data-tone={tone} aria-labelledby={headingId}>
      <div className="rw-next__body">
        <p className="rw-kicker">{kicker}</p>
        <h2 id={headingId} className="rw-next__title">{title}</h2>
        {figure && <p className="rw-next__figure tnum">{figure}</p>}
        {detail && <div className="rw-next__detail">{detail}</div>}
        {children}
        {(primary || secondary) && (
          <div className="rw-next__actions">
            {primary && <ArrowLink link={primary} className="rw-btn rw-btn--solid" />}
            {secondary && <ArrowLink link={secondary} className="rw-textlink" />}
          </div>
        )}
      </div>
      {then && then.length > 0 && (
        <div className="rw-next__then">
          <p className="rw-label">Also on your list</p>
          <ul role="list">
            {then.map((item) => (
              <li key={`${item.href}-${item.label}`}>
                <Link href={item.href} className="rw-then">
                  <span className="rw-then__icon" aria-hidden="true"><Icon name={item.icon} size={16} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="rw-then__label">{item.label}</span>
                    {item.meta && <span className="rw-then__meta">{item.meta}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** One gate request inside the NextAction card, with its decision controls. */
export function GateTicket({
  name,
  kind,
  flat,
  waited,
  ticketHref,
  children,
}: {
  name: string;
  kind: string;
  flat: string;
  waited: string;
  ticketHref: string;
  children: ReactNode;
}) {
  return (
    <li className="rw-ticket">
      <div className="rw-ticket__head">
        <span className="rw-flat rw-flat--plate">Flat {flat}</span>
        <span className="rw-ticket__time">{waited}</span>
      </div>
      <p className="rw-ticket__name">{name}</p>
      <p className="rw-ticket__meta">{kind}</p>
      {children}
      <Link href={ticketHref} className="rw-ticket__link">
        Open entry ticket<span className="sr-only"> for {name}</span> <span aria-hidden="true">›</span>
      </Link>
    </li>
  );
}

/* ----------------------------------------------------------- everyday tasks */

export type Task = {
  href: string;
  label: string;
  icon: IconName;
  note?: string;
  badge?: number;
  /** Screen-reader wording for the badge, e.g. "2 waiting". */
  badgeLabel?: string;
};

export function TaskStrip({ label, tasks }: { label: string; tasks: Task[] }) {
  return (
    <nav aria-label={label} className="rw">
      <ul className="rw-tasks" role="list">
        {tasks.map((task) => (
          <li key={task.href}>
            <Link href={task.href} className="rw-task">
              <span className="rw-task__icon" aria-hidden="true">
                <Icon name={task.icon} size={18} />
              </span>
              <span className="rw-task__text">
                <span className="rw-task__label">
                  {task.label}
                  {task.badge ? <span className="rw-task__badge tnum" aria-hidden="true">{task.badge}</span> : null}
                  {task.badge && task.badgeLabel ? <span className="sr-only">, {task.badgeLabel}</span> : null}
                </span>
                {task.note && <span className="rw-task__note">{task.note}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* ------------------------------------------------------------ committee desk */

export function Desk({
  headingId,
  kicker,
  title,
  summary,
  children,
  footer,
}: {
  headingId: string;
  kicker: string;
  title: string;
  summary?: string;
  children: ReactNode;
  footer?: WorkspaceLink[];
}) {
  return (
    <section className="rw rw-desk" aria-labelledby={headingId}>
      <header className="rw-desk__head">
        <p className="rw-kicker">{kicker}</p>
        <h2 id={headingId} className="rw-desk__title">{title}</h2>
        {summary && <p className="rw-desk__summary">{summary}</p>}
      </header>
      <div className="rw-desk__grid">{children}</div>
      {footer && footer.length > 0 && (
        <ul className="rw-desk__footer" role="list">
          {footer.map((link) => (
            <li key={link.href}><ArrowLink link={link} className="rw-chip" /></li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DeskCard({
  headingId,
  icon,
  title,
  figure,
  figureLabel,
  tone,
  lines,
  items,
  empty,
  primary,
  secondary,
}: {
  headingId: string;
  icon: IconName;
  title: string;
  figure?: string;
  figureLabel?: string;
  tone?: "urgent" | "ok";
  lines?: ReactNode[];
  items?: { href: string; label: string; meta?: string }[];
  /** Shown instead of the figure when there is nothing to work on. */
  empty?: string;
  primary: WorkspaceLink;
  secondary?: WorkspaceLink;
}) {
  return (
    <section className="rw-card" data-tone={tone} aria-labelledby={headingId}>
      <h3 id={headingId} className="rw-card__title">
        <span className="rw-card__icon" aria-hidden="true"><Icon name={icon} size={16} /></span>
        {title}
      </h3>
      <div className="rw-card__body">
        {empty ? (
          <p className="rw-card__empty">
            <Icon name="check" size={16} /> {empty}
          </p>
        ) : (
          figure !== undefined && (
            <p className="rw-card__figure">
              <span className="tnum">{figure}</span>
              {figureLabel && <span className="rw-card__figure-label">{figureLabel}</span>}
            </p>
          )
        )}
        {lines && lines.length > 0 && (
          <ul className="rw-card__lines" role="list">
            {lines.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        )}
        {items && items.length > 0 && (
          <ul className="rw-card__items" role="list">
            {items.map((item) => (
              <li key={`${item.href}-${item.label}`}>
                <Link href={item.href} className="rw-card__item">
                  <span className="rw-card__item-label">{item.label}</span>
                  {item.meta && <span className="rw-card__item-meta">{item.meta}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="rw-card__actions">
        <ArrowLink link={primary} className="rw-textlink rw-textlink--strong" />
        {secondary && <ArrowLink link={secondary} className="rw-textlink rw-textlink--quiet" />}
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- headings */

/** A strong editorial section heading with an optional link on the right. */
export function SectionTitle({ id, kicker, title, link }: { id: string; kicker?: string; title: string; link?: WorkspaceLink }) {
  return (
    <div className="rw rw-section">
      <div className="min-w-0">
        {kicker && <p className="rw-kicker">{kicker}</p>}
        <h2 id={id} className="rw-section__title">{title}</h2>
      </div>
      {link && <ArrowLink link={link} className="rw-textlink" />}
    </div>
  );
}


/** A row of labelled figures, each a link to where the number comes from. */
export function Ledger({ headingId, title, link, rows }: {
  headingId: string;
  title: string;
  link?: WorkspaceLink;
  rows: { label: string; value: string; note?: string; href: string; tone?: "urgent" | "ok" }[];
}) {
  return (
    <section className="rw rw-ledger" aria-labelledby={headingId}>
      <div className="rw-ledger__head">
        <h2 id={headingId} className="rw-ledger__title">{title}</h2>
        {link && <ArrowLink link={link} className="rw-textlink" />}
      </div>
      <ul className="rw-ledger__rows" role="list">
        {rows.map((row) => (
          <li key={row.label}>
            <Link href={row.href} className="rw-ledger__row" data-tone={row.tone}>
              <span className="rw-ledger__label">{row.label}</span>
              <span className="rw-ledger__value tnum">{row.value}</span>
              {row.note && <span className="rw-ledger__note">{row.note}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
