import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
export const CURRENCY_SYMBOLS: Record<string, string> = {
  EUR: '€',
  USD: '$',
  GBP: '£',
  CHF: 'CHF',
  MAD: 'DH',
};

export function getCurrencySymbol(currency: string | null | undefined): string {
  return CURRENCY_SYMBOLS[currency || DEFAULT_CURRENCY] || currency || DEFAULT_CURRENCY;
}

const NBSP = '\u00a0';

/**
 * « 14 000 », « 14 000,50 », « -1 250 » : espace (insécable) entre les milliers,
 * virgule décimale, centimes seulement quand il y en a.
 */
export function formatAmount(amount: number | string | null | undefined): string {
  const n = Number(amount);
  if (amount === null || amount === undefined || Number.isNaN(n)) return '—';
  const cents = Math.round(Math.abs(n) * 100);
  const units = Math.floor(cents / 100);
  const rest = cents % 100;
  const grouped = String(units).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const sign = n < 0 && cents > 0 ? '-' : '';
  return `${sign}${grouped}${rest ? `,${String(rest).padStart(2, '0')}` : ''}`;
}

/** Montant avec le symbole de la devise : « 14 000 DH » */
export function formatCurrency(amount: number | string | null | undefined, currency: string | null | undefined): string {
  const formatted = formatAmount(amount);
  return formatted === '—' ? formatted : `${formatted}${NBSP}${getCurrencySymbol(currency)}`;
}
