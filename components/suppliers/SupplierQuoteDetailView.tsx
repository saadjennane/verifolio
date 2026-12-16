'use client';

import { useEffect, useState } from 'react';
import { appConfirm } from '@/lib/ui/dialogs';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { InitialsAvatar, ListCard, STATUS_TONE_BAR, formatMoney } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { SUPPLIER_QUOTE_STATUSES, statusVariants as toVariants, statusLabels as toLabels } from '@/lib/constants/statuses';

interface SupplierQuote {
  id: string;
  reference: string | null;
  date_devis: string | null;
  date_validite: string | null;
  total_ht: number | null;
  total_tva: number | null;
  total_ttc: number | null;
  vat_enabled: boolean;
  status: string;
  is_selected: boolean;
  notes: string | null;
  document_url: string | null;
  supplier: {
    id: string;
    nom: string;
  } | null;
  consultation: {
    id: string;
    title: string;
  } | null;
  created_at: string;
}

const statusVariants = toVariants(SUPPLIER_QUOTE_STATUSES);

const statusLabels = toLabels(SUPPLIER_QUOTE_STATUSES);

export function SupplierQuoteDetailView({ quoteId }: { quoteId: string }) {
  const { openTab, closeTab, updateTabTitle, activeTabId } = useTabsStore();

  const [quote, setQuote] = useState<SupplierQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadQuote();
  }, [quoteId]);

  async function loadQuote() {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/suppliers/quotes/${quoteId}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors du chargement');
      }

      setQuote(data.data);
      if (activeTabId) updateTabTitle(activeTabId, data.data.reference || 'Devis');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setLoading(false);
    }
  }

  async function handleStatusChange(status: string) {
    try {
      const res = await fetch(`/api/suppliers/quotes/${quoteId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur');
      }

      setQuote(data.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    }
  }

  async function handleDelete() {
    if (!(await appConfirm('Supprimer ce devis ?'))) return;

    try {
      const res = await fetch(`/api/suppliers/quotes/${quoteId}`, {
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

  if (error && !quote) {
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

  if (!quote) return null;

  const statusTone = statusVariants[quote.status] ?? 'draft';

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
          onClick={() => openTab({ type: 'supplier-quotes', path: '/suppliers/quotes', title: 'Devis fournisseurs' }, true)}
          className="w-fit text-sm text-muted-foreground hover:text-foreground"
        >
          ← Devis fournisseurs
        </button>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <InitialsAvatar name={quote.supplier?.nom || quote.reference || 'Devis'} size="lg" />
            <div className="flex min-w-0 flex-col gap-1.5">
              <h1 className="truncate text-2xl font-bold text-foreground">
                {quote.reference || 'Devis fournisseur'}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <Badge variant={statusTone} className="h-6 px-2.5 text-[12px]">
                  {statusLabels[quote.status] || quote.status}
                </Badge>
                {quote.is_selected && (
                  <Badge variant="green" className="h-6 px-2.5 text-[12px]">Retenu</Badge>
                )}
                <span className="truncate">{quote.supplier?.nom || 'Fournisseur inconnu'}</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {quote.status === 'pending' && (
              <>
                <Button variant="outline" onClick={() => handleStatusChange('rejected')}>
                  Refuser
                </Button>
                <Button onClick={() => handleStatusChange('accepted')}>
                  Accepter
                </Button>
              </>
            )}
            {quote.status === 'accepted' && !quote.is_selected && (
              <Button
                onClick={() => openTab({
                  type: 'new-supplier-invoice',
                  path: `/suppliers/invoices/new?quote_id=${quote.id}`,
                  title: 'Créer facture',
                }, true)}
              >
                Créer la facture
              </Button>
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

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Main Info */}
          <div className="flex flex-col gap-8 lg:col-span-2">
            <section className="flex flex-col gap-3">
              {sectionTitle('Informations du devis', STATUS_TONE_BAR[statusTone])}
              <ListCard className="p-5">
                <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-xs text-muted-foreground">Date du devis</dt>
                    <dd className="text-sm font-medium text-foreground">{formatDate(quote.date_devis)}</dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-xs text-muted-foreground">Validité</dt>
                    <dd className="text-sm font-medium text-foreground">{formatDate(quote.date_validite)}</dd>
                  </div>
                  {quote.consultation && (
                    <div className="flex min-w-0 flex-col gap-0.5 sm:col-span-2">
                      <dt className="text-xs text-muted-foreground">Consultation</dt>
                      <dd className="text-sm">
                        <button
                          onClick={() => openTab({
                            type: 'supplier-consultation',
                            path: `/suppliers/consultations/${quote.consultation!.id}`,
                            title: quote.consultation!.title,
                            entityId: quote.consultation!.id,
                          }, false)}
                          className={linkClass}
                        >
                          {quote.consultation.title}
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
              {quote.vat_enabled ? (
                <ListCard className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                  <div className="flex flex-col gap-0.5 p-5">
                    <span className="text-xs text-muted-foreground">Total HT</span>
                    <span className="text-lg font-semibold tabular-nums text-foreground">{formatAmount(quote.total_ht)}</span>
                  </div>
                  <div className="flex flex-col gap-0.5 p-5">
                    <span className="text-xs text-muted-foreground">TVA</span>
                    <span className="text-lg font-semibold tabular-nums text-foreground">{formatAmount(quote.total_tva)}</span>
                  </div>
                  <div className="flex flex-col gap-0.5 p-5">
                    <span className="text-xs text-muted-foreground">Total TTC</span>
                    <span className="text-lg font-bold tabular-nums text-foreground">{formatAmount(quote.total_ttc)}</span>
                  </div>
                </ListCard>
              ) : (
                <ListCard className="flex flex-col gap-0.5 p-5">
                  <span className="text-xs text-muted-foreground">Total</span>
                  <span className="text-lg font-bold tabular-nums text-foreground">{formatAmount(quote.total_ttc)}</span>
                </ListCard>
              )}
            </section>

            {/* Notes */}
            {quote.notes && (
              <section className="flex flex-col gap-3">
                {sectionTitle('Notes')}
                <ListCard className="p-5">
                  <p className="whitespace-pre-line text-sm text-foreground">{quote.notes}</p>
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
                {quote.supplier ? (
                  <div className="flex min-w-0 items-center gap-2.5">
                    <InitialsAvatar name={quote.supplier.nom} />
                    <button
                      onClick={() => openTab({
                        type: 'supplier',
                        path: `/suppliers/${quote.supplier!.id}`,
                        title: quote.supplier!.nom,
                        entityId: quote.supplier!.id,
                      }, false)}
                      className={`truncate text-sm ${linkClass}`}
                    >
                      {quote.supplier.nom}
                    </button>
                  </div>
                ) : (
                  <span className="text-sm text-muted-foreground">Non défini</span>
                )}
              </ListCard>
            </section>

            {/* Document */}
            {quote.document_url && (
              <section className="flex flex-col gap-3">
                {sectionTitle('Document')}
                <ListCard className="p-5">
                  <a
                    href={quote.document_url}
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

            {/* Metadata */}
            <section className="flex flex-col gap-3">
              {sectionTitle('Informations')}
              <ListCard className="p-5">
                <dl className="flex flex-col gap-4">
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-xs text-muted-foreground">Créé le</dt>
                    <dd className="text-sm font-medium text-foreground">{formatDate(quote.created_at)}</dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-xs text-muted-foreground">TVA</dt>
                    <dd className="text-sm font-medium text-foreground">{quote.vat_enabled ? 'Appliquée' : 'Non appliquée'}</dd>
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
