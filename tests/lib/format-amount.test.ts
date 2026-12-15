import { describe, it, expect } from 'vitest';
import { formatAmount, formatCurrency } from '@/lib/utils/currency';

const sp = (s: string) => s.replace(/ /g, ' ');

describe('formatAmount', () => {
  it('separates thousands with a space', () => {
    expect(sp(formatAmount(14000))).toBe('14 000');
    expect(sp(formatAmount(1234567))).toBe('1 234 567');
    expect(sp(formatAmount(999))).toBe('999');
  });

  it('shows cents only when there are some', () => {
    expect(sp(formatAmount(14000.5))).toBe('14 000,50');
    expect(sp(formatAmount('20000.00'))).toBe('20 000');
    expect(sp(formatAmount(0.07))).toBe('0,07');
  });

  it('handles negatives and missing values', () => {
    expect(sp(formatAmount(-1250))).toBe('-1 250');
    expect(formatAmount(null)).toBe('—');
    expect(formatAmount('abc')).toBe('—');
  });

  it('adds the currency symbol', () => {
    expect(sp(formatCurrency(14000, 'MAD'))).toBe('14 000 DH');
    expect(sp(formatCurrency(9600.4, 'EUR'))).toBe('9 600,40 €');
  });
});
