import { describe, it, expect, vi } from 'vitest';
import { soleContactToComplete, applySoleContactRule, ALL_ROLES, type ClientContactLink } from '@/lib/contacts/sole-contact';

const link = (id: string, flags: Partial<ClientContactLink> = {}): ClientContactLink => ({
  id,
  handles_ops: false,
  handles_billing: false,
  handles_commercial: false,
  handles_management: false,
  is_primary: false,
  ...flags,
});

describe('soleContactToComplete', () => {
  it('completes the only contact of a client', () => {
    expect(soleContactToComplete([link('a', { handles_billing: true })])).toBe('a');
  });

  it('leaves a complete sole contact alone', () => {
    expect(soleContactToComplete([link('a', ALL_ROLES)])).toBeNull();
  });

  it('does nothing with two contacts', () => {
    expect(soleContactToComplete([link('a'), link('b')])).toBeNull();
  });

  it('ignores deleted contacts', () => {
    expect(soleContactToComplete([link('a'), link('b', { contact_deleted: true })])).toBe('a');
  });

  it('does nothing without contacts', () => {
    expect(soleContactToComplete([])).toBeNull();
  });
});

function fakeSupabase(rows: Record<string, unknown>[]) {
  const update = vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) }));
  const supabase = {
    from: vi.fn(() => ({
      select: vi.fn(() => ({ eq: vi.fn(async () => ({ data: rows, error: null })) })),
      update,
    })),
  };
  return { supabase: supabase as never, update };
}

describe('applySoleContactRule', () => {
  it('gives every role to the only contact and returns the count', async () => {
    const { supabase, update } = fakeSupabase([{ ...link('a'), contacts: { deleted_at: null } }]);
    expect(await applySoleContactRule(supabase, 'client')).toBe(1);
    expect(update).toHaveBeenCalledWith(ALL_ROLES);
  });

  it('keeps roles as they are when a second contact arrives', async () => {
    const { supabase, update } = fakeSupabase([
      { ...link('a', ALL_ROLES), contacts: { deleted_at: null } },
      { ...link('b'), contacts: { deleted_at: null } },
    ]);
    expect(await applySoleContactRule(supabase, 'client')).toBe(2);
    expect(update).not.toHaveBeenCalled();
  });

  it('never throws', async () => {
    const supabase = { from: () => { throw new Error('down'); } } as never;
    expect(await applySoleContactRule(supabase, 'client')).toBeNull();
  });
});
