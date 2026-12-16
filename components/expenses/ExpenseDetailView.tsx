'use client';

import { useEffect, useState } from 'react';
import { appConfirm } from '@/lib/ui/dialogs';
import { Button } from '@/components/ui/Button';
import { InitialsAvatar, ListCard, formatMoney } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { getCurrencySymbol } from '@/lib/utils/currency';

interface Expense {
  id: string;
  description: string;
  category: string | null;
  date_expense: string;
  amount_ht: number | null;
  amount_tva: number | null;
  amount_ttc: number;
  payment_method: string | null;
  receipt_url: string | null;
  notes: string | null;
  supplier: {
    id: string;
    nom: string;
  } | null;
  supplier_invoice: {
    id: string;
    numero: string | null;
  } | null;
  created_at: string;
}

interface Category {
  id: string;
  name: string;
  color: string;
}

const paymentMethodLabels: Record<string, string> = {
  card: 'Carte bancaire',
  bank_transfer: 'Virement bancaire',
  cash: 'Espèces',
  check: 'Chèque',
  other: 'Autre',
};

export function ExpenseDetailView({ expenseId }: { expenseId: string }) {
  const { openTab, closeTab, updateTabTitle, activeTabId } = useTabsStore();

  const [expense, setExpense] = useState<Expense | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Partial<Expense>>({});

  useEffect(() => {
    loadExpense();
  }, [expenseId]);

  async function loadExpense() {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/expenses/${expenseId}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors du chargement');
      }

      setExpense(data.data);
      setForm(data.data);
      if (activeTabId) {
        updateTabTitle(activeTabId, data.data.description.substring(0, 20));
      }

      // Load categories
      const categoriesRes = await fetch('/api/expenses/categories');
      if (categoriesRes.ok) {
        const catData = await categoriesRes.json();
        setCategories(catData.data || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setError(null);

    try {
      const res = await fetch(`/api/expenses/${expenseId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: form.description,
          category: form.category,
          date_expense: form.date_expense,
          amount_ht: form.amount_ht,
          amount_tva: form.amount_tva,
          amount_ttc: form.amount_ttc,
          payment_method: form.payment_method,
          notes: form.notes,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors de la sauvegarde');
      }

      setExpense(data.data);
      setEditing(false);
      if (activeTabId) {
        updateTabTitle(activeTabId, data.data.description.substring(0, 20));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!(await appConfirm('Supprimer cette dépense ?'))) return;

    try {
      const res = await fetch(`/api/expenses/${expenseId}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Erreur lors de la suppression');
      }

      if (activeTabId) {
        closeTab(activeTabId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    }
  }

  function formatDate(dateString: string) {
    return new Date(dateString).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  function formatAmount(amount: number | null) {
    if (amount === null || amount === undefined) return '-';
    return formatMoney(amount, getCurrencySymbol(DEFAULT_CURRENCY));
  }

  if (loading) {
    return (
      <div className="h-full overflow-auto">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-8 py-8">
          <div className="h-8 w-1/4 animate-pulse rounded-lg bg-muted"></div>
          <div className="h-64 animate-pulse rounded-xl bg-muted"></div>
        </div>
      </div>
    );
  }

  if (error && !expense) {
    return (
      <div className="h-full overflow-auto">
        <div className="mx-auto max-w-5xl px-8 py-8">
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-destructive">
            {error}
          </div>
        </div>
      </div>
    );
  }

  if (!expense) return null;

  const categoryColor = categories.find(c => c.name === expense.category)?.color || '#6B7280';

  const sectionTitle = (label: string, bar?: string) => (
    <div className="flex flex-wrap items-center gap-3">
      {bar && <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />}
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
    </div>
  );

  const linkClass = 'text-left font-medium text-foreground underline-offset-4 hover:text-primary hover:underline';
  const fieldClass = 'h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary';
  const labelClass = 'mb-1.5 block text-sm font-medium text-foreground';

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        <button
          onClick={() => openTab({ type: 'expenses', path: '/expenses', title: 'Dépenses' }, true)}
          className="w-fit text-sm text-muted-foreground hover:text-foreground"
        >
          ← Dépenses
        </button>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <InitialsAvatar name={expense.supplier?.nom || expense.description} size="lg" />
            <div className="flex min-w-0 flex-col gap-1.5">
              <h1 className="truncate text-2xl font-bold text-foreground">{expense.description}</h1>
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {formatDate(expense.date_expense)}
                {expense.category && (
                  <>
                    {' • '}
                    <span
                      className="inline-flex items-center gap-1.5"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: categoryColor }}
                      />
                      {expense.category}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editing ? (
              <>
                <Button variant="outline" onClick={() => { setEditing(false); setForm(expense); }}>
                  Annuler
                </Button>
                <Button onClick={handleSave} disabled={saving}>
                  {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={handleDelete}>
                  Supprimer
                </Button>
                <Button onClick={() => setEditing(true)}>
                  Modifier
                </Button>
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Main Info */}
          <div className="flex flex-col gap-8 lg:col-span-2">
            <section className="flex flex-col gap-3">
              {sectionTitle('Détails')}
              <ListCard className="p-5">
                {editing ? (
                  <div className="flex flex-col gap-4">
                    <div>
                      <label className={labelClass}>Description</label>
                      <input
                        type="text"
                        value={form.description || ''}
                        onChange={(e) => setForm({ ...form, description: e.target.value })}
                        className={fieldClass}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className={labelClass}>Date</label>
                        <input
                          type="date"
                          value={form.date_expense || ''}
                          onChange={(e) => setForm({ ...form, date_expense: e.target.value })}
                          className={fieldClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Catégorie</label>
                        <select
                          value={form.category || ''}
                          onChange={(e) => setForm({ ...form, category: e.target.value || null })}
                          className={fieldClass}
                        >
                          <option value="">Aucune</option>
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.name}>{cat.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className={labelClass}>Notes</label>
                      <textarea
                        value={form.notes || ''}
                        onChange={(e) => setForm({ ...form, notes: e.target.value })}
                        rows={3}
                        className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>
                ) : (
                  <dl className="flex flex-col gap-4">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-xs text-muted-foreground">Mode de paiement</dt>
                      <dd className="text-sm font-medium text-foreground">
                        {expense.payment_method ? paymentMethodLabels[expense.payment_method] : '-'}
                      </dd>
                    </div>
                    {expense.notes && (
                      <div className="flex flex-col gap-0.5">
                        <dt className="text-xs text-muted-foreground">Notes</dt>
                        <dd className="whitespace-pre-line text-sm text-foreground">{expense.notes}</dd>
                      </div>
                    )}
                  </dl>
                )}
              </ListCard>
            </section>

            {/* Amounts */}
            <section className="flex flex-col gap-3">
              {sectionTitle('Montants', 'bg-[#d1304a]')}
              {editing ? (
                <ListCard className="grid grid-cols-3 gap-4 p-5">
                  <div>
                    <label className={labelClass}>Montant HT</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.amount_ht || ''}
                      onChange={(e) => setForm({ ...form, amount_ht: e.target.value ? parseFloat(e.target.value) : null })}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>TVA</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.amount_tva || ''}
                      onChange={(e) => setForm({ ...form, amount_tva: e.target.value ? parseFloat(e.target.value) : null })}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Montant TTC</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.amount_ttc || ''}
                      onChange={(e) => setForm({ ...form, amount_ttc: e.target.value ? parseFloat(e.target.value) : 0 })}
                      className={fieldClass}
                    />
                  </div>
                </ListCard>
              ) : (
                <ListCard className="flex flex-col divide-y divide-border sm:flex-row sm:divide-x sm:divide-y-0">
                  {expense.amount_ht !== null && (
                    <div className="flex flex-1 flex-col gap-0.5 p-5">
                      <span className="text-xs text-muted-foreground">Montant HT</span>
                      <span className="text-lg font-semibold tabular-nums text-foreground">{formatAmount(expense.amount_ht)}</span>
                    </div>
                  )}
                  {expense.amount_tva !== null && (
                    <div className="flex flex-1 flex-col gap-0.5 p-5">
                      <span className="text-xs text-muted-foreground">TVA</span>
                      <span className="text-lg font-semibold tabular-nums text-foreground">{formatAmount(expense.amount_tva)}</span>
                    </div>
                  )}
                  <div className="flex flex-1 flex-col gap-0.5 p-5">
                    <span className="text-xs text-muted-foreground">Total TTC</span>
                    <span className="text-lg font-bold tabular-nums text-[#d1304a]">{formatAmount(expense.amount_ttc)}</span>
                  </div>
                </ListCard>
              )}
            </section>
          </div>

          {/* Sidebar */}
          <div className="flex flex-col gap-8">
            {/* Supplier */}
            {expense.supplier && (
              <section className="flex flex-col gap-3">
                {sectionTitle('Fournisseur')}
                <ListCard className="p-5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <InitialsAvatar name={expense.supplier.nom} />
                    <button
                      onClick={() => openTab({
                        type: 'supplier',
                        path: `/suppliers/${expense.supplier!.id}`,
                        title: expense.supplier!.nom,
                        entityId: expense.supplier!.id,
                      }, false)}
                      className={`truncate text-sm ${linkClass}`}
                    >
                      {expense.supplier.nom}
                    </button>
                  </div>
                </ListCard>
              </section>
            )}

            {/* Invoice */}
            {expense.supplier_invoice && (
              <section className="flex flex-col gap-3">
                {sectionTitle('Facture liée')}
                <ListCard className="p-5">
                  <button
                    onClick={() => openTab({
                      type: 'supplier-invoice',
                      path: `/suppliers/invoices/${expense.supplier_invoice!.id}`,
                      title: expense.supplier_invoice!.numero || 'Facture',
                      entityId: expense.supplier_invoice!.id,
                    }, false)}
                    className={`text-sm ${linkClass}`}
                  >
                    {expense.supplier_invoice.numero || 'Voir la facture'}
                  </button>
                </ListCard>
              </section>
            )}

            {/* Receipt */}
            {expense.receipt_url && (
              <section className="flex flex-col gap-3">
                {sectionTitle('Justificatif')}
                <ListCard className="p-5">
                  <a
                    href={expense.receipt_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center gap-2 text-sm ${linkClass}`}
                  >
                    <svg className="h-5 w-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Voir le justificatif
                  </a>
                </ListCard>
              </section>
            )}

            {/* Metadata */}
            <section className="flex flex-col gap-3">
              {sectionTitle('Informations')}
              <ListCard className="p-5">
                <dl className="flex flex-col gap-4">
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-xs text-muted-foreground">Créée le</dt>
                    <dd className="text-sm font-medium text-foreground">{formatDate(expense.created_at)}</dd>
                  </div>
                </dl>
              </ListCard>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
