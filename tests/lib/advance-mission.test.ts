import { describe, it, expect } from 'vitest';
import { advanceMissingMission } from '@/lib/payments/payments';

describe('advanceMissingMission', () => {
  it('rejects an advance with neither invoice nor mission', () => {
    expect(advanceMissingMission({ payment_type: 'advance' })).toBe(true);
  });
  it('accepts an advance tied to a mission or an invoice', () => {
    expect(advanceMissingMission({ payment_type: 'advance', mission_id: 'm1' })).toBe(false);
    expect(advanceMissingMission({ payment_type: 'advance', invoice_id: 'i1' })).toBe(false);
  });
  it('does not apply to other payment types', () => {
    expect(advanceMissingMission({ payment_type: 'payment' })).toBe(false);
    expect(advanceMissingMission({ payment_type: 'refund' })).toBe(false);
  });
});
