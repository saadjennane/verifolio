'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, CalendarDays, MapPin, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ListCard } from '@/components/ui/list-kit';
import { appConfirm, notify } from '@/lib/ui/dialogs';
import { formatPerformanceDate, type PerformanceDate, type PerformanceDateInput } from '@/lib/performance/format';
import { PerformanceDateEditor } from './PerformanceDateEditor';
import { ActSetEditor, ActSetSummary } from './ActSetEditor';

type CalendarResult = true | false | string;

function calendarMessage(action: 'saved' | 'deleted', calendar: CalendarResult): { text: string; kind: 'success' | 'info' } {
  if (calendar === true) {
    return { text: action === 'saved' ? 'Date enregistrée et inscrite dans Google Agenda' : 'Date supprimée (et retirée de Google Agenda)', kind: 'success' };
  }
  if (calendar === false) {
    return { text: action === 'saved' ? 'Date enregistrée (Google Agenda non connecté)' : 'Date supprimée', kind: action === 'saved' ? 'info' : 'success' };
  }
  return { text: `Date ${action === 'saved' ? 'enregistrée' : 'supprimée'}, mais Google Agenda a refusé : ${calendar}`, kind: 'info' };
}

/** Performance dates of a deal or a mission (a mission also shows the dates of its deal) */
export function PerformanceDatesSection({ dealId, missionId }: { dealId?: string; missionId?: string }) {
  const [dates, setDates] = useState<PerformanceDate[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [actsOpenId, setActsOpenId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const query = missionId ? `mission_id=${missionId}` : `deal_id=${dealId}`;

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/performance-dates?${query}`);
      const json = await res.json();
      if (res.ok) setDates(json.data || []);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (value: PerformanceDateInput, id?: string) => {
    setSaving(true);
    try {
      const res = await fetch(id ? `/api/performance-dates/${id}` : '/api/performance-dates', {
        method: id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(id ? value : { ...value, ...(missionId ? { mission_id: missionId } : { deal_id: dealId }) }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Erreur lors de l’enregistrement', 'error');
        return;
      }
      const msg = calendarMessage('saved', json.calendar);
      notify(msg.text, msg.kind);
      setAdding(false);
      setEditingId(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (d: PerformanceDate) => {
    const ok = await appConfirm(`Supprimer la date du ${formatPerformanceDate(d)} ?${d.google_event_id ? '\nL’événement sera aussi retiré de Google Agenda.' : ''}`, {
      title: 'Supprimer la date',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    const res = await fetch(`/api/performance-dates/${d.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) {
      notify(json.error || 'Erreur lors de la suppression', 'error');
      return;
    }
    const msg = calendarMessage('deleted', json.calendar);
    notify(msg.text, msg.kind);
    await load();
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#9d50dd]" />
        <h2 className="text-[15px] font-semibold text-foreground">Dates de prestation</h2>
        <span className="text-[13px] text-muted-foreground">{dates.length}</span>
        {!adding && (
          <div className="ml-auto">
            <Button size="sm" onClick={() => { setAdding(true); setEditingId(null); }}>
              + Ajouter une date
            </Button>
          </div>
        )}
      </div>
      <ListCard>
        {loading ? (
          <p className="p-5 text-sm text-muted-foreground">Chargement…</p>
        ) : (
          <div className="divide-y divide-border">
            {dates.length === 0 && !adding && (
              <p className="p-5 text-sm text-muted-foreground">Aucune date de prestation pour l’instant.</p>
            )}
            {dates.map((d) =>
              editingId === d.id ? (
                <div key={d.id} className="p-5">
                  <PerformanceDateEditor
                    initial={d}
                    excludeId={d.id}
                    saving={saving}
                    onSubmit={(v) => save(v, d.id)}
                    onCancel={() => setEditingId(null)}
                  />
                </div>
              ) : (
                <div key={d.id} className="px-5 py-3">
                <div className="group flex items-start gap-3">
                  <CalendarDays className="mt-0.5 h-4 w-4 flex-none text-[#9d50dd]" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground first-letter:uppercase">{formatPerformanceDate(d)}</span>
                    {(d.location || d.note) && (
                      <span className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                        {d.location && (
                          <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{d.location}</span>
                        )}
                        {d.note && <span>{d.note}</span>}
                      </span>
                    )}
                    {actsOpenId !== d.id && <ActSetSummary acts={d.acts ?? []} />}
                  </div>
                  {d.google_event_id && (
                    <span title="Inscrite dans Google Agenda" className="mt-0.5 text-muted-foreground">
                      <CalendarCheck className="h-4 w-4" />
                    </span>
                  )}
                  <button
                    type="button"
                    title="Set de numéros"
                    onClick={() => setActsOpenId(actsOpenId === d.id ? null : d.id)}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-[#9d50dd]"
                  >
                    <Sparkles className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Modifier"
                    onClick={() => { setEditingId(d.id); setAdding(false); }}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Supprimer"
                    onClick={() => remove(d)}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-[#d1304a]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                {actsOpenId === d.id && (
                  <div className="mt-3">
                    <ActSetEditor
                      dateId={d.id}
                      initial={d.acts ?? []}
                      onCancel={() => setActsOpenId(null)}
                      onSaved={(acts) => {
                        setDates((list) => list.map((x) => (x.id === d.id ? { ...x, acts } : x)));
                        setActsOpenId(null);
                      }}
                    />
                  </div>
                )}
                </div>
              )
            )}
            {adding && (
              <div className="p-5">
                <PerformanceDateEditor saving={saving} submitLabel="Ajouter" onSubmit={(v) => save(v)} onCancel={() => setAdding(false)} />
              </div>
            )}
          </div>
        )}
      </ListCard>
    </section>
  );
}
