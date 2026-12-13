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

export function formatCurrency(amount: number, currency: string | null | undefined): string {
  const symbol = getCurrencySymbol(currency);
  return `${amount.toFixed(2)} ${symbol}`;
}
