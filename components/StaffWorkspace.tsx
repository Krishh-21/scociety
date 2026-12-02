/**
 * Presentational frame for the three staff workspaces: the guard's gate shift
 * register, the vendor's route sheet and the ops triage board. Pure layout —
 * no data access, no client state — so any page can wrap its own sections.
 *
 * Colour comes from staff-workspace.css, which re-points the global tokens
 * (canvas, surface, line, brand) inside `.sw` so existing cards, buttons and
 * forms pick up the warm civic palette without being rewritten.
 */
import type { ReactNode } from "react";
import "./staff-workspace.css";

export type StaffRole = "guard" | "vendor" | "ops";

export function StaffWorkspace({
  role,
  as: Tag = "div",
  children,
}: {
  role: StaffRole;
  /** Vendor and ops pages are the whole document, so they render as <main>. */
  as?: "div" | "main";
  children: ReactNode;
}) {
  return (
    <Tag className="sw" data-staff-role={role}>
      {children}
    </Tag>
  );
}

export type TallyItem = {
  label: string;
  value: number | string;
  /** Terracotta when a non-zero count needs someone to act now. */
  urgent?: boolean;
  href?: string;
};

/** A short line of real counts — part of the header, not a row of cards. */
export function StaffTally({ items, label }: { items: TallyItem[]; label: string }) {
  return (
    <ul className="sw-tally" aria-label={label}>
      {items.map(({ label: itemLabel, value, urgent, href }) => {
        const zero = value === 0 || value === "0";
        const hot = urgent && !zero;
        const body = (
          <>
            <span className="sw-tally__value tnum">{value}</span>
            <span className="sw-tally__label">{itemLabel}</span>
          </>
        );
        return (
          <li key={itemLabel} className="sw-tally__item" data-hot={hot || undefined} data-zero={zero || undefined}>
            {href ? <a href={href} className="sw-tally__link">{body}</a> : body}
          </li>
        );
      })}
    </ul>
  );
}

export function StaffMasthead({
  role,
  title,
  context,
  tally,
  primary,
  actions,
}: {
  /** What this screen is for, in the staff member's words: "Gate shift register". */
  role: string;
  title: string;
  context?: ReactNode;
  tally?: ReactNode;
  /** The one thing to do next. Omit it when there is nothing waiting. */
  primary?: { href: string; label: string; urgent?: boolean };
  /** Sign out and any cross-console links. */
  actions?: ReactNode;
}) {
  return (
    <header className="sw-mast">
      <div className="sw-mast__inner">
        <div className="sw-mast__top">
          <div className="min-w-0">
            <p className="sw-mast__role">{role}</p>
            <h1 className="sw-mast__title">{title}</h1>
            {context && <div className="sw-mast__context">{context}</div>}
          </div>
          {actions && <div className="sw-mast__actions">{actions}</div>}
        </div>
        {(tally || primary) && (
          <div className="sw-mast__bottom">
            {tally}
            {primary && (
              <a href={primary.href} className="btn sw-mast__primary" data-urgent={primary.urgent || undefined}>
                {primary.label}
                <span aria-hidden="true">→</span>
              </a>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

/** Button styling for links and sign-out inside the masthead. */
export const mastButtonClass = "btn sw-mast__btn";

export type SectionNavItem = { href: string; label: string; count?: number; urgent?: boolean };

/** Jump links to the sections on this page. Counts are the same numbers the sections show. */
export function SectionNav({ label, items }: { label: string; items: SectionNavItem[] }) {
  return (
    <nav className="sw-nav" aria-label={label}>
      <ul className="sw-nav__list">
        {items.map(({ href, label: itemLabel, count, urgent }) => (
          <li key={href}>
            <a href={href} className="sw-nav__link" data-hot={(urgent && !!count) || undefined} data-zero={count === 0 || undefined}>
              {itemLabel}
              {count !== undefined && <span className="sw-nav__count tnum">{count}</span>}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export type SectionTone = "urgent" | "attention" | "active" | "quiet";

export function StaffSection({
  id,
  title,
  count,
  lead,
  tone,
  aside,
  headingId,
  children,
  className = "",
}: {
  id: string;
  title: string;
  count?: number;
  lead?: ReactNode;
  /** Rule colour on the section edge: terracotta, amber, teal or none. */
  tone?: SectionTone;
  /** Right side of the heading row — a live-refresh control, a filter. */
  aside?: ReactNode;
  /** Keep an existing heading id when other pages or tests link to it. */
  headingId?: string;
  children: ReactNode;
  className?: string;
}) {
  const hid = headingId ?? `${id}-title`;
  return (
    <section
      id={id} tabIndex={-1} aria-labelledby={hid} className={`sw-section ${className}`}
      data-tone={tone} data-empty={count === 0 || undefined}
    >
      <div className="sw-section__head">
        <h2 id={hid} className="sw-section__title">
          {title}
          {count !== undefined && <span className="sw-section__count tnum">{count}</span>}
        </h2>
        {aside}
      </div>
      {lead && <div className="sw-section__lead">{lead}</div>}
      {children}
    </section>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="sw-empty">
      <p className="sw-empty__title">{title}</p>
      {children && <p className="sw-empty__body">{children}</p>}
    </div>
  );
}
