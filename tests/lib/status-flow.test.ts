import { describe, it, expect } from 'vitest';
import { dealStatusOptions } from '@/lib/deals/status-flow';
import { missionStatusOptions } from '@/lib/missions/status-flow';

describe('dealStatusOptions', () => {
  it('offers every other status (free change)', () => {
    const values = dealStatusOptions('lost').map((o) => o.value);
    expect(values).toEqual(['new', 'draft', 'sent', 'won', 'archived']);
  });
});

describe('missionStatusOptions', () => {
  it('offers only manual transitions', () => {
    expect(missionStatusOptions('in_progress').map((o) => o.value)).toEqual(['delivered', 'cancelled']);
    expect(missionStatusOptions('paid').map((o) => o.value)).toEqual(['closed']);
  });
  it('never offers computed statuses', () => {
    for (const s of ['invoiced', 'closed', 'cancelled']) expect(missionStatusOptions(s)).toEqual([]);
  });
});
