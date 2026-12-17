import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2, type LucideIcon } from 'lucide-react';
import { avatarStyle, displayName, initials } from '../lib/me';
import { certaintyOf } from '../lib/events';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

/* ---------- Buttons ---------- */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement>;

export function IconButton({ label, icon: Icon, badge, className, ...rest }: BtnProps & { label: string; icon: LucideIcon; badge?: number | boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'relative inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-full bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low active:scale-95 transition duration-120 ease-state',
        className,
      )}
      {...rest}
    >
      <Icon size={20} strokeWidth={2} aria-hidden />
      {badge ? (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-on-primary font-label text-label-sm flex items-center justify-center border-2 border-surface">
          {typeof badge === 'number' ? badge : ''}
        </span>
      ) : null}
    </button>
  );
}

export function PrimaryButton({ children, icon: Icon, loading, variant = 'primary', className, ...rest }: BtnProps & { icon?: LucideIcon; loading?: boolean; variant?: 'primary' | 'success' | 'soft' | 'outline' }) {
  const styles = {
    primary: 'bg-primary text-on-primary hover:bg-brand-orange shadow-sm',
    success: 'bg-success text-on-success shadow-sm',
    soft: 'bg-secondary-container text-on-secondary-container hover:brightness-95',
    outline: 'bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low',
  }[variant];
  return (
    <button
      type="button"
      className={cx(
        'w-full inline-flex items-center justify-center gap-gutter-sm min-h-[52px] px-gutter-xl rounded-full font-label text-label-lg active:scale-[0.97] transition duration-120 ease-state disabled:opacity-50 disabled:active:scale-100',
        styles,
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 size={20} className="animate-spin" aria-hidden /> : Icon ? <Icon size={20} aria-hidden /> : null}
      {children}
    </button>
  );
}

/* ---------- Chips ---------- */

export function Chip({ active, icon: Icon, children, className, ...rest }: BtnProps & { active?: boolean; icon?: LucideIcon }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cx(
        'shrink-0 inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-lg rounded-full font-label text-label-md transition duration-120 ease-state active:scale-95',
        active ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low',
        className,
      )}
      {...rest}
    >
      {Icon && <Icon size={16} className={active ? '' : 'text-primary'} aria-hidden />}
      {children}
    </button>
  );
}

export function Tag({ children, tone = 'yellow', className }: { children: ReactNode; tone?: 'yellow' | 'white' | 'green'; className?: string }) {
  const styles = {
    yellow: 'bg-secondary-container text-on-secondary-container',
    white: 'bg-surface-container-lowest text-primary',
    green: 'bg-success text-on-success',
  }[tone];
  return (
    <span className={cx('inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full font-label text-label-md shadow-sm', styles, className)}>
      {children}
    </span>
  );
}

export function CertaintyLabel({ value, className }: { value: string | null | undefined; className?: string }) {
  const c = certaintyOf(value);
  return (
    <span className={cx('inline-flex items-center gap-1.5 font-label text-label-md', c.text, className)}>
      <span className={cx('w-2 h-2 rounded-full', c.dot)} aria-hidden />
      {c.label}
    </span>
  );
}

/* ---------- Avatars ---------- */

export function Avatar({
  userId,
  name,
  label: labelOverride,
  size = 36,
  className,
}: {
  userId: string;
  name?: string | null;
  label?: string;
  size?: number;
  className?: string;
}) {
  const label = labelOverride || displayName(userId, name);
  return (
    <span
      className={cx('inline-flex items-center justify-center rounded-full font-label shrink-0 border-2 border-surface-container-lowest', avatarStyle(userId), className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden
    >
      {initials(label)}
    </span>
  );
}

/** Overlapping avatars; uses placeholders when only a count is known. */
export function AvatarStack({
  ids,
  names,
  count,
  size = 28,
  max = 3,
}: {
  ids?: string[];
  /** Pseudos by user id, for the initials. */
  names?: Record<string, string | null>;
  count?: number;
  size?: number;
  max?: number;
}) {
  const list = (ids ?? Array.from({ length: Math.min(max, count ?? 0) }, (_, i) => `placeholder-${i}`)).slice(0, max);
  if (!list.length) return null;
  return (
    <span className="flex -space-x-2">
      {list.map((id) => (
        <Avatar key={id} userId={id} name={names?.[id]} size={size} />
      ))}
    </span>
  );
}

/* ---------- States ---------- */

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <section className="bg-surface-container-lowest rounded-xl p-gutter-xl border border-surface-container text-center flex flex-col items-center gap-gutter-md">
      <div className="w-16 h-16 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
        <Icon size={30} aria-hidden />
      </div>
      <div className="flex flex-col gap-gutter-xs">
        <h2 className="font-headline text-headline-sm text-on-surface">{title}</h2>
        <p className="font-body text-body-md text-on-surface-variant text-pretty">{text}</p>
      </div>
      {action}
    </section>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <div className={cx('flex items-center justify-center py-section', className)} role="status" aria-label="Chargement">
      <Loader2 size={28} className="animate-spin text-primary" aria-hidden />
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div className="bg-surface-container-lowest rounded-xl p-gutter-md border border-surface-container flex flex-col gap-gutter-md animate-pulse">
      <div className="h-44 rounded-md bg-surface-container" />
      <div className="h-5 w-2/3 rounded-full bg-surface-container" />
      <div className="h-4 w-1/2 rounded-full bg-surface-container-low" />
    </div>
  );
}

/* ---------- Screen header ---------- */

export function TopBar({ left, title, right }: { left?: ReactNode; title?: ReactNode; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm border-b border-surface-container">
      <div className="w-11 shrink-0">{left}</div>
      <div className="flex-1 text-center font-title text-title-md text-on-surface truncate">{title}</div>
      <div className="w-11 shrink-0 flex justify-end">{right}</div>
    </header>
  );
}
