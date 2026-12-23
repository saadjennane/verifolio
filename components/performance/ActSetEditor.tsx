'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Sparkles, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { appConfirm, notify } from '@/lib/ui/dialogs';
import { formatDuration, setDuration, type PerformanceAct } from '@/lib/performance/acts-format';

/** Read-only view of a date's set: "1. Name · 20 min", total duration */
export function ActSetSummary({ acts }: { acts: PerformanceAct[] }) {
  if (acts.length === 0) return null;
  const total = setDuration(acts);
  return (
    <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1 font-medium text-foreground">
        <Sparkles className="h-3 w-3 text-[#9d50dd]" />
        Set · {acts.length} numéro{acts.length > 1 ? 's' : ''}
        {total > 0 && <span className="font-normal text-muted-foreground">· {formatDuration(total)}</span>}
      </span>
      <ol className="ml-4 list-decimal">
        {acts.map((a) => (
          <li key={a.id}>
            {a.name}
            {a.duration_min ? ` · ${formatDuration(a.duration_min)}` : ''}
          </li>
        ))}
      </ol>
    </div>
  );
}

interface ActForm {
  name: string;
  duration_min: string;
}

const EMPTY_FORM: ActForm = { name: '', duration_min: '' };

async function sendAct(form: ActForm, id?: string): Promise<PerformanceAct | null> {
  const res = await fetch(id ? `/api/performance-acts/${id}` : '/api/performance-acts', {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: form.name, duration_min: form.duration_min }),
  });
  const json = await res.json();
  if (!res.ok) {
    notify(json.error || 'Erreur lors de l’enregistrement du numéro', 'error');
    return null;
  }
  return json.data as PerformanceAct;
}

function ActFields({ form, onChange }: { form: ActForm; onChange: (f: ActForm) => void }) {
  return (
    <>
      <Input
        value={form.name}
        onChange={(e) => onChange({ ...form, name: e.target.value })}
        placeholder="Nom du numéro"
        className="min-w-0 flex-1"
      />
      <Input
        value={form.duration_min}
        onChange={(e) => onChange({ ...form, duration_min: e.target.value })}
        placeholder="Durée (min)"
        inputMode="numeric"
        className="w-28"
      />
    </>
  );
}

/** Edits the set of one date: pick acts from the library, order them, manage the library */
export function ActSetEditor({
  dateId,
  initial,
  onSaved,
  onCancel,
}: {
  dateId: string;
  initial: PerformanceAct[];
  onSaved: (acts: PerformanceAct[]) => void;
  onCancel: () => void;
}) {
  const [library, setLibrary] = useState<PerformanceAct[]>([]);
  const [set, setSet] = useState<PerformanceAct[]>(initial);
  const [pick, setPick] = useState('');
  const [newAct, setNewAct] = useState<ActForm | null>(null);
  const [managing, setManaging] = useState(false);
  const [editing, setEditing] = useState<{ id: string; form: ActForm } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/performance-acts')
      .then((res) => res.json())
      .then((json) => setLibrary(json.data || []))
      .catch(() => setLibrary([]));
  }, []);

  const available = library.filter((a) => !set.some((s) => s.id === a.id));

  const move = (index: number, delta: number) => {
    const next = [...set];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    setSet(next);
  };

  const addPicked = (id: string) => {
    const act = library.find((a) => a.id === id);
    if (act) setSet([...set, act]);
    setPick('');
  };

  const createAndAdd = async () => {
    if (!newAct) return;
    const act = await sendAct(newAct);
    if (!act) return;
    setLibrary([...library, act].sort((a, b) => a.name.localeCompare(b.name)));
    setSet([...set, act]);
    setNewAct(null);
  };

  const saveEdit = async () => {
    if (!editing) return;
    const act = await sendAct(editing.form, editing.id);
    if (!act) return;
    setLibrary(library.map((a) => (a.id === act.id ? act : a)));
    setSet(set.map((a) => (a.id === act.id ? act : a)));
    setEditing(null);
  };

  const removeFromLibrary = async (act: PerformanceAct) => {
    const ok = await appConfirm(
      `Retirer « ${act.name} » de la bibliothèque ?\nLes sets où il figure déjà le gardent.`,
      { title: 'Retirer le numéro', confirmLabel: 'Retirer', danger: true }
    );
    if (!ok) return;
    const res = await fetch(`/api/performance-acts/${act.id}`, { method: 'DELETE' });
    if (!res.ok) {
      notify('Erreur lors de la suppression', 'error');
      return;
    }
    setLibrary(library.filter((a) => a.id !== act.id));
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/performance-dates/${dateId}/acts`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ act_ids: set.map((a) => a.id) }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Erreur lors de l’enregistrement du set', 'error');
        return;
      }
      notify('Set enregistré', 'success');
      onSaved(json.data || []);
    } finally {
      setSaving(false);
    }
  };

  const total = setDuration(set);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-[#9d50dd]" />
        <span className="text-sm font-medium text-foreground">Set de numéros</span>
        {total > 0 && <span className="text-xs text-muted-foreground">{formatDuration(total)} au total</span>}
      </div>

      {set.length === 0 ? (
        <p className="text-xs text-muted-foreground">Aucun numéro dans ce set.</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {set.map((a, i) => (
            <li key={a.id} className="flex items-center gap-2 rounded bg-background px-2 py-1 text-sm">
              <span className="w-5 text-right text-xs text-muted-foreground">{i + 1}.</span>
              <span className="min-w-0 flex-1 truncate">{a.name}</span>
              {a.duration_min ? <span className="text-xs text-muted-foreground">{formatDuration(a.duration_min)}</span> : null}
              <button type="button" title="Monter" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30">
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button type="button" title="Descendre" disabled={i === set.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30">
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button type="button" title="Retirer du set" onClick={() => setSet(set.filter((s) => s.id !== a.id))} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-[#d1304a]">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {available.length > 0 && (
          <select
            value={pick}
            onChange={(e) => addPicked(e.target.value)}
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
          >
            <option value="">+ Ajouter un numéro…</option>
            {available.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.duration_min ? ` (${formatDuration(a.duration_min)})` : ''}
              </option>
            ))}
          </select>
        )}
        {!newAct && (
          <Button size="sm" variant="outline" onClick={() => setNewAct(EMPTY_FORM)}>
            + Nouveau numéro
          </Button>
        )}
        {library.length > 0 && (
          <button type="button" onClick={() => setManaging(!managing)} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
            {managing ? 'Fermer la bibliothèque' : 'Gérer la bibliothèque'}
          </button>
        )}
      </div>

      {newAct && (
        <div className="flex flex-wrap items-center gap-2">
          <ActFields form={newAct} onChange={setNewAct} />
          <Button size="sm" onClick={createAndAdd}>Ajouter</Button>
          <Button size="sm" variant="ghost" onClick={() => setNewAct(null)}>Annuler</Button>
        </div>
      )}

      {managing && (
        <div className="flex flex-col gap-1 rounded border border-border bg-background p-2">
          <span className="px-1 text-xs font-medium text-muted-foreground">Bibliothèque de numéros</span>
          {library.map((a) =>
            editing?.id === a.id ? (
              <div key={a.id} className="flex flex-wrap items-center gap-2 px-1 py-1">
                <ActFields form={editing.form} onChange={(form) => setEditing({ id: a.id, form })} />
                <Button size="sm" onClick={saveEdit}>OK</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Annuler</Button>
              </div>
            ) : (
              <div key={a.id} className="flex items-center gap-2 px-1 py-1 text-sm">
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                {a.duration_min ? <span className="text-xs text-muted-foreground">{formatDuration(a.duration_min)}</span> : null}
                <button
                  type="button"
                  title="Modifier"
                  onClick={() => setEditing({ id: a.id, form: { name: a.name, duration_min: a.duration_min ? String(a.duration_min) : '' } })}
                  className="rounded p-1 text-muted-foreground hover:bg-muted"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" title="Retirer de la bibliothèque" onClick={() => removeFromLibrary(a)} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-[#d1304a]">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )
          )}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>Annuler</Button>
        <Button size="sm" onClick={save} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer le set'}</Button>
      </div>
    </div>
  );
}
