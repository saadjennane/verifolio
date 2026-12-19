'use client';

import { useState, useEffect, useMemo, useCallback, type ReactNode } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Calendar as CalendarIcon,
  Loader2,
  AlertCircle,
  Settings,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { CalendarEventModal } from './CalendarEventModal';
import { useTabsStore } from '@/lib/stores/tabs-store';

type ViewMode = 'day' | 'week' | 'month';

interface CalendarEvent {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  htmlLink?: string;
  // Verifolio enrichment
  verifolioLinks?: {
    mission?: { id: string; title: string };
    deal?: { id: string; nom: string };
    client?: { id: string; nom: string };
    supplier?: { id: string; nom: string };
    contact?: { id: string; nom: string; prenom: string };
  };
  /** Set when the event is a performance date of a deal or mission */
  performance?: { id: string; deal_id: string | null; mission_id: string | null; title: string };
}

const EVENT_TONE = 'border-[#0067d6] bg-[#0067d6]/10 hover:bg-[#0067d6]/20';
const PERFORMANCE_TONE = 'border-[#9d50dd] bg-[#9d50dd]/15 hover:bg-[#9d50dd]/25';

/** Google events open in Google Agenda; performance dates open their mission or deal */
function EventLink({ event, className, children }: { event: CalendarEvent; className: string; children: ReactNode }) {
  const { openTab } = useTabsStore();
  const perf = event.performance;
  const classes = `${className} ${perf ? PERFORMANCE_TONE : EVENT_TONE}`;
  if (perf && (perf.mission_id || perf.deal_id)) {
    return (
      <button
        type="button"
        title="Date de prestation"
        className={`w-full text-left ${classes}`}
        onClick={() =>
          perf.mission_id
            ? openTab({ type: 'mission', path: `/missions/${perf.mission_id}`, title: perf.title, entityId: perf.mission_id })
            : openTab({ type: 'deal', path: `/deals/${perf.deal_id}`, title: perf.title, entityId: perf.deal_id! })
        }
      >
        {children}
      </button>
    );
  }
  return (
    <a href={event.htmlLink} target="_blank" rel="noopener noreferrer" className={classes}>
      {children}
    </a>
  );
}

// Helper functions
function startOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday is first day
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function isSameDay(d1: Date, d2: Date): boolean {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

function formatTime(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const MONTHS = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
];

// Events per displayed period, kept across tab switches (module scope)
const eventsCache = new Map<string, CalendarEvent[]>();
const cacheTimes = new Map<string, number>();

export function CalendarView() {
  const { openTab } = useTabsStore();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<ViewMode>('week');
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Calculate date range based on view mode
  const dateRange = useMemo(() => {
    const today = new Date(currentDate);
    today.setHours(0, 0, 0, 0);

    if (viewMode === 'day') {
      const start = new Date(today);
      const end = addDays(today, 1);
      return { start, end };
    } else if (viewMode === 'week') {
      const start = startOfWeek(today);
      const end = addDays(start, 7);
      return { start, end };
    } else {
      const start = startOfMonth(today);
      const end = addDays(endOfMonth(today), 1);
      return { start, end };
    }
  }, [currentDate, viewMode]);

  // Load events: one request (status + events), cached per period so that
  // coming back to a week is instant; the neighbouring periods are prefetched.
  const loadRange = useCallback(
    async (range: { start: Date; end: Date }, opts: { background?: boolean; force?: boolean } = {}) => {
      const key = `${range.start.toISOString()}|${range.end.toISOString()}`;
      const cached = eventsCache.get(key);
      if (cached && !opts.force) {
        if (!opts.background) {
          setEvents(cached);
          setConnected(true);
          setLoading(false);
        }
        // Fresh enough: no refetch within 60 s
        if (Date.now() - (cacheTimes.get(key) ?? 0) < 60_000) return;
      } else if (!opts.background) {
        setLoading(true);
      }
      try {
        const params = new URLSearchParams({
          timeMin: range.start.toISOString(),
          timeMax: range.end.toISOString(),
          maxResults: '250',
        });
        const res = await fetch(`/api/calendar/events?${params}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erreur de chargement');
        if (data.connected === false) {
          if (!opts.background) setConnected(false);
          return;
        }
        eventsCache.set(key, data.events || []);
        cacheTimes.set(key, Date.now());
        if (!opts.background) {
          setConnected(true);
          setError(null);
          setEvents(data.events || []);
        }
      } catch (err) {
        if (!opts.background) setError(err instanceof Error ? err.message : 'Erreur inconnue');
      } finally {
        if (!opts.background) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    loadRange(dateRange).then(() => {
      if (cancelled) return;
      // Prefetch previous and next periods in the background
      const span = dateRange.end.getTime() - dateRange.start.getTime();
      for (const shift of [span, -span]) {
        loadRange(
          { start: new Date(dateRange.start.getTime() + shift), end: new Date(dateRange.end.getTime() + shift) },
          { background: true }
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dateRange, loadRange]);

  // Navigation
  const navigate = (direction: 'prev' | 'next' | 'today') => {
    if (direction === 'today') {
      setCurrentDate(new Date());
      return;
    }

    const delta = direction === 'prev' ? -1 : 1;
    const newDate = new Date(currentDate);

    if (viewMode === 'day') {
      newDate.setDate(newDate.getDate() + delta);
    } else if (viewMode === 'week') {
      newDate.setDate(newDate.getDate() + delta * 7);
    } else {
      newDate.setMonth(newDate.getMonth() + delta);
    }

    setCurrentDate(newDate);
  };

  // Get events for a specific day
  const getEventsForDay = (day: Date): CalendarEvent[] => {
    return events.filter((event) => {
      const eventStart = new Date(event.start.dateTime || event.start.date || '');
      return isSameDay(eventStart, day);
    });
  };

  // Format header based on view mode
  const formatHeader = () => {
    if (viewMode === 'day') {
      return currentDate.toLocaleDateString('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } else if (viewMode === 'week') {
      const weekStart = startOfWeek(currentDate);
      const weekEnd = addDays(weekStart, 6);
      if (weekStart.getMonth() === weekEnd.getMonth()) {
        return `${weekStart.getDate()} - ${weekEnd.getDate()} ${MONTHS[weekStart.getMonth()]} ${weekStart.getFullYear()}`;
      }
      return `${weekStart.getDate()} ${MONTHS[weekStart.getMonth()]} - ${weekEnd.getDate()} ${MONTHS[weekEnd.getMonth()]} ${weekStart.getFullYear()}`;
    } else {
      return `${MONTHS[currentDate.getMonth()]} ${currentDate.getFullYear()}`;
    }
  };

  // Not connected view
  if (connected === false) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center">
        <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-muted">
          <CalendarIcon className="h-7 w-7 text-muted-foreground" />
        </span>
        <h2 className="mb-2 text-[15px] font-semibold text-foreground">
          Connectez Google Calendar
        </h2>
        <p className="mb-6 max-w-md text-sm text-muted-foreground">
          Pour voir vos événements et en créer de nouveaux, connectez votre compte Google Calendar
          dans les paramètres.
        </p>
        <Button
          onClick={() => openTab({
            type: 'settings',
            path: '/settings?section=integrations',
            title: 'Paramètres',
          })}
        >
          <Settings className="h-4 w-4" />
          Aller aux paramètres
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-6 px-8 py-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* Navigation */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => navigate('prev')}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => navigate('today')}
              className="h-8 rounded-md border border-border bg-card px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              Aujourd&apos;hui
            </button>
            <button
              onClick={() => navigate('next')}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Current period */}
          <h1 className="text-2xl font-bold capitalize text-foreground">
            {formatHeader()}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* View mode toggle */}
          <div role="group" aria-label="Affichage" className="inline-flex rounded-lg border border-border bg-muted p-0.5">
            {(['day', 'week', 'month'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                aria-pressed={viewMode === mode}
                className={`h-8 rounded-md px-3 text-[13px] font-medium transition-colors ${
                  viewMode === mode
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {mode === 'day' ? 'Jour' : mode === 'week' ? 'Semaine' : 'Mois'}
              </button>
            ))}
          </div>

          {/* New event button */}
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Nouvel événement
          </Button>
        </div>
      </div>

      {/* Calendar content */}
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border bg-card">
        {loading && events.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center p-4 text-center">
            <AlertCircle className="mb-3 h-8 w-8 text-destructive" />
            <p className="text-sm font-medium text-destructive">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-3 text-sm font-medium text-primary hover:underline"
            >
              Réessayer
            </button>
          </div>
        ) : viewMode === 'month' ? (
          <MonthView
            currentDate={currentDate}
            events={events}
            getEventsForDay={getEventsForDay}
          />
        ) : viewMode === 'week' ? (
          <WeekView
            currentDate={currentDate}
            events={events}
            getEventsForDay={getEventsForDay}
          />
        ) : (
          <DayView currentDate={currentDate} events={getEventsForDay(currentDate)} />
        )}
      </div>

      {/* Event modal */}
      <CalendarEventModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={() => {
          setModalOpen(false);
          // Refresh events
          loadRange(dateRange, { force: true });
        }}
      />
    </div>
  );
}

// Month View Component
function MonthView({
  currentDate,
  getEventsForDay,
}: {
  currentDate: Date;
  events: CalendarEvent[];
  getEventsForDay: (day: Date) => CalendarEvent[];
}) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Calculate days to display
  const monthStart = startOfMonth(currentDate);

  // Get first Monday before or on month start
  const calendarStart = startOfWeek(monthStart);

  // Generate 6 weeks of days
  const weeks: Date[][] = [];
  let current = calendarStart;

  for (let w = 0; w < 6; w++) {
    const week: Date[] = [];
    for (let d = 0; d < 7; d++) {
      week.push(new Date(current));
      current = addDays(current, 1);
    }
    weeks.push(week);
  }

  return (
    <div className="h-full flex flex-col">
      {/* Weekday headers */}
      <div className="grid grid-cols-7 border-b border-border bg-muted/40">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="py-2 text-center text-[13px] font-medium text-muted-foreground"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Days grid */}
      <div className="flex-1 grid grid-cols-7 grid-rows-6">
        {weeks.map((week, weekIndex) =>
          week.map((day, dayIndex) => {
            const isCurrentMonth = day.getMonth() === currentDate.getMonth();
            const isToday = isSameDay(day, today);
            const dayEvents = getEventsForDay(day);

            return (
              <div
                key={`${weekIndex}-${dayIndex}`}
                className={`min-h-[100px] border-b border-r border-border p-1 [&:nth-child(7n)]:border-r-0 ${
                  !isCurrentMonth ? 'bg-muted/40' : ''
                }`}
              >
                <div
                  className={`mb-1 flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-medium ${
                    isToday
                      ? 'bg-primary text-primary-foreground'
                      : isCurrentMonth
                      ? 'text-foreground'
                      : 'text-muted-foreground/60'
                  }`}
                >
                  {day.getDate()}
                </div>

                {/* Events */}
                <div className="space-y-1">
                  {dayEvents.slice(0, 3).map((event) => (
                    <EventLink
                      key={event.id}
                      event={event}
                      className="block truncate rounded px-1.5 py-0.5 text-xs border-l-[3px] text-foreground transition-colors"
                    >
                      {event.start.dateTime && (
                        <span className="font-medium">
                          {formatTime(event.start.dateTime)}{' '}
                        </span>
                      )}
                      {event.summary}
                    </EventLink>
                  ))}
                  {dayEvents.length > 3 && (
                    <div className="px-1 text-xs text-muted-foreground">
                      +{dayEvents.length - 3} autres
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// Week View Component
function WeekView({
  currentDate,
  getEventsForDay,
}: {
  currentDate: Date;
  events: CalendarEvent[];
  getEventsForDay: (day: Date) => CalendarEvent[];
}) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const weekStart = startOfWeek(currentDate);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  return (
    <div className="h-full flex flex-col">
      {/* Day headers */}
      <div className="grid grid-cols-7 border-b border-border bg-muted/40">
        {days.map((day, i) => {
          const isToday = isSameDay(day, today);
          return (
            <div
              key={i}
              className={`border-r border-border py-3 text-center last:border-r-0 ${
                isToday ? 'bg-primary/10' : ''
              }`}
            >
              <div className="text-[13px] font-medium text-muted-foreground">
                {WEEKDAYS[i]}
              </div>
              <div
                className={`mt-1 text-lg font-semibold ${
                  isToday ? 'text-primary' : 'text-foreground'
                }`}
              >
                {day.getDate()}
              </div>
            </div>
          );
        })}
      </div>

      {/* Events for each day */}
      <div className="flex-1 grid grid-cols-7 overflow-auto">
        {days.map((day, i) => {
          const dayEvents = getEventsForDay(day);
          const isToday = isSameDay(day, today);

          return (
            <div
              key={i}
              className={`space-y-2 border-r border-border p-2 last:border-r-0 ${
                isToday ? 'bg-primary/5' : ''
              }`}
            >
              {dayEvents.map((event) => (
                <EventLink
                  key={event.id}
                  event={event}
                  className="block rounded-md p-2 border-l-[3px] text-foreground transition-colors"
                >
                  <div className="text-xs font-medium">
                    {event.start.dateTime
                      ? `${formatTime(event.start.dateTime)} - ${formatTime(event.end.dateTime || '')}`
                      : 'Journée entière'}
                  </div>
                  <div className="truncate text-sm font-semibold">{event.summary}</div>
                  {event.location && (
                    <div className="mt-1 truncate text-xs text-muted-foreground">
                      {event.location}
                    </div>
                  )}
                </EventLink>
              ))}
              {dayEvents.length === 0 && (
                <div className="py-4 text-center text-xs text-muted-foreground">
                  Aucun événement
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Day View Component
function DayView({
  currentDate,
  events,
}: {
  currentDate: Date;
  events: CalendarEvent[];
}) {
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const today = new Date();
  const isToday = isSameDay(currentDate, today);
  const currentHour = today.getHours();

  return (
    <div className="h-full overflow-auto">
      <div className="min-h-full">
        {hours.map((hour) => {
          const hourEvents = events.filter((event) => {
            if (!event.start.dateTime) return hour === 0; // All-day events at top
            const eventHour = new Date(event.start.dateTime).getHours();
            return eventHour === hour;
          });

          const isPast = isToday && hour < currentHour;
          const isCurrent = isToday && hour === currentHour;

          return (
            <div
              key={hour}
              className={`flex min-h-[60px] border-b border-border last:border-b-0 ${
                isPast ? 'bg-muted/40' : ''
              } ${isCurrent ? 'bg-primary/5' : ''}`}
            >
              {/* Hour label */}
              <div className="w-16 flex-shrink-0 py-2 pr-2 text-right text-[13px] tabular-nums text-muted-foreground">
                {hour.toString().padStart(2, '0')}:00
              </div>

              {/* Events */}
              <div className="flex-1 space-y-1 border-l border-border px-2 py-1">
                {hourEvents.map((event) => (
                  <EventLink
                    key={event.id}
                    event={event}
                    className="block rounded-md p-2 border-l-[3px] text-foreground transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium">
                        {event.start.dateTime
                          ? `${formatTime(event.start.dateTime)} - ${formatTime(event.end.dateTime || '')}`
                          : 'Journée entière'}
                      </span>
                    </div>
                    <div className="font-semibold">{event.summary}</div>
                    {event.location && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        {event.location}
                      </div>
                    )}
                  </EventLink>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
