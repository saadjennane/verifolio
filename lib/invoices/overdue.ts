/**
 * When is an invoice late? On its due date when it has one, otherwise a
 * number of days after its issue date (60 by default, to become a company
 * setting). Only sent invoices with money still to collect can be late.
 */
export const DEFAULT_PAYMENT_DELAY_DAYS = 60;

function toDay(value: string | Date): Date {
  const d = typeof value === 'string' ? new Date(`${value.slice(0, 10)}T00:00:00`) : new Date(value);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Due date used for reminders: date_echeance, else date_emission + delay */
export function effectiveDueDate(
  invoice: { date_emission?: string | null; date_echeance?: string | null },
  delayDays = DEFAULT_PAYMENT_DELAY_DAYS
): Date | null {
  if (invoice.date_echeance) return toDay(invoice.date_echeance);
  if (!invoice.date_emission) return null;
  const d = toDay(invoice.date_emission);
  d.setDate(d.getDate() + delayDays);
  return d;
}

/** Whole days past the due date (0 when not late) */
export function daysOverdue(
  invoice: { status: string; date_emission?: string | null; date_echeance?: string | null },
  remaining: number,
  today: Date = new Date(),
  delayDays = DEFAULT_PAYMENT_DELAY_DAYS
): number {
  if (invoice.status !== 'envoyee' || remaining <= 0.009) return 0;
  const due = effectiveDueDate(invoice, delayDays);
  if (!due) return 0;
  const diff = Math.floor((toDay(today).getTime() - due.getTime()) / 86_400_000);
  return Math.max(diff, 0);
}
