'use client';

import { useCallback, useEffect, useState } from 'react';
import { FileQuestion } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { ListCard } from '@/components/ui/list-kit';
import { CreateBriefModal } from '@/components/modals/CreateBriefModal';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { notify } from '@/lib/ui/dialogs';
import type { BriefListItem } from '@/lib/briefs/types';
import { BRIEF_STATUS_LABELS, BRIEF_STATUS_VARIANTS } from '@/lib/briefs/types';

/**
 * Brief of a deal or a mission: the free note (saved when leaving the field)
 * and the questionnaire briefs of the deal.
 */
export function BriefSection({
  entity,
  entityId,
  dealId,
  dealTitle,
  initialNotes,
}: {
  entity: 'deal' | 'mission';
  entityId: string;
  /** Deal whose questionnaires are listed (the mission's deal for a mission) */
  dealId: string | null;
  dealTitle?: string;
  initialNotes: string | null;
}) {
  const { openTab } = useTabsStore();
  const [notes, setNotes] = useState(initialNotes ?? '');
  const [saved, setSaved] = useState(initialNotes ?? '');
  const [saving, setSaving] = useState(false);
  const [briefs, setBriefs] = useState<BriefListItem[]>([]);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    setNotes(initialNotes ?? '');
    setSaved(initialNotes ?? '');
  }, [initialNotes]);

  const loadBriefs = useCallback(async () => {
    if (!dealId) return;
    const res = await fetch(`/api/briefs?deal_id=${dealId}`);
    const json = await res.json();
    if (res.ok) setBriefs(json.data || []);
  }, [dealId]);

  useEffect(() => {
    loadBriefs();
  }, [loadBriefs]);

  const saveNotes = async () => {
    if (notes === saved) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/${entity === 'deal' ? 'deals' : 'missions'}/${entityId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brief_notes: notes.trim() || null }),
      });
      if (!res.ok) {
        notify('Le brief n’a pas pu être enregistré', 'error');
        return;
      }
      setSaved(notes);
      notify('Brief enregistré', 'success');
    } finally {
      setSaving(false);
    }
  };

  const openBrief = (id: string, title: string) =>
    openTab({ type: 'brief', path: `/briefs/${id}`, title: title || 'Brief', entityId: id }, true);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#fdab3d]" />
        <h2 className="text-[15px] font-semibold text-foreground">Brief</h2>
        {saving && <span className="text-xs text-muted-foreground">Enregistrement…</span>}
        {entity === 'deal' && dealId && (
          <div className="ml-auto">
            <Button size="sm" variant="secondary" onClick={() => setShowModal(true)}>
              + Questionnaire client
            </Button>
          </div>
        )}
      </div>
      <ListCard className="flex flex-col gap-4 p-5">
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={saveNotes}
          rows={notes.split('\n').length > 4 ? 8 : 4}
          placeholder="Ce que le client attend, le public, le déroulé, les contraintes… (enregistré automatiquement)"
          aria-label="Brief"
        />
        {entity === 'mission' && !dealId && briefs.length === 0 ? null : (
          <div className="flex flex-col gap-2">
            <span className="text-xs text-muted-foreground">Questionnaires envoyés au client</span>
            {briefs.length === 0 ? (
              <span className="text-sm text-muted-foreground">Aucun questionnaire.</span>
            ) : (
              <div className="flex flex-col divide-y divide-border rounded-md border border-border">
                {briefs.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => openBrief(b.id, b.title)}
                    className="flex items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/50"
                  >
                    <FileQuestion className="h-4 w-4 flex-none text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate text-foreground">{b.title}</span>
                    <Badge variant={BRIEF_STATUS_VARIANTS[b.status]}>{BRIEF_STATUS_LABELS[b.status]}</Badge>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </ListCard>
      {entity === 'deal' && dealId && (
        <CreateBriefModal
          isOpen={showModal}
          onClose={() => setShowModal(false)}
          dealId={dealId}
          dealTitle={dealTitle}
          onCreated={(id) => {
            setShowModal(false);
            openBrief(id, 'Brief');
            loadBriefs();
          }}
        />
      )}
    </section>
  );
}
