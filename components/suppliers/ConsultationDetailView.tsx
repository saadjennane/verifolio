'use client';

import { useEffect, useState } from 'react';
import { appConfirm } from '@/lib/ui/dialogs';
import { Button } from '@/components/ui/Button';
import { ListCard } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { formatCurrency } from '@/lib/utils/currency';
import { CONSULTATION_STATUSES, SUPPLIER_QUOTE_STATUSES, STATUS_TONE_CLASSES, STATUS_TONE_TEXT, statusVariants as toVariants, statusLabels as toLabels, type StatusTone } from '@/lib/constants/statuses';

interface Consultation {
  id: string;
  title: string;
  description: string | null;
  status: 'open' | 'closed' | 'cancelled';
  created_at: string;
}

interface SupplierQuote {
  id: string;
  reference: string | null;
  date_devis: string | null;
  date_validite: string | null;
  total_ht: number | null;
  total_tva: number | null;
  total_ttc: number | null;
  status: string;
  is_selected: boolean;
  notes: string | null;
  supplier: {
    id: string;
    nom: string;
  } | null;
}

const statusVariants = toVariants({ ...CONSULTATION_STATUSES, ...SUPPLIER_QUOTE_STATUSES });

const statusLabels = toLabels({ ...CONSULTATION_STATUSES, ...SUPPLIER_QUOTE_STATUSES });

/** Pastille pleine couleur du statut (hors tableau ui/table) */
function StatusPill({ tone, label }: { tone: StatusTone; label: string }) {
  return (
    <span className={`inline-flex h-6 items-center rounded-md px-2 text-[12px] font-medium ${STATUS_TONE_CLASSES[tone]}`}>
      {label}
    </span>
  );
}

const thClass = 'px-4 py-3 text-left text-[13px] font-medium text-muted-foreground';
const labelCellClass = 'px-4 py-3 text-[13px] text-muted-foreground';
const cellClass = 'px-4 py-3 text-sm text-foreground';

export function ConsultationDetailView({ consultationId }: { consultationId: string }) {
  const { openTab, closeTab, updateTabTitle, activeTabId } = useTabsStore();

  const [consultation, setConsultation] = useState<Consultation | null>(null);
  const [quotes, setQuotes] = useState<SupplierQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title: '', description: '' });

  useEffect(() => {
    loadConsultation();
  }, [consultationId]);

  async function loadConsultation() {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/suppliers/consultations/${consultationId}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors du chargement');
      }

      setConsultation(data.data);
      setForm({ title: data.data.title, description: data.data.description || '' });
      if (activeTabId) updateTabTitle(activeTabId, data.data.title);

      // Load quotes for this consultation
      const quotesRes = await fetch(`/api/suppliers/quotes?consultation_id=${consultationId}`);
      if (quotesRes.ok) {
        const quotesData = await quotesRes.json();
        setQuotes(quotesData.data || []);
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
      const res = await fetch(`/api/suppliers/consultations/${consultationId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors de la sauvegarde');
      }

      setConsultation(data.data);
      setEditing(false);
      if (activeTabId) updateTabTitle(activeTabId, data.data.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(status: 'open' | 'closed' | 'cancelled') {
    try {
      const res = await fetch(`/api/suppliers/consultations/${consultationId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur');
      }

      setConsultation(data.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    }
  }

  async function handleSelectQuote(quoteId: string) {
    try {
      const res = await fetch(`/api/suppliers/quotes/${quoteId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_selected: true, status: 'accepted' }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Erreur');
      }

      // Update local state
      setQuotes(quotes.map(q => ({
        ...q,
        is_selected: q.id === quoteId,
        status: q.id === quoteId ? 'accepted' : (q.status === 'pending' ? 'rejected' : q.status),
      })));

      // Close consultation
      handleStatusChange('closed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    }
  }

  async function handleDelete() {
    if (!(await appConfirm('Supprimer cette consultation ?'))) return;

    try {
      const res = await fetch(`/api/suppliers/consultations/${consultationId}`, {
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
    if (!dateString) return '—';
    return new Date(dateString).toLocaleDateString('fr-FR');
  }

  function formatAmount(amount: number | null) {
    if (amount === null || amount === undefined) return '—';
    return formatCurrency(amount, DEFAULT_CURRENCY);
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

  if (error && !consultation) {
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

  if (!consultation) return null;

  const selectedQuote = quotes.find(q => q.is_selected);

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <button
          onClick={() => openTab({ type: 'supplier-consultations', path: '/suppliers/consultations', title: 'Consultations' }, true)}
          className="w-fit text-sm text-muted-foreground hover:text-foreground"
        >
          ← Consultations
        </button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <h1 className="truncate text-2xl font-bold text-foreground">{consultation.title}</h1>
              <StatusPill
                tone={statusVariants[consultation.status] ?? 'draft'}
                label={statusLabels[consultation.status]}
              />
            </div>
            {consultation.description && (
              <p className="text-sm text-muted-foreground">{consultation.description}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {consultation.status === 'open' && (
              <>
                <Button variant="secondary" onClick={() => handleStatusChange('cancelled')}>
                  Annuler
                </Button>
                <Button
                  onClick={() => openTab({
                    type: 'new-supplier-quote',
                    path: `/suppliers/quotes/new?consultation_id=${consultationId}`,
                    title: 'Ajouter un devis',
                  }, true)}
                >
                  Ajouter un devis
                </Button>
              </>
            )}
            {consultation.status === 'closed' && (
              <Button variant="secondary" onClick={() => handleStatusChange('open')}>
                Réouvrir
              </Button>
            )}
            <Button variant="secondary" onClick={handleDelete}>
              Supprimer
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {/* Winner */}
        {selectedQuote && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#00c875]" />
              <h2 className="text-[15px] font-semibold text-foreground">Fournisseur retenu</h2>
            </div>
            <ListCard className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="flex min-w-0 items-center gap-3">
                <svg className={`h-6 w-6 flex-none ${STATUS_TONE_TEXT.done}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="truncate text-lg font-semibold text-foreground">{selectedQuote.supplier?.nom}</p>
                  <p className="text-sm text-muted-foreground">
                    Devis {selectedQuote.reference} • <span className="tabular-nums">{formatAmount(selectedQuote.total_ttc)}</span> TTC
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                onClick={() => openTab({
                  type: 'new-supplier-invoice',
                  path: `/suppliers/invoices/new?quote_id=${selectedQuote.id}`,
                  title: 'Créer facture',
                }, true)}
              >
                Créer la facture
              </Button>
            </ListCard>
          </section>
        )}

        {/* Comparison Table */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#0067d6]" />
            <h2 className="text-[15px] font-semibold text-foreground">Comparatif des devis</h2>
          </div>

          {quotes.length === 0 ? (
            <ListCard className="flex flex-col items-center gap-4 p-8 text-center text-muted-foreground">
              <p>Aucun devis ajouté à cette consultation</p>
              {consultation.status === 'open' && (
                <Button
                  onClick={() => openTab({
                    type: 'new-supplier-quote',
                    path: `/suppliers/quotes/new?consultation_id=${consultationId}`,
                    title: 'Ajouter un devis',
                  }, true)}
                >
                  Ajouter le premier devis
                </Button>
              )}
            </ListCard>
          ) : (
            <ListCard className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className={thClass}>Critère</th>
                    {quotes.map((quote) => (
                      <th key={quote.id} className="min-w-[200px] px-4 py-3 text-left text-sm font-semibold text-foreground">
                        <div className="flex items-center gap-2">
                          {quote.supplier?.nom || 'Fournisseur inconnu'}
                          {quote.is_selected && (
                            <StatusPill tone="done" label="Retenu" />
                          )}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-border">
                    <td className={labelCellClass}>Référence</td>
                    {quotes.map((quote) => (
                      <td key={quote.id} className={cellClass}>{quote.reference || '—'}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-border">
                    <td className={labelCellClass}>Date devis</td>
                    {quotes.map((quote) => (
                      <td key={quote.id} className={`${cellClass} tabular-nums`}>{formatDate(quote.date_devis)}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-border">
                    <td className={labelCellClass}>Validité</td>
                    {quotes.map((quote) => (
                      <td key={quote.id} className={`${cellClass} tabular-nums`}>{formatDate(quote.date_validite)}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-border bg-muted/40">
                    <td className="px-4 py-3 text-[13px] font-medium text-foreground">Total HT</td>
                    {quotes.map((quote) => (
                      <td key={quote.id} className={`${cellClass} font-medium tabular-nums`}>{formatAmount(quote.total_ht)}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-border">
                    <td className={labelCellClass}>TVA</td>
                    {quotes.map((quote) => (
                      <td key={quote.id} className={`${cellClass} tabular-nums`}>{formatAmount(quote.total_tva)}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-border bg-muted/40">
                    <td className={`px-4 py-3 text-[13px] font-semibold ${STATUS_TONE_TEXT.sent}`}>Total TTC</td>
                    {quotes.map((quote) => (
                      <td key={quote.id} className={`px-4 py-3 text-sm font-semibold tabular-nums ${STATUS_TONE_TEXT.sent}`}>{formatAmount(quote.total_ttc)}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-border">
                    <td className={labelCellClass}>Statut</td>
                    {quotes.map((quote) => (
                      <td key={quote.id} className="px-4 py-3">
                        <StatusPill
                          tone={statusVariants[quote.status] ?? 'draft'}
                          label={statusLabels[quote.status] || quote.status}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr className={consultation.status === 'open' ? 'border-b border-border' : undefined}>
                    <td className={labelCellClass}>Notes</td>
                    {quotes.map((quote) => (
                      <td key={quote.id} className={`${cellClass} text-muted-foreground`}>{quote.notes || '—'}</td>
                    ))}
                  </tr>
                  {consultation.status === 'open' && (
                    <tr>
                      <td className={labelCellClass}>Actions</td>
                      {quotes.map((quote) => (
                        <td key={quote.id} className="px-4 py-3">
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openTab({
                                type: 'supplier-quote',
                                path: `/suppliers/quotes/${quote.id}`,
                                title: quote.reference || 'Devis',
                                entityId: quote.id,
                              }, false)}
                            >
                              Voir
                            </Button>
                            {!quote.is_selected && (
                              <Button
                                size="sm"
                                onClick={() => handleSelectQuote(quote.id)}
                              >
                                Sélectionner
                              </Button>
                            )}
                          </div>
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </ListCard>
          )}
        </section>
      </div>
    </div>
  );
}
