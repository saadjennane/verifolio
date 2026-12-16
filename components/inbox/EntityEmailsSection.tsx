'use client';

import { useCallback, useEffect, useState } from 'react';
import { appConfirm } from '@/lib/ui/dialogs';
import { Mail, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';

type EntityType = 'client' | 'deal' | 'mission';

interface InboxMessage {
  id: string;
  from_email: string;
  from_name: string | null;
  subject: string | null;
  snippet: string | null;
  summary: string | null;
  suggested_action: string | null;
  draft_reply: string | null;
  priority: 'high' | 'normal' | 'low';
  needs_reply: boolean;
  received_at: string;
  status: 'new' | 'handled' | 'ignored';
}

interface SyncState {
  last_synced_at: string | null;
  last_error: string | null;
}

const dateFmt = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Africa/Casablanca',
});

function syncMessage(outcome: { status: string; fetched?: number; fromClients?: number; error?: string }): string {
  switch (outcome.status) {
    case 'synced':
      return outcome.fetched
        ? `${outcome.fetched} nouvel(s) e-mail(s), dont ${outcome.fromClients ?? 0} de clients.`
        : 'Aucun nouvel e-mail.';
    case 'not_connected':
      return 'Gmail n’est pas connecté (Réglages → Intégrations).';
    case 'error':
      return `Échec de la relève : ${outcome.error ?? 'erreur inconnue'}`;
    default:
      return 'Relève effectuée.';
  }
}

/**
 * E-mails rattachés à un client, un deal ou une mission : résumé IA, action
 * suggérée et brouillon de réponse. Le brouillon n'est envoyé que si
 * l'utilisateur le valide explicitement.
 */
export function EntityEmailsSection({ entityType, entityId }: { entityType: EntityType; entityId: string }) {
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [sync, setSync] = useState<SyncState | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [openDraft, setOpenDraft] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/inbox?entity_type=${entityType}&entity_id=${entityId}`);
      if (!res.ok) throw new Error((await res.json()).error ?? 'Erreur');
      const json = await res.json();
      setMessages(json.messages);
      setSync(json.sync);
    } catch (error) {
      setNotice(`Impossible de charger les e-mails : ${(error as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    load();
  }, [load]);

  const syncNow = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch('/api/inbox/sync', { method: 'POST' });
      setNotice(syncMessage(await res.json()));
      await load();
    } catch {
      setNotice('Échec de la relève.');
    } finally {
      setSyncing(false);
    }
  };

  const setStatus = async (id: string, status: InboxMessage['status']) => {
    const res = await fetch(`/api/inbox/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) setMessages((list) => list.map((m) => (m.id === id ? { ...m, status } : m)));
  };

  const sendReply = async (m: InboxMessage) => {
    const body = (drafts[m.id] ?? m.draft_reply ?? '').trim();
    if (!body) return;
    if (!(await appConfirm(`Envoyer cette réponse à ${m.from_email} depuis votre Gmail ?`))) return;
    setSending(m.id);
    try {
      const res = await fetch(`/api/inbox/${m.id}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      const json = await res.json();
      setNotice(json.message ?? (res.ok ? 'Réponse envoyée.' : 'Échec de l’envoi.'));
      if (res.ok) {
        setOpenDraft(null);
        setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, status: 'handled' } : x)));
      }
    } finally {
      setSending(null);
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Mail className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-[15px] font-semibold text-foreground">E-mails</h3>
          {sync?.last_synced_at && (
            <span className="text-[13px] text-muted-foreground">
              Dernière relève : {dateFmt.format(new Date(sync.last_synced_at))}
            </span>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={syncNow} loading={syncing}>
          {!syncing && <RefreshCw className="h-4 w-4" />}
          Relever maintenant
        </Button>
      </div>

      {notice && <p className="mb-3 rounded-lg bg-muted px-3 py-2 text-sm text-foreground">{notice}</p>}
      {sync?.last_error && !notice && (
        <p className="mb-3 text-sm text-destructive">Dernière relève en erreur : {sync.last_error}</p>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">Chargement…</p>
      ) : messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun e-mail rattaché pour l’instant.</p>
      ) : (
        <ul className="divide-y divide-border">
          {messages.map((m) => (
            <li key={m.id} className={`py-3 ${m.status !== 'new' ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{m.from_name || m.from_email}</span>
                    <span className="text-xs text-muted-foreground">{dateFmt.format(new Date(m.received_at))}</span>
                    {m.priority === 'high' && m.status === 'new' && <Badge variant="red">Urgent</Badge>}
                    {m.needs_reply && m.status === 'new' && <Badge variant="yellow">À répondre</Badge>}
                    {m.status === 'handled' && <Badge variant="gray">Traité</Badge>}
                    {m.status === 'ignored' && <Badge variant="gray">Ignoré</Badge>}
                  </div>
                  <p className="truncate text-sm text-foreground">{m.subject || '(sans objet)'}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{m.summary || m.snippet}</p>
                  {m.suggested_action && m.suggested_action !== 'Aucune' && (
                    <p className="mt-1 text-sm font-medium text-primary">→ {m.suggested_action}</p>
                  )}
                </div>
                {m.status === 'new' ? (
                  <div className="flex shrink-0 gap-1">
                    {m.draft_reply && (
                      <Button variant="secondary" size="sm" onClick={() => setOpenDraft(openDraft === m.id ? null : m.id)}>
                        Brouillon
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => setStatus(m.id, 'handled')}>
                      Traité
                    </Button>
                  </div>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => setStatus(m.id, 'new')}>
                    Rouvrir
                  </Button>
                )}
              </div>

              {openDraft === m.id && (
                <div className="mt-3 space-y-2">
                  <textarea
                    className="min-h-32 w-full rounded-lg border border-border bg-card p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    value={drafts[m.id] ?? m.draft_reply ?? ''}
                    onChange={(e) => setDrafts((d) => ({ ...d, [m.id]: e.target.value }))}
                  />
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs text-muted-foreground">Proposé par l’IA. Relisez et complétez avant d’envoyer.</p>
                    <Button size="sm" onClick={() => sendReply(m)} loading={sending === m.id}>
                      Envoyer depuis Gmail
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
