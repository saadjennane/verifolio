import { describe, it, expect } from 'vitest';
import { cleanActInput, formatDuration, setDuration, uniqueIds } from '@/lib/performance/acts-format';

describe('performance acts', () => {
  it('requires a name and parses the duration', () => {
    expect(cleanActInput({ name: '  ' })).toEqual({ ok: false, error: 'Le nom du numéro est obligatoire' });
    expect(cleanActInput({ name: 'Lecture de pensée', duration_min: '15 min' })).toEqual({
      ok: true,
      value: { name: 'Lecture de pensée', duration_min: 15, note: null },
    });
    expect(cleanActInput({ name: 'X', duration_min: '' })).toMatchObject({ ok: true, value: { duration_min: null } });
    expect(cleanActInput({ name: 'X', duration_min: '-3' }).ok).toBe(false);
  });

  it('sums and formats set durations', () => {
    expect(setDuration([{ duration_min: 20 }, { duration_min: null }, { duration_min: 70 }])).toBe(90);
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(90)).toBe('1 h 30');
    expect(formatDuration(120)).toBe('2 h');
    expect(formatDuration(0)).toBe('');
  });

  it('keeps each act once, in order', () => {
    expect(uniqueIds(['a', 'b', 'a', '', 3, 'c'])).toEqual(['a', 'b', 'c']);
    expect(uniqueIds('a')).toEqual([]);
  });
});
