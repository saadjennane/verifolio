'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ListCard } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';

const fieldClass =
  'w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';
const labelClass = 'mb-1 block text-xs font-medium text-muted-foreground';

export function NewSupplierView() {
  const { openTab, closeTab, activeTabId } = useTabsStore();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    nom: '',
    type: 'entreprise' as 'entreprise' | 'particulier',
    email: '',
    telephone: '',
    adresse: '',
    siret: '',
    tva_intracom: '',
    vat_enabled: true,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/suppliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors de la création');
      }

      // Close current tab and open the new supplier
      if (activeTabId) closeTab(activeTabId);
      openTab({
        type: 'supplier',
        path: `/suppliers/${data.data.id}`,
        title: data.data.nom,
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
        <h1 className="text-2xl font-bold text-foreground">Nouveau fournisseur</h1>

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          {error && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <ListCard className="flex flex-col gap-4 p-5">
            <div>
              <label className={labelClass}>
                Nom *
              </label>
              <input
                type="text"
                value={form.nom}
                onChange={(e) => setForm({ ...form, nom: e.target.value })}
                className={fieldClass}
                required
              />
            </div>

            <div>
              <label className={labelClass}>
                Type
              </label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as 'entreprise' | 'particulier' })}
                className={fieldClass}
              >
                <option value="entreprise">Entreprise</option>
                <option value="particulier">Particulier</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>
                  Email
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>
                  Téléphone
                </label>
                <input
                  type="tel"
                  value={form.telephone}
                  onChange={(e) => setForm({ ...form, telephone: e.target.value })}
                  className={fieldClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>
                Adresse
              </label>
              <textarea
                value={form.adresse}
                onChange={(e) => setForm({ ...form, adresse: e.target.value })}
                rows={2}
                className={fieldClass}
              />
            </div>

            {form.type === 'entreprise' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>
                    SIRET
                  </label>
                  <input
                    type="text"
                    value={form.siret}
                    onChange={(e) => setForm({ ...form, siret: e.target.value })}
                    className={fieldClass}
                    placeholder="123 456 789 00012"
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    TVA Intracommunautaire
                  </label>
                  <input
                    type="text"
                    value={form.tva_intracom}
                    onChange={(e) => setForm({ ...form, tva_intracom: e.target.value })}
                    className={fieldClass}
                    placeholder="FR12345678901"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="vat_enabled"
                checked={form.vat_enabled}
                onChange={(e) => setForm({ ...form, vat_enabled: e.target.checked })}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              <label htmlFor="vat_enabled" className="text-sm text-foreground">
                Entité soumise à la TVA (appliquée par défaut sur les documents)
              </label>
            </div>
          </ListCard>

          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => activeTabId && closeTab(activeTabId)}>
              Annuler
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? 'Création...' : 'Créer le fournisseur'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
