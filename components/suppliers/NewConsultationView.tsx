'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ListCard } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';

const fieldClass =
  'w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';
const labelClass = 'mb-1 block text-xs font-medium text-muted-foreground';

export function NewConsultationView() {
  const { openTab, closeTab, activeTabId } = useTabsStore();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    description: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/suppliers/consultations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors de la création');
      }

      if (activeTabId) closeTab(activeTabId);
      openTab({
        type: 'supplier-consultation',
        path: `/suppliers/consultations/${data.data.id}`,
        title: data.data.title,
        entityId: data.data.id,
      }, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-8 py-8">
        <h1 className="text-2xl font-bold text-foreground">Nouvelle consultation</h1>

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          {error && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <ListCard className="flex flex-col gap-4 p-5">
            <div>
              <label className={labelClass}>
                Titre *
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={fieldClass}
                placeholder="Ex: Fourniture bureautique Q1 2024"
                required
              />
            </div>

            <div>
              <label className={labelClass}>
                Description
              </label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={4}
                className={fieldClass}
                placeholder="Décrivez les besoins, critères de sélection..."
              />
            </div>
          </ListCard>

          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#0067d6]" />
              <h3 className="text-[15px] font-semibold text-foreground">Comment ça marche ?</h3>
            </div>
            <ListCard className="p-5">
              <ol className="list-inside list-decimal space-y-1 text-sm text-muted-foreground">
                <li>Créez la consultation avec un titre descriptif</li>
                <li>Ajoutez les devis reçus de différents fournisseurs</li>
                <li>Comparez les offres côte à côte</li>
                <li>Sélectionnez le fournisseur retenu</li>
              </ol>
            </ListCard>
          </section>

          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => activeTabId && closeTab(activeTabId)}>
              Annuler
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? 'Création...' : 'Créer la consultation'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
