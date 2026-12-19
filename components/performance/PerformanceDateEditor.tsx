'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import type { PerformanceDateInput } from '@/lib/performance/format';
import { shortTime } from '@/lib/performance/format';
import type { DayAvailability } from '@/lib/performance/dates';

/** What is already planned on a day ("am I free?"), refreshed when the day changes */
export function DayAvailabilityHint({ day, excludeId }: { day: string; excludeId?: string | null }) {
  const [state, setState] = useState<{ day: string; data: DayAvailability | null } | null>(null);

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ date: day });
        if (excludeId) params.set('exclude', excludeId);
        const res = await fetch(`/api/performance-dates/availability?${params}`);
        const json = await res.json();
        if (!cancelled) setState({ day, data: res.ok ? json.data : null });
      } catch {
        if (!cancelled) setState({ day, data: null });
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [day, excludeId]);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  if (!state || state.day !== day) return <p className="text-xs text-muted-foreground">Vérification de l’agenda…</p>;
  const data = state.data;
  if (!data) return <p className="text-xs text-muted-foreground">Impossible de vérifier l’agenda.</p>;

  const busy = data.performances.length > 0 || data.events.length > 0;
  return (
    <div
      className={`rounded-md border px-3 py-2 text-xs ${
        data.performances.length > 0
          ? 'border-[#d1304a]/40 bg-[#d1304a]/5 text-foreground'
          : busy
            ? 'border-[#fdab3d]/50 bg-[#fdab3d]/10 text-foreground'
            : 'border-[#00c875]/40 bg-[#00c875]/10 text-foreground'
      }`}
    >
      {!busy && <span className="font-medium">Libre ce jour-là.</span>}
      {data.performances.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">Déjà une prestation ce jour-là :</span>
          {data.performances.map((p) => (
            <span key={p.id}>• {p.label}</span>
          ))}
        </div>
      )}
      {data.events.length > 0 && (
        <div className={`flex flex-col gap-0.5 ${data.performances.length > 0 ? 'mt-1.5' : ''}`}>
          <span className="font-medium">Dans votre agenda ce jour-là :</span>
          {data.events.map((e, i) => (
            <span key={i}>• {e}</span>
          ))}
        </div>
      )}
      {!data.calendarChecked && (
        <p className="mt-1 text-muted-foreground">Google Agenda non connecté : seules les prestations Verifolio sont vérifiées.</p>
      )}
    </div>
  );
}

/** Date + optional time, place and note, with the availability of the chosen day */
export function PerformanceDateEditor({
  initial,
  excludeId,
  saving,
  submitLabel = 'Enregistrer',
  onSubmit,
  onCancel,
}: {
  initial?: Partial<PerformanceDateInput>;
  excludeId?: string | null;
  saving?: boolean;
  submitLabel?: string;
  onSubmit: (value: PerformanceDateInput) => void;
  onCancel?: () => void;
}) {
  const [day, setDay] = useState(initial?.performance_date ?? '');
  const [time, setTime] = useState(shortTime(initial?.start_time ?? null) ?? '');
  const [location, setLocation] = useState(initial?.location ?? '');
  const [note, setNote] = useState(initial?.note ?? '');

  const submit = () => {
    if (!day) return;
    onSubmit({ performance_date: day, start_time: time || null, location: location || null, note: note || null });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_8rem]">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Date
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Heure (optionnel)
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      <DayAvailabilityHint day={day} excludeId={excludeId} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Lieu (optionnel)
          <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Hôtel, salle, ville…" maxLength={200} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Note (optionnel)
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Cocktail, dîner de gala…" maxLength={200} />
        </label>
      </div>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" size="sm" variant="secondary" onClick={onCancel} disabled={saving}>
            Annuler
          </Button>
        )}
        <Button type="button" size="sm" onClick={submit} disabled={!day || saving}>
          {saving ? 'Enregistrement…' : submitLabel}
        </Button>
      </div>
    </div>
  );
}
