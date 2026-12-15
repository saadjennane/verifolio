'use client';

/**
 * Pièces communes des listes « aérées » (missions, deals, documents, entreprises) :
 * case de statut pleine couleur, pastille M/C du type de prestation, initiales du client,
 * bascule Groupé / Liste et bloc de groupe avec sa barre de couleur.
 */

import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { TableCell } from './table';
import { STATUS_TONE_CLASSES, type StatusTone } from '@/lib/constants/statuses';
import { SERVICE_TYPE_CONFIG, isServiceType } from '@/lib/constants/service-types';

// ---------------------------------------------------------------------------
// Statut : la case entière prend la couleur du statut
// ---------------------------------------------------------------------------

export function StatusCell({
  tone,
  label,
  children,
  className,
}: {
  tone: StatusTone;
  label: string;
  /** Contenu à la place du libellé (ex. menu de changement de statut) */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <TableCell className={cn('w-32 px-2 text-center text-[13px] font-medium', STATUS_TONE_CLASSES[tone], className)}>
      {children ?? label}
    </TableCell>
  );
}

/** Barre verticale de couleur des en-têtes de groupe */
export const STATUS_TONE_BAR: Record<StatusTone, string> = {
  draft: 'bg-[#c4c7d4]',
  sent: 'bg-[#0067d6]',
  progress: 'bg-[#fdab3d]',
  delivered: 'bg-[#00a9a5]',
  internal: 'bg-[#8e4bd0]',
  done: 'bg-[#00c875]',
  late: 'bg-[#d1304a]',
  closed: 'bg-[#676879]',
};

// ---------------------------------------------------------------------------
// Type de prestation : pastille M (mentalisme) ou C (conseil)
// ---------------------------------------------------------------------------

const SERVICE_TAG: Record<string, { letter: string; className: string }> = {
  conseil: { letter: 'C', className: 'bg-[#0067d6] text-white' },
  mentalisme: { letter: 'M', className: 'bg-[#8e4bd0] text-white' },
};

export function ServiceTag({ value, className }: { value: string | null | undefined; className?: string }) {
  if (!isServiceType(value)) return null;
  const label = SERVICE_TYPE_CONFIG[value].label;
  const tag = SERVICE_TAG[value];
  return (
    <span
      title={label}
      className={cn(
        'inline-flex h-5 w-5 flex-none items-center justify-center rounded-md text-[11px] font-bold leading-none',
        tag.className,
        className
      )}
    >
      <span aria-hidden="true">{tag.letter}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Titre sur deux lignes : intitulé + précision en gris
// ---------------------------------------------------------------------------

export function TitleCell({
  title,
  subtitle,
  service,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  service?: string | null;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <ServiceTag value={service} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate font-medium text-foreground" title={typeof title === 'string' ? title : undefined}>{title}</span>
        {subtitle ? <span className="truncate text-xs text-muted-foreground" title={typeof subtitle === 'string' ? subtitle : undefined}>{subtitle}</span> : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Client : initiales dans une pastille + nom tronqué
// ---------------------------------------------------------------------------

const AVATAR_COLORS = ['#4338ca', '#0e7490', '#b45309', '#be185d', '#047857', '#a21caf', '#c2410c', '#0369a1'];

function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function colorFor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

/** Pastille d'initiales seule, couleur stable par nom */
export function InitialsAvatar({ name, size = 'sm' }: { name: string; size?: 'sm' | 'lg' }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex flex-none items-center justify-center rounded-full font-semibold text-white',
        size === 'lg' ? 'h-14 w-14 text-lg' : 'h-7 w-7 text-[11px]'
      )}
      style={{ background: colorFor(name) }}
    >
      {initials(name)}
    </span>
  );
}

export function NameAvatar({ name, className }: { name: string | null | undefined; className?: string }) {
  if (!name) return <span className="text-muted-foreground">—</span>;
  return (
    <div className={cn('flex min-w-0 items-center gap-2.5', className)}>
      <InitialsAvatar name={name} />
      <span className="truncate" title={name}>{name}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Groupé / Liste, mémorisé par liste
// ---------------------------------------------------------------------------

export function useGroupedView(storageKey: string, initial = true): [boolean, (v: boolean) => void] {
  const [grouped, setGrouped] = useState(initial);
  useEffect(() => {
    const saved = localStorage.getItem(storageKey);
    if (saved === 'grouped') setGrouped(true);
    if (saved === 'flat') setGrouped(false);
  }, [storageKey]);
  const update = (v: boolean) => {
    setGrouped(v);
    localStorage.setItem(storageKey, v ? 'grouped' : 'flat');
  };
  return [grouped, update];
}

export function GroupToggle({
  grouped,
  onChange,
  groupedLabel = 'Par statut',
}: {
  grouped: boolean;
  onChange: (v: boolean) => void;
  groupedLabel?: string;
}) {
  const item = (active: boolean) =>
    cn(
      'h-8 rounded-md px-3 text-[13px] font-medium transition-colors',
      active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
    );
  return (
    <div role="group" aria-label="Affichage" className="inline-flex rounded-lg border border-border bg-muted p-0.5">
      <button type="button" aria-pressed={grouped} className={item(grouped)} onClick={() => onChange(true)}>
        {groupedLabel}
      </button>
      <button type="button" aria-pressed={!grouped} className={item(!grouped)} onClick={() => onChange(false)}>
        Tout
      </button>
    </div>
  );
}

/** Regroupe des lignes par statut, dans l'ordre des statuts donné ; les groupes vides sont omis. */
export function groupByStatus<T>(rows: T[], statusOf: (row: T) => string, order: string[]): { status: string; rows: T[] }[] {
  const known = new Set(order);
  const groups = order.map((status) => ({ status, rows: rows.filter((r) => statusOf(r) === status) }));
  const others = rows.filter((r) => !known.has(statusOf(r)));
  if (others.length) groups.push({ status: '', rows: others });
  return groups.filter((g) => g.rows.length > 0);
}

// ---------------------------------------------------------------------------
// Bloc de groupe : barre de couleur, libellé, nombre, puis le tableau
// ---------------------------------------------------------------------------

export function TableGroup({
  label,
  tone,
  count,
  children,
}: {
  label: string;
  tone: StatusTone;
  count: number;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={cn('h-5 w-1 rounded-full', STATUS_TONE_BAR[tone])} />
        <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
        <span className="text-[13px] text-muted-foreground">{count}</span>
      </div>
      <ListCard>{children}</ListCard>
    </section>
  );
}

/** Cadre arrondi d'un tableau de liste */
export function ListCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('overflow-hidden rounded-xl border border-border bg-card', className)}>{children}</div>;
}

/** Montant formaté, aligné à droite par la cellule */
export function formatMoney(amount: number | null | undefined, symbol: string): string {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—';
  return `${Number(amount).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${symbol}`;
}

/** « 2 déc. » pour l'année en cours, « 2 déc. 2025 » sinon */
export function formatShortDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('fr-FR', sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

// ---------------------------------------------------------------------------
// Rôles d'un contact chez un client : pastilles pleine couleur
// ---------------------------------------------------------------------------

export interface ContactRoles {
  is_primary?: boolean | null;
  handles_ops?: boolean | null;
  handles_billing?: boolean | null;
  handles_commercial?: boolean | null;
  handles_management?: boolean | null;
}

const ROLE_TAGS: { key: keyof ContactRoles; label: string; className: string }[] = [
  { key: 'is_primary', label: 'Principal', className: 'bg-[#00c875] text-white' },
  { key: 'handles_ops', label: 'Opérations', className: 'bg-[#0067d6] text-white' },
  { key: 'handles_billing', label: 'Facturation', className: 'bg-[#fdab3d] text-[#323338]' },
  { key: 'handles_commercial', label: 'Commercial', className: 'bg-[#8e4bd0] text-white' },
  { key: 'handles_management', label: 'Direction', className: 'bg-[#676879] text-white' },
];

export function RoleTags({ roles, className }: { roles: ContactRoles; className?: string }) {
  const active = ROLE_TAGS.filter((r) => roles[r.key]);
  if (active.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <div className={cn('flex flex-wrap gap-1', className)}>
      {active.map((r) => (
        <span key={r.key} className={cn('inline-flex h-6 items-center rounded-md px-2 text-[12px] font-medium', r.className)}>
          {r.label}
        </span>
      ))}
    </div>
  );
}
