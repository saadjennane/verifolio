'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, ExternalLink, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { CalendarEventModal } from './CalendarEventModal';
import type { Appointment, AppointmentEntity } from '@/lib/calendar/agenda';

const dayFmt = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Africa/Casablanca',
});
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });

const PAST_SHOWN = 3;

function when(a: Appointment): string {
  if (!a.start) return '';
  const start = new Date(a.start);
  if (a.allDay) return `${dayFmt.format(start)} (journée)`;
  return `${dayFmt.format(start)} · ${timeFmt.format(start)}${a.end ? `–${timeFmt.format(new Date(a.end))}` : ''}`;
}

function Row({ a, past }: { a: Appointment; past?: boolean }) {
  return (
    <li className={`py-2.5 flex items-start justify-between gap-3 ${past ? 'opacity-60' : ''}`}>
      <div className="min-w-0">
        <p className="text-sm font-medium text-gray-900 truncate">{a.title}</p>
        <p className="text-xs text-gray-600">
          {when(a)}
          {a.location ? ` · ${a.location}` : ''}
        </p>
        {a.attendees.length > 0 && <p className="text-xs text-gray-500 truncate">avec {a.attendees.join(', ')}</p>}
      </div>
      {a.htmlLink && (
        <a
          href={a.htmlLink}
          target="_blank"
          rel="noopener noreferrer"
          className="text-gray-400 hover:text-blue-600 shrink-0"
          title="Ouvrir dans Google Agenda"
        >
          <ExternalLink className="w-4 h-4" />
        </a>
      )}
    </li>
  );
}

/**
 * Rendez-vous d'un client, d'un deal ou d'une mission : événements rattachés
 * dans Verifolio et événements Google Agenda où le client ou ses contacts sont invités.
 */
export function EntityAppointmentsSection({ entityType, entityId }: { entityType: AppointmentEntity; entityId: string }) {
  const [items, setItems] = useState<Appointment[]>([]);
  const [connected, setConnected] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAllPast, setShowAllPast] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/calendar/appointments?entity_type=${entityType}&entity_id=${entityId}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Erreur');
      setConnected(json.connected);
      setItems(json.appointments);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    load();
  }, [load]);

  const now = Date.now();
  const upcoming = items.filter((a) => (a.end ? new Date(a.end).getTime() : 0) >= now);
  const past = items.filter((a) => (a.end ? new Date(a.end).getTime() : 0) < now).reverse();
  const pastShown = showAllPast ? past : past.slice(0, PAST_SHOWN);

  return (
    <div>
      <div className="flex items-center justify-between mb-4 gap-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-gray-500" />
          <h3 className="text-lg font-medium text-gray-900">Rendez-vous</h3>
          {upcoming.length > 0 && <Badge variant="blue">{upcoming.length} à venir</Badge>}
        </div>
        {connected && (
          <Button variant="outline" size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" />
            Nouveau rendez-vous
          </Button>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Chargement…</p>
      ) : !connected ? (
        <p className="text-sm text-gray-500">Google Agenda n’est pas connecté (Paramètres → Intégrations).</p>
      ) : error ? (
        <p className="text-sm text-red-600">Impossible de lire l’agenda : {error}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-gray-500">Aucun rendez-vous avec ce client sur les 3 derniers et les 6 prochains mois.</p>
      ) : (
        <>
          {upcoming.length > 0 && (
            <ul className="divide-y divide-gray-100">
              {upcoming.map((a) => (
                <Row key={a.id} a={a} />
              ))}
            </ul>
          )}
          {past.length > 0 && (
            <div className={upcoming.length ? 'mt-4' : ''}>
              <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Passés</p>
              <ul className="divide-y divide-gray-100">
                {pastShown.map((a) => (
                  <Row key={a.id} a={a} past />
                ))}
              </ul>
              {past.length > PAST_SHOWN && (
                <button type="button" className="text-xs text-blue-600 hover:underline mt-1" onClick={() => setShowAllPast(!showAllPast)}>
                  {showAllPast ? 'Réduire' : `Voir les ${past.length} rendez-vous passés`}
                </button>
              )}
            </div>
          )}
        </>
      )}

      <CalendarEventModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={load}
        fromEntity={{ type: entityType, id: entityId }}
      />
    </div>
  );
}
