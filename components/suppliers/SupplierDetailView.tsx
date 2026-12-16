'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { appConfirm } from '@/lib/ui/dialogs';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { InitialsAvatar, ListCard, StatusCell, TitleCell, formatMoney } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { SUPPLIER_INVOICE_STATUSES, SUPPLIER_QUOTE_STATUSES, statusVariants as toVariants, statusLabels as toLabels } from '@/lib/constants/statuses';

interface Supplier {
  id: string;
  nom: string;
  type: 'entreprise' | 'particulier';
  email: string | null;
  telephone: string | null;
  adresse: string | null;
  siret: string | null;
  tva_intracom: string | null;
  vat_enabled: boolean;
  notes: string | null;
  created_at: string;
}

interface SupplierQuote {
  id: string;
  reference: string | null;
  date_devis: string | null;
  total_ttc: number | null;
  status: string;
  consultation_id: string | null;
}

interface SupplierInvoice {
  id: string;
  numero: string | null;
  date_facture: string | null;
  total_ttc: number | null;
  status: string;
}

const statusVariants = toVariants({ ...SUPPLIER_INVOICE_STATUSES, ...SUPPLIER_QUOTE_STATUSES });

const statusLabels = toLabels({ ...SUPPLIER_INVOICE_STATUSES, ...SUPPLIER_QUOTE_STATUSES });

const fieldClass =
  'w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';
const labelClass = 'mb-1 block text-xs font-medium text-muted-foreground';

const sectionTitle = (label: string, bar?: string, count?: number, action?: ReactNode) => (
  <div className="flex items-center gap-3">
    {bar && <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />}
    <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
    {count !== undefined && <span className="text-[13px] text-muted-foreground">{count}</span>}
    {action && <div className="ml-auto">{action}</div>}
  </div>
);

export function SupplierDetailView({ supplierId }: { supplierId: string }) {
  const { openTab, closeTab, updateTabTitle, activeTabId } = useTabsStore();

  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [quotes, setQuotes] = useState<SupplierQuote[]>([]);
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Partial<Supplier>>({});
  const [activeDocTab, setActiveDocTab] = useState('quotes');

  useEffect(() => {
    loadSupplier();
  }, [supplierId]);

  async function loadSupplier() {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/suppliers/${supplierId}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors du chargement');
      }

      setSupplier(data.data);
      setForm(data.data);
      if (activeTabId) updateTabTitle(activeTabId, data.data.nom);

      // Load quotes
      const quotesRes = await fetch(`/api/suppliers/quotes?supplier_id=${supplierId}`);
      if (quotesRes.ok) {
        const quotesData = await quotesRes.json();
        setQuotes(quotesData.data || []);
      }

      // Load invoices
      const invoicesRes = await fetch(`/api/suppliers/invoices?supplier_id=${supplierId}`);
      if (invoicesRes.ok) {
        const invoicesData = await invoicesRes.json();
        setInvoices(invoicesData.data || []);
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
      const res = await fetch(`/api/suppliers/${supplierId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors de la sauvegarde');
      }

      setSupplier(data.data);
      setEditing(false);
      if (activeTabId) updateTabTitle(activeTabId, data.data.nom);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!(await appConfirm('Supprimer ce fournisseur ?'))) return;

    try {
      const res = await fetch(`/api/suppliers/${supplierId}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Erreur lors de la suppression');
      }

      if (activeTabId) closeTab(activeTabId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    }
  }

  function formatDate(dateString: string | null) {
    if (!dateString) return '—';
    return new Date(dateString).toLocaleDateString('fr-FR');
  }

  function formatAmount(amount: number | null) {
    if (!amount) return '—';
    return formatMoney(amount, getCurrencySymbol(DEFAULT_CURRENCY));
  }

  if (loading) {
    return (
      <div className="h-full overflow-auto">
        <div className="mx-auto max-w-5xl px-8 py-8">
          <div className="animate-pulse space-y-4">
            <div className="h-8 w-1/4 rounded bg-muted"></div>
            <div className="h-64 rounded-xl bg-muted"></div>
          </div>
        </div>
      </div>
    );
  }

  if (error && !supplier) {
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

  if (!supplier) return null;

  const docTabs = [
    { id: 'quotes', label: 'Devis', count: quotes.length },
    { id: 'invoices', label: 'Factures', count: invoices.length },
  ];

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <button
          onClick={() => openTab({ type: 'companies', path: '/companies?tab=suppliers', title: 'Entreprises' }, true)}
          className="w-fit text-sm text-muted-foreground hover:text-foreground"
        >
          ← Fournisseurs
        </button>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <InitialsAvatar name={supplier.nom} size="lg" />
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="truncate text-2xl font-bold text-foreground">{supplier.nom}</h1>
              <p className="truncate text-sm text-muted-foreground">
                {supplier.type === 'entreprise' ? 'Entreprise' : 'Particulier'}
                {!supplier.vat_enabled && ' • Non assujetti TVA'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {editing ? (
              <>
                <Button variant="secondary" onClick={() => { setEditing(false); setForm(supplier); }}>
                  Annuler
                </Button>
                <Button onClick={handleSave} disabled={saving}>
                  {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                </Button>
              </>
            ) : (
              <>
                <Button variant="secondary" onClick={handleDelete}>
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
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {/* Informations */}
        <section className="flex flex-col gap-3">
          {sectionTitle('Informations')}
          {editing ? (
            <ListCard className="flex flex-col gap-4 p-5">
              <div>
                <label className={labelClass}>Nom</label>
                <input
                  type="text"
                  value={form.nom || ''}
                  onChange={(e) => setForm({ ...form, nom: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Type</label>
                <select
                  value={form.type || 'entreprise'}
                  onChange={(e) => setForm({ ...form, type: e.target.value as 'entreprise' | 'particulier' })}
                  className={fieldClass}
                >
                  <option value="entreprise">Entreprise</option>
                  <option value="particulier">Particulier</option>
                </select>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>Email</label>
                  <input
                    type="email"
                    value={form.email || ''}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Téléphone</label>
                  <input
                    type="tel"
                    value={form.telephone || ''}
                    onChange={(e) => setForm({ ...form, telephone: e.target.value })}
                    className={fieldClass}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Adresse</label>
                <textarea
                  value={form.adresse || ''}
                  onChange={(e) => setForm({ ...form, adresse: e.target.value })}
                  rows={2}
                  className={fieldClass}
                />
              </div>
              {form.type === 'entreprise' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>SIRET</label>
                    <input
                      type="text"
                      value={form.siret || ''}
                      onChange={(e) => setForm({ ...form, siret: e.target.value })}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>TVA Intracommunautaire</label>
                    <input
                      type="text"
                      value={form.tva_intracom || ''}
                      onChange={(e) => setForm({ ...form, tva_intracom: e.target.value })}
                      className={fieldClass}
                    />
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="vat_enabled"
                  checked={form.vat_enabled ?? true}
                  onChange={(e) => setForm({ ...form, vat_enabled: e.target.checked })}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <label htmlFor="vat_enabled" className="text-sm text-foreground">
                  Entité soumise à la TVA
                </label>
              </div>
              <div>
                <label className={labelClass}>Notes</label>
                <textarea
                  value={form.notes || ''}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  className={fieldClass}
                />
              </div>
            </ListCard>
          ) : (
            <ListCard className="p-5">
              <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-xs text-muted-foreground">Email</dt>
                  <dd className="truncate text-sm font-medium text-foreground">{supplier.email || '—'}</dd>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-xs text-muted-foreground">Téléphone</dt>
                  <dd className="truncate text-sm font-medium text-foreground">{supplier.telephone || '—'}</dd>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5 sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Adresse</dt>
                  <dd className="whitespace-pre-line text-sm font-medium text-foreground">{supplier.adresse || '—'}</dd>
                </div>
                {supplier.type === 'entreprise' && (
                  <>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-xs text-muted-foreground">SIRET</dt>
                      <dd className="truncate text-sm font-medium text-foreground">{supplier.siret || '—'}</dd>
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-xs text-muted-foreground">TVA Intracommunautaire</dt>
                      <dd className="truncate text-sm font-medium text-foreground">{supplier.tva_intracom || '—'}</dd>
                    </div>
                  </>
                )}
                <div className="flex min-w-0 flex-col gap-0.5 sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Notes</dt>
                  <dd className="whitespace-pre-line text-sm font-medium text-foreground">{supplier.notes || '—'}</dd>
                </div>
              </dl>
            </ListCard>
          )}
        </section>

        {/* Documents */}
        <div className="flex flex-col gap-4">
          <div role="tablist" aria-label="Documents" className="inline-flex w-fit rounded-lg border border-border bg-muted p-0.5">
            {docTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeDocTab === tab.id}
                onClick={() => setActiveDocTab(tab.id)}
                className={`h-8 rounded-md px-3 text-[13px] font-medium transition-colors ${
                  activeDocTab === tab.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
                <span className="ml-1.5 text-muted-foreground">{tab.count}</span>
              </button>
            ))}
          </div>

          {activeDocTab === 'quotes' && (
            <section className="flex flex-col gap-3">
              {sectionTitle(
                'Devis fournisseur',
                'bg-[#0067d6]',
                undefined,
                <Button
                  size="sm"
                  onClick={() => openTab({
                    type: 'new-supplier-quote',
                    path: `/suppliers/quotes/new?supplier_id=${supplierId}`,
                    title: 'Nouveau devis',
                  }, true)}
                >
                  Ajouter un devis
                </Button>
              )}
              {quotes.length === 0 ? (
                <ListCard className="p-8 text-center text-muted-foreground">
                  Aucun devis
                </ListCard>
              ) : (
                <ListCard>
                  <Table className="table-fixed">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Référence</TableHead>
                        <TableHead className="w-32">Date</TableHead>
                        <TableHead className="w-36 text-right">Montant TTC</TableHead>
                        <TableHead className="w-32 text-center">Statut</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {quotes.map((quote) => (
                        <TableRow
                          key={quote.id}
                          className="cursor-pointer"
                          onClick={() => openTab({
                            type: 'supplier-quote',
                            path: `/suppliers/quotes/${quote.id}`,
                            title: quote.reference || 'Devis',
                            entityId: quote.id,
                          }, false)}
                        >
                          <TableCell><TitleCell title={quote.reference || '—'} /></TableCell>
                          <TableCell className="tabular-nums text-muted-foreground">{formatDate(quote.date_devis)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatAmount(quote.total_ttc)}</TableCell>
                          <StatusCell
                            tone={statusVariants[quote.status] ?? 'draft'}
                            label={statusLabels[quote.status] || quote.status}
                          />
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ListCard>
              )}
            </section>
          )}

          {activeDocTab === 'invoices' && (
            <section className="flex flex-col gap-3">
              {sectionTitle(
                'Factures fournisseur',
                'bg-[#d1304a]',
                undefined,
                <Button
                  size="sm"
                  onClick={() => openTab({
                    type: 'new-supplier-invoice',
                    path: `/suppliers/invoices/new?supplier_id=${supplierId}`,
                    title: 'Nouvelle facture',
                  }, true)}
                >
                  Ajouter une facture
                </Button>
              )}
              {invoices.length === 0 ? (
                <ListCard className="p-8 text-center text-muted-foreground">
                  Aucune facture
                </ListCard>
              ) : (
                <ListCard>
                  <Table className="table-fixed">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Numéro</TableHead>
                        <TableHead className="w-32">Date</TableHead>
                        <TableHead className="w-36 text-right">Montant TTC</TableHead>
                        <TableHead className="w-32 text-center">Statut</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {invoices.map((invoice) => (
                        <TableRow
                          key={invoice.id}
                          className="cursor-pointer"
                          onClick={() => openTab({
                            type: 'supplier-invoice',
                            path: `/suppliers/invoices/${invoice.id}`,
                            title: invoice.numero || 'Facture',
                            entityId: invoice.id,
                          }, false)}
                        >
                          <TableCell><TitleCell title={invoice.numero || '—'} /></TableCell>
                          <TableCell className="tabular-nums text-muted-foreground">{formatDate(invoice.date_facture)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatAmount(invoice.total_ttc)}</TableCell>
                          <StatusCell
                            tone={statusVariants[invoice.status] ?? 'draft'}
                            label={statusLabels[invoice.status] || invoice.status}
                          />
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ListCard>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
