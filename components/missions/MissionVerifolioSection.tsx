'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/switch';
import { ListCard } from '@/components/ui/list-kit';
import { notify } from '@/lib/ui/dialogs';

const MIN_CONTEXT = 50;

/** Visibilité sur le Verifolio public + contexte de la mission (repris de l'ancienne page mission). */
export function MissionVerifolioSection({
  missionId,
  visible,
  context,
  onSaved,
}: {
  missionId: string;
  visible: boolean;
  context: string | null;
  onSaved: () => void | Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(context ?? '');
  const [saving, setSaving] = useState(false);

  const patch = async (body: Record<string, unknown>) => {
    const res = await fetch(`/api/missions/${missionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error();
    await onSaved();
  };

  const toggleVisible = async () => {
    try {
      await patch({ visible_on_verifolio: !visible });
    } catch {
      notify('Erreur lors du changement de visibilité', 'error');
    }
  };

  const saveContext = async () => {
    setSaving(true);
    try {
      await patch({ mission_context: draft });
      setEditing(false);
      notify('Contexte mission sauvegardé', 'success');
    } catch {
      notify('Erreur lors de la sauvegarde du contexte', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ListCard className="flex flex-col gap-4 p-5">
      <label className="flex items-center gap-3">
        <Switch checked={visible} onCheckedChange={toggleVisible} />
        <span className="text-sm text-foreground">
          {visible ? 'Visible sur le Verifolio public' : 'Non visible sur le Verifolio'}
        </span>
      </label>

      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Contexte de la mission (affiché sur le Verifolio)</span>
          {!editing && (
            <Button size="sm" variant="outline" onClick={() => { setDraft(context ?? ''); setEditing(true); }}>
              {context ? 'Modifier' : 'Ajouter'}
            </Button>
          )}
        </div>
        {editing ? (
          <>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={6}
              placeholder={`Décrivez le contexte de cette mission pour votre Verifolio public (minimum ${MIN_CONTEXT} caractères)…`}
              className="min-h-[120px] w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            />
            <div className="flex items-center justify-between">
              <span className={`text-xs ${draft.length < MIN_CONTEXT ? 'text-destructive' : 'text-muted-foreground'}`}>
                {draft.length} / {MIN_CONTEXT} caractères minimum
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Annuler</Button>
                <Button size="sm" onClick={saveContext} disabled={draft.length < MIN_CONTEXT} loading={saving}>
                  Enregistrer
                </Button>
              </div>
            </div>
          </>
        ) : context ? (
          <p className="whitespace-pre-wrap text-sm text-foreground">{context}</p>
        ) : (
          <p className="text-sm italic text-muted-foreground">
            Aucun contexte défini. Ce contexte sera affiché sur votre page Verifolio publique pour décrire cette mission.
          </p>
        )}
      </div>
    </ListCard>
  );
}
