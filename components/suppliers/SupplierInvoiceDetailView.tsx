'use client';

import { useEffect, useState } from 'react';
import { appConfirm } from '@/lib/ui/dialogs';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { InitialsAvatar, ListCard, STATUS_TONE_BAR, formatMoney } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { STATUS_TONE_TEXT, SUPPLIER_INVOICE_STATUSES, statusVariants as toVariants, statusLabels as toLabels } from '@/lib/constants/statuses';

interface SupplierInvoice {
  id: string;
  numero: string | null;
  date_facture: string | null;
  date_echeance: string | null;
  total_ht: number | null;
  total_tva: number | null;
  total_ttc: number | null;
  vat_enabled: boolean;
  status: string;
  paid_at: string | null;
  notes: string | null;
  document_url: string | null;
  supplier: {
    id: string;
    nom: string;
  } | null;
  supplier_quote: {
    id: string;
    reference: string | null;
  } | null;
  created_at: string;
}

const statusVariants = toVariants(SUPPLIER_INVOICE_STATUSES);

const statusLabels = toLabels(SUPPLIER_INVOICE_STATUSES);

export function SupplierInvoiceDetailView({ invoiceId }: { invoiceId: string }) {
  const { openTab, closeTab, updateTabTitle, activeTabId } = useTabsStore();

  const [invoice, setInvoice] = useState<SupplierInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadInvoice();
  }, [invoiceId]);

  async function loadInvoice() {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/suppliers/invoices/${invoiceId}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors du chargement');
      }

      setInvoice(data.data);
      if (activeTabId) updateTabTitle(activeTabId, data.data.numero || 'Facture');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setLoading(false);
    }
  }

  async function handleMarkPaid() {
    try {
      const res = await fetch(`/api/suppliers/invoices/${invoiceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'paid', paid_at: new Date().toISOString() }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur');
      }

      setInvoice(data.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    }
  }

  async function handleCreateExpense() {
    // Navigate to new expense form with invoice pre-filled
    openTab({
      type: 'new-expense',
      path: `/expenses/new?invoice_id=${invoiceId}`,
      title: 'Nouvelle dépense',
    }, true);
  }

  async function handleDelete() {
    if (!(await appConfirm('Supprimer cette facture ?'))) return;

    try {
      const res = await fetch(`/api/suppliers/invoices/${invoiceId}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Erreur');
      }

      if (activeTabId) closeTab(activeTabId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    }
  }

  function formatDate(dateString: string | null) {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('fr-FR');
  }

  function formatAmount(amount: number | null) {
    if (amount === null || amount === undefined) return '-';
    return formatMoney(amount, getCurrencySymbol(DEFAULT_CURRENCY));
  }

  function isOverdue(): boolean {
    if (!invoice || invoice.status === 'paid' || !invoice.date_echeance) return false;
    return new Date(invoice.date_echeance) < new Date();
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

  if (error && !invoice) {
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

  if (!invoice) return null;

  const overdue = isOverdue();
  const displayStatus = overdue ? 'overdue' : invoice.status;
  const statusTone = statusVariants[displayStatus] ?? 'draft';

  const sectionTitle = (label: string, bar?: string) => (
    <div className="flex flex-wrap items-center gap-3">
      {bar && <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />}
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
    </div>
  );

  const linkClass = 'text-left font-medium text-foreground underline-offset-4 hover:text-primary hover:underline';

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        <button
          onClick={() => openTab({ type: 'supplier-invoices', path: '/suppliers/invoices', title: 'Factures fournisseurs' }, true)}
          className="w-fit text-sm text-muted-foreground hover:text-foreground"
        >
          ← Factures fournisseurs
        </button>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <InitialsAvatar name={invoice.supplier?.nom || invoice.numero || 'Facture'} size="lg" />
            <div className="flex min-w-0 flex-col gap-1.5">
              <h1 className="truncate text-2xl font-bold text-foreground">
                {invoice.numero || 'Facture fournisseur'}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <Badge variant={statusTone} className="h-6 px-2.5 text-[12px]">
                  {statusLabels[displayStatus] || displayStatus}
                </Badge>
                <span className="truncate">{invoice.supplier?.nom || 'Fournisseur inconnu'}</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {invoice.status === 'pending' && (
              <>
                <Button variant="outline" onClick={handleCreateExpense}>
                  Créer dépense
                </Button>
                <Button onClick={handleMarkPaid}>
                  Marquer payée
                </Button>
              </>
            )}
            <Button variant="outline" onClick={handleDelete}>
              Supprimer
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {overdue && (
          <div className="flex items-start gap-3 rounded-xl border border-[#d1304a]/30 bg-[#d1304a]/10 p-4">
            <span aria-hidden="true" className="mt-0.5 h-10 w-1 flex-none rounded-full bg-[#d1304a]" />
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <svg className={`h-5 w-5 ${STATUS_TONE_TEXT.late}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <span className="font-medium text-foreground">
                  Cette facture est en retard de paiement
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                Date d&apos;échéance : {formatDate(invoice.date_echeance)}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Main Info */}
          <div className="flex flex-col gap-8 lg:col-span-2">
            <section className="flex flex-col gap-3">
              {sectionTitle('Informations de la facture', STATUS_TONE_BAR[statusTone])}
              <ListCard className="p-5">
                <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-xs text-muted-foreground">Date de facture</dt>
                    <dd className="text-sm font-medium text-foreground">{formatDate(invoice.date_facture)}</dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-xs text-muted-foreground">Date d&apos;échéance</dt>
                    <dd className={`text-sm font-medium ${overdue ? STATUS_TONE_TEXT.late : 'text-foreground'}`}>
                      {formatDate(invoice.date_echeance)}
                    </dd>
                  </div>
                  {invoice.status === 'paid' && invoice.paid_at && (
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-xs text-muted-foreground">Payée le</dt>
                      <dd className={`text-sm font-medium ${STATUS_TONE_TEXT.done}`}>{formatDate(invoice.paid_at)}</dd>
                    </div>
                  )}
                  {invoice.supplier_quote && (
                    <div className="flex min-w-0 flex-col gap-0.5 sm:col-span-2">
                      <dt className="text-xs text-muted-foreground">Devis associé</dt>
                      <dd className="text-sm">
                        <button
                          onClick={() => openTab({
                            type: 'supplier-quote',
                            path: `/suppliers/quotes/${invoice.supplier_quote!.id}`,
                            title: invoice.supplier_quote!.reference || 'Devis',
                            entityId: invoice.supplier_quote!.id,
                          }, false)}
                          className={linkClass}
                        >
                          {invoice.supplier_quote.reference || 'Voir le devis'}
                        </button>
                      </dd>
                    </div>
                  )}
                </dl>
              </ListCard>
            </section>

            {/* Amounts */}
            <section className="flex flex-col gap-3">
              {sectionTitle('Montants')}
              {invoice.vat_enabled ? (
                <ListCard className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                  <div className="flex flex-col gap-0.5 p-5">
                    <span className="text-xs text-muted-foreground">Total HT</span>
                    <span className="text-lg font-semibold tabular-nums text-foreground">{formatAmount(invoice.total_ht)}</span>
                  </div>
                  <div className="flex flex-col gap-0.5 p-5">
                    <span className="text-xs text-muted-foreground">TVA</span>
                    <span className="text-lg font-semibold tabular-nums text-foreground">{formatAmount(invoice.total_tva)}</span>
                  </div>
                  <div className="flex flex-col gap-0.5 p-5">
                    <span className="text-xs text-muted-foreground">Total TTC</span>
                    <span className="text-lg font-bold tabular-nums text-foreground">{formatAmount(invoice.total_ttc)}</span>
                  </div>
                </ListCard>
              ) : (
                <ListCard className="flex flex-col gap-0.5 p-5">
                  <span className="text-xs text-muted-foreground">Total</span>
                  <span className="text-lg font-bold tabular-nums text-foreground">{formatAmount(invoice.total_ttc)}</span>
                </ListCard>
              )}
            </section>

            {/* Notes */}
            {invoice.notes && (
              <section className="flex flex-col gap-3">
                {sectionTitle('Notes')}
                <ListCard className="p-5">
                  <p className="whitespace-pre-line text-sm text-foreground">{invoice.notes}</p>
                </ListCard>
              </section>
            )}
          </div>

          {/* Sidebar */}
          <div className="flex flex-col gap-8">
            {/* Supplier Card */}
            <section className="flex flex-col gap-3">
              {sectionTitle('Fournisseur')}
              <ListCard className="p-5">
                {invoice.supplier ? (
                  <div className="flex min-w-0 items-center gap-2.5">
                    <InitialsAvatar name={invoice.supplier.nom} />
                    <button
                      onClick={() => openTab({
                        type: 'supplier',
                        path: `/suppliers/${invoice.supplier!.id}`,
                        title: invoice.supplier!.nom,
                        entityId: invoice.supplier!.id,
                      }, false)}
                      className={`truncate text-sm ${linkClass}`}
                    >
                      {invoice.supplier.nom}
                    </button>
                  </div>
                ) : (
                  <span className="text-sm text-muted-foreground">Non défini</span>
                )}
              </ListCard>
            </section>

            {/* Document */}
            {invoice.document_url && (
              <section className="flex flex-col gap-3">
                {sectionTitle('Document')}
                <ListCard className="p-5">
                  <a
                    href={invoice.document_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center gap-2 text-sm ${linkClass}`}
                  >
                    <svg className="h-5 w-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Voir le document
                  </a>
                </ListCard>
              </section>
            )}

            {/* Actions */}
            {invoice.status === 'pending' && (
              <section className="flex flex-col gap-3">
                {sectionTitle('Actions rapides')}
                <ListCard className="flex flex-col gap-2 p-5">
                  <Button
                    className="w-full"
                    variant="outline"
                    size="sm"
                    onClick={handleCreateExpense}
                  >
                    Créer une dépense
                  </Button>
                  <Button
                    className="w-full"
                    size="sm"
                    onClick={handleMarkPaid}
                  >
                    Marquer comme payée
                  </Button>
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
                    <dd className="text-sm font-medium text-foreground">{formatDate(invoice.created_at)}</dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-xs text-muted-foreground">TVA</dt>
                    <dd className="text-sm font-medium text-foreground">{invoice.vat_enabled ? 'Appliquée' : 'Non appliquée'}</dd>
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
