import { describe, it, expect } from 'vitest';
import { netToCollect, toVatWithholdingRate, vatWithholdingAmount } from '@/lib/invoices/vatWithholding';

describe('retenue de TVA à la source', () => {
  it('100 % : le client paie le HT', () => {
    expect(vatWithholdingAmount(2600, 100)).toBe(2600);
    expect(netToCollect(15600, 2600, 100)).toBe(13000);
  });
  it('75 % : le client paie le HT et 25 % de la TVA', () => {
    expect(vatWithholdingAmount(2600, 75)).toBe(1950);
    expect(netToCollect(15600, 2600, 75)).toBe(13650);
  });
  it('sans retenue : le TTC', () => {
    expect(netToCollect(15600, 2600, 0)).toBe(15600);
  });
  it('arrondit au centime', () => {
    expect(vatWithholdingAmount(333.33, 75)).toBe(250);
  });
  it('n’accepte que 0, 75 et 100', () => {
    expect(toVatWithholdingRate('75')).toBe(75);
    expect(toVatWithholdingRate(100)).toBe(100);
    expect(toVatWithholdingRate(50)).toBe(0);
    expect(toVatWithholdingRate(null)).toBe(0);
  });
});
