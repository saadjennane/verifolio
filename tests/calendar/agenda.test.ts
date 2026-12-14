import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseLocal, toLocalDateTime, computeFreeSlots, formatSlot, tzOffset } from '@/lib/calendar/agenda';
import { createCalendarEventTool, findFreeSlotsTool } from '@/lib/calendar/tools';
import { fakeSupabase } from '../helpers/fakeSupabase';

const ev = (start: string, end: string, extra: Record<string, unknown> = {}) => ({
  id: `${start}`,
  summary: 'x',
  start: { dateTime: start },
  end: { dateTime: end },
  ...extra,
});

describe('Moroccan time helpers', () => {
  it('reads and writes local times in Africa/Casablanca (UTC+1 in December)', () => {
    expect(tzOffset(new Date('2026-12-18T12:00:00Z'))).toBe('+01:00');
    const d = parseLocal('2026-12-18T10:30')!;
    expect(d.toISOString()).toBe('2026-12-18T09:30:00.000Z');
    expect(toLocalDateTime(d)).toBe('2026-12-18T10:30:00');
    expect(parseLocal('pas une date')).toBeNull();
  });
});

describe('computeFreeSlots', () => {
  const now = new Date('2026-12-17T06:00:00Z'); // jeudi 07:00 au Maroc

  it('returns the gaps between busy events within working hours', () => {
    const slots = computeFreeSlots(
      [
        ev('2026-12-18T10:00:00+01:00', '2026-12-18T12:00:00+01:00'),
        ev('2026-12-18T14:00:00+01:00', '2026-12-18T18:30:00+01:00'),
      ],
      { fromDay: '2026-12-18', toDay: '2026-12-18', durationMin: 60, now }
    );
    expect(slots.map(formatSlot)).toEqual([
      'ven. 18 déc. de 09:00 à 10:00',
      'ven. 18 déc. de 12:00 à 14:00',
    ]);
  });

  it('skips weekends, ignores declined, available and all-day events', () => {
    const slots = computeFreeSlots(
      [
        ev('2026-12-18T09:00:00+01:00', '2026-12-18T19:00:00+01:00', { attendees: [{ email: 'me@x', self: true, responseStatus: 'declined' }] }),
        ev('2026-12-18T09:00:00+01:00', '2026-12-18T19:00:00+01:00', { transparency: 'transparent' }),
        { id: 'allday', start: { date: '2026-12-18' }, end: { date: '2026-12-19' } },
      ],
      { fromDay: '2026-12-18', toDay: '2026-12-20', durationMin: 120, now }
    );
    expect(slots).toHaveLength(1); // vendredi entier ; samedi et dimanche exclus
    expect(formatSlot(slots[0])).toBe('ven. 18 déc. de 09:00 à 19:00');
  });

  it('never proposes a slot in the past', () => {
    const slots = computeFreeSlots([], {
      fromDay: '2026-12-17',
      toDay: '2026-12-17',
      durationMin: 60,
      now: new Date('2026-12-17T14:10:00Z'), // 15:10 au Maroc
    });
    expect(formatSlot(slots[0])).toBe('jeu. 17 déc. de 15:15 à 19:00');
  });
});

describe('calendar tools', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const tokens = (scope: string) =>
    fakeSupabase((c) =>
      c.table === 'google_calendar_tokens'
        ? { data: { access_token: 't', refresh_token: 'r', expires_at: new Date(Date.now() + 3600_000).toISOString(), scope } }
        : { data: null }
    );

  it('explains how to connect when the Calendar scope is missing', async () => {
    const { supabase } = tokens('openid');
    const res = await findFreeSlotsTool(supabase, 'u1', {});
    expect(res.success).toBe(false);
    expect(res.message).toContain('Intégrations');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates the event in Moroccan time, invites guests and links it to the deal', async () => {
    const { supabase, calls } = tokens('openid https://www.googleapis.com/auth/calendar');
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'g1',
          summary: 'Rendez-vous UM6P',
          start: { dateTime: '2026-12-18T10:00:00+01:00' },
          end: { dateTime: '2026-12-18T11:30:00+01:00' },
          htmlLink: 'https://calendar.google.com/x',
        })
      )
    );
    const res = await createCalendarEventTool(supabase, 'u1', {
      title: 'Rendez-vous UM6P',
      start: '2026-12-18T10:00',
      duration_minutes: 90,
      attendees: 'karim@um6p.ma',
      deal_id: 'd1',
    });
    expect(res.success).toBe(true);
    expect(res.message).toContain('Invitation envoyée à karim@um6p.ma');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('sendUpdates=all');
    expect(JSON.parse(init.body)).toMatchObject({
      start: { dateTime: '2026-12-18T10:00:00', timeZone: 'Africa/Casablanca' },
      end: { dateTime: '2026-12-18T11:30:00', timeZone: 'Africa/Casablanca' },
      attendees: [{ email: 'karim@um6p.ma' }],
    });
    const link = calls.find((c) => c.table === 'calendar_event_links')!;
    expect(link.values).toMatchObject({ google_event_id: 'g1', deal_id: 'd1', client_id: null, event_title: 'Rendez-vous UM6P' });
  });

  it('rejects an end before the start and invalid guests', async () => {
    const { supabase } = tokens('https://www.googleapis.com/auth/calendar');
    expect((await createCalendarEventTool(supabase, 'u1', { title: 'x', start: '2026-12-18T10:00', end: '2026-12-18T09:00' })).success).toBe(false);
    expect((await createCalendarEventTool(supabase, 'u1', { title: 'x', start: '2026-12-18T10:00', attendees: 'pas-une-adresse' })).message).toContain('Adresse invalide');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
