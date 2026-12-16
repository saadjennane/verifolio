'use client';

import { useState, useEffect, useCallback } from 'react';
import { Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { DocumentPreview } from '@/components/documents/DocumentPreview';
import { DocumentActions } from '@/components/documents/DocumentActions';
import { SendHistory } from '@/components/documents/SendHistory';
import { StampedDocumentUploader } from '@/components/invoices/StampedDocumentUploader';
import { Badge, Button } from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { formatCurrency } from '@/lib/utils/currency';
import { InitialsAvatar, ListCard } from '@/components/ui/list-kit';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { InvoiceStatus, InvoiceWithClientAndItems, Company } from '@/lib/supabase/types';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { netToCollect, toVatWithholdingRate, vatWithholdingAmount, VAT_WITHHOLDING_LABEL } from '@/lib/invoices/vatWithholding';
import { INVOICE_STATUSES, STATUS_TONE_CLASSES, STATUS_TONE_TEXT, statusConfig as toConfig, getInvoiceDisplayStatus } from '@/lib/constants/statuses';
import { cn } from '@/lib/utils';
import { normalizeDelayDays } from '@/lib/invoices/overdue';
import { PaymentsManager } from '@/components/payments/PaymentsManager';

interface InvoiceDetailTabProps {
  invoiceId: string;
}

const statusConfig = toConfig(INVOICE_STATUSES);

const statusOptions: { value: InvoiceStatus; label: string }[] = [
  { value: 'brouillon', label: 'Brouillon' },
  { value: 'envoyee', label: 'Envoyée' },
  { value: 'payee', label: 'Payée' },
  { value: 'annulee', label: 'Annulée' },
];

interface PaymentSummary {
  total_ttc: number;
  total_paid: number;
  remaining: number;
  payment_status: string;
}

export function InvoiceDetailTab({ invoiceId }: InvoiceDetailTabProps) {
  const { openTab, updateTabTitle, closeTab, tabs, activeTabId } = useTabsStore();
  const [invoice, setInvoice] = useState<InvoiceWithClientAndItems | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [paymentSummary, setPaymentSummary] = useState<PaymentSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchPaymentSummary = useCallback(async () => {
    try {
      const res = await fetch(`/api/invoices/${invoiceId}/payments`);
      if (res.ok) {
        const json = await res.json();
        setPaymentSummary(json.data.summary);
      }
    } catch (err) {
      console.error('Error fetching payment summary:', err);
    }
  }, [invoiceId]);

  useEffect(() => {
    async function fetchInvoice() {
      const supabase = createClient();

      const { data: invoiceData, error } = await supabase
        .from('invoices')
        .select(`
          *,
          client:clients(*),
          items:invoice_line_items(*),
          payments(amount, payment_type, payment_status)
        `)
        .eq('id', invoiceId)
        .single();

      if (error || !invoiceData) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      // Recuperer la company
      const { data: { user } } = await supabase.auth.getUser();
      const { data: companyData } = await supabase
        .from('companies')
        .select('*')
        .eq('user_id', user?.id)
        .single();

      setInvoice(invoiceData as InvoiceWithClientAndItems);
      setCompany(companyData);

      // Mettre a jour le titre de l'onglet
      updateTabTitle(
        useTabsStore.getState().tabs.find(t => t.entityId === invoiceId)?.id || '',
        invoiceData.numero
      );

      setLoading(false);
    }

    fetchInvoice();
    fetchPaymentSummary();
  }, [invoiceId, updateTabTitle, fetchPaymentSummary]);

  const handleBackToDocuments = () => {
    openTab({ type: 'documents', path: '/documents', title: 'Documents' }, true);
  };

  const handleEdit = () => {
    openTab(
      {
        type: 'edit-invoice',
        path: `/invoices/${invoiceId}/edit`,
        title: `Modifier ${invoice?.numero}`,
        entityId: invoiceId,
      },
      true
    );
  };

  const handleDelete = async () => {
    setDeleting(true);
    const supabase = createClient();

    // Soft delete - set deleted_at timestamp (keeps in trash for 30 days)
    const { error } = await supabase
      .from('invoices')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', invoiceId);

    if (error) {
      console.error('Error deleting invoice:', error);
      setDeleting(false);
      setDeleteDialogOpen(false);
      return;
    }

    // Close current tab and go back to documents list
    const currentTab = tabs.find(t => t.id === activeTabId);
    if (currentTab) closeTab(currentTab.id);
    openTab({ type: 'documents', path: '/documents', title: 'Documents' }, true);
  };

  const handleStatusChange = async (newStatus: InvoiceStatus) => {
    if (!invoice || invoice.status === newStatus) return;

    try {
      const response = await fetch('/api/invoices/bulk', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [invoiceId], updates: { status: newStatus } }),
      });

      if (response.ok) {
        setInvoice({ ...invoice, status: newStatus });
        // Marking as paid records the remaining amount as a payment
        if (newStatus === 'payee') handlePaymentAdded();
      }
    } catch (error) {
      console.error('Status change error:', error);
    }
  };

  const handlePaymentAdded = () => {
    // Refresh payment summary
    fetchPaymentSummary();
    // Refresh invoice to get updated status
    const supabase = createClient();
    supabase
      .from('invoices')
      .select('status')
      .eq('id', invoiceId)
      .single()
      .then(({ data }) => {
        if (data && invoice) {
          setInvoice({ ...invoice, status: data.status });
        }
      });
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">Chargement…</div>
    );
  }

  if (notFound) {
    return (
      <div className="h-full overflow-auto">
        <div className="mx-auto max-w-5xl px-8 py-8">
          <ListCard className="flex flex-col items-center gap-4 p-8 text-center">
            <p className="text-lg text-muted-foreground">Facture non trouvée</p>
            <button
              onClick={handleBackToDocuments}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Retour aux factures
            </button>
          </ListCard>
        </div>
      </div>
    );
  }

  const config = statusConfig[invoice ? getInvoiceDisplayStatus(invoice, normalizeDelayDays(company?.overdue_after_days)) : 'brouillon'] || statusConfig.brouillon;
  const currency = company?.default_currency || DEFAULT_CURRENCY;
  const withholdingRate = toVatWithholdingRate(invoice?.vat_withholding_rate);
  const withheld = vatWithholdingAmount(invoice?.total_tva || 0, withholdingRate);
  const amountDue = netToCollect(invoice?.total_ttc || 0, invoice?.total_tva || 0, withholdingRate);
  const remaining = paymentSummary?.remaining ?? amountDue;
  const totalPaid = paymentSummary?.total_paid ?? 0;

  const sectionTitle = (label: string, bar?: string) => (
    <div className="flex flex-wrap items-center gap-3">
      {bar && <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />}
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
    </div>
  );

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <button
            onClick={handleBackToDocuments}
            className="w-fit text-sm text-muted-foreground hover:text-foreground"
          >
            ← Retour aux factures
          </button>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <InitialsAvatar name={invoice?.client?.nom || invoice?.numero || 'Facture'} size="lg" />
              <div className="flex min-w-0 flex-col gap-1.5">
                <h1 className="truncate text-2xl font-bold text-foreground">{invoice?.numero}</h1>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" title="Changer le statut">
                        <Badge
                          variant={config.variant}
                          className="h-6 cursor-pointer px-2.5 text-[12px] transition hover:brightness-110"
                        >
                          {config.label}
                        </Badge>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-48 p-1">
                      {statusOptions.map((option) => {
                        const optionConfig = statusConfig[option.value];
                        return (
                          <DropdownMenuItem
                            key={option.value}
                            onClick={() => handleStatusChange(option.value)}
                            className={cn(
                              'my-0.5 rounded text-[13px] font-medium',
                              STATUS_TONE_CLASSES[optionConfig.variant],
                              option.value === invoice?.status && 'ring-2 ring-inset ring-foreground/40'
                            )}
                          >
                            {option.label}
                            {option.value === invoice?.status && <span className="ml-auto text-xs">✓</span>}
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {invoice?.stamped_document_url && (
                    <Badge variant="green" className="h-6 px-2.5 text-[12px]">Cachetée</Badge>
                  )}
                  {invoice?.client?.nom && <span className="truncate">{invoice.client.nom}</span>}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={handleEdit}>
                Modifier
              </Button>
              <Button
                variant="ghost"
                onClick={() => setDeleteDialogOpen(true)}
                aria-label="Supprimer la facture"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Payment Summary Card */}
        <ListCard className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="flex flex-col gap-0.5 p-5">
            <span className="text-xs text-muted-foreground">Total TTC</span>
            <span className="text-lg font-semibold tabular-nums text-foreground">
              {formatCurrency(invoice?.total_ttc || 0, currency)}
            </span>
            {withholdingRate > 0 && (
              <span className="text-xs text-muted-foreground">
                Retenue TVA {withholdingRate} % : − {formatCurrency(withheld, currency)}
                <br />
                Net à percevoir : <span className="font-medium text-foreground">{formatCurrency(amountDue, currency)}</span>
              </span>
            )}
          </div>
          <div className="flex flex-col gap-0.5 p-5">
            <span className="text-xs text-muted-foreground">Encaissé</span>
            <span className={`text-lg font-semibold tabular-nums ${STATUS_TONE_TEXT.done}`}>
              {formatCurrency(totalPaid, currency)}
            </span>
          </div>
          <div className="flex flex-col gap-0.5 p-5">
            <span className="text-xs text-muted-foreground">Restant dû</span>
            <span className={`text-xl font-bold tabular-nums ${remaining > 0 ? STATUS_TONE_TEXT.progress : STATUS_TONE_TEXT.done}`}>
              {formatCurrency(remaining, currency)}
            </span>
          </div>
        </ListCard>

        {/* Paiements enregistrés : modification et suppression */}
        <section className="flex flex-col gap-3">
          {sectionTitle('Paiements', 'bg-[#00c875]')}
          <PaymentsManager
            filters={[{ invoice_id: invoiceId }]}
            currency={currency}
            onChanged={fetchPaymentSummary}
            reloadKey={paymentSummary?.total_paid}
          />
        </section>

        {/* Stamped Document Section */}
        <section className="flex flex-col gap-3">
          {sectionTitle('Facture cachetée')}
          <ListCard className="p-5">
            <StampedDocumentUploader
              invoiceId={invoiceId}
              stampedDocumentUrl={invoice?.stamped_document_url || null}
              onUploadComplete={() => {
                // Refresh invoice data
                const supabase = createClient();
                supabase
                  .from('invoices')
                  .select('stamped_document_url')
                  .eq('id', invoiceId)
                  .single()
                  .then(({ data }) => {
                    if (data && invoice) {
                      setInvoice({ ...invoice, stamped_document_url: data.stamped_document_url });
                    }
                  });
              }}
            />
          </ListCard>
        </section>

        {/* VAT withholding certificate (client keeps the VAT and pays it to the DGI) */}
        {withholdingRate > 0 && (
          <section className="flex flex-col gap-3">
            {sectionTitle(`${VAT_WITHHOLDING_LABEL} (${withholdingRate} %)`, 'bg-[#fdab3d]')}
            <ListCard className="flex flex-col gap-3 p-5">
              <p className="text-sm text-muted-foreground">
                Le client verse {formatCurrency(withheld, currency)} de TVA à la DGI. Son attestation de retenue
                permet de déduire ce montant de votre déclaration de TVA.
              </p>
              <StampedDocumentUploader
                kind="vat-certificate"
                invoiceId={invoiceId}
                stampedDocumentUrl={invoice?.vat_withholding_certificate_url || null}
                onUploadComplete={() => {
                  createClient()
                    .from('invoices')
                    .select('vat_withholding_certificate_url')
                    .eq('id', invoiceId)
                    .single()
                    .then(({ data }) => {
                      if (data && invoice) {
                        setInvoice({ ...invoice, vat_withholding_certificate_url: data.vat_withholding_certificate_url });
                      }
                    });
                }}
              />
            </ListCard>
          </section>
        )}

        {/* Actions + Send History */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <ListCard className="p-5 lg:col-span-2">
            <DocumentActions
              type="invoice"
              id={invoiceId}
              status={invoice?.status || 'brouillon'}
              clientEmail={invoice?.client?.email}
              clientId={invoice?.client_id}
              documentTitle={invoice?.numero || 'Facture'}
              remainingAmount={remaining}
              currency={currency}
              onPaymentAdded={handlePaymentAdded}
            />
          </ListCard>
          <ListCard className="flex flex-col gap-3 p-5">
            <h2 className="text-[15px] font-semibold text-foreground">Envois</h2>
            <SendHistory resourceType="invoice" resourceId={invoiceId} />
          </ListCard>
        </div>

        {/* Preview (frozen PDF template: rendered as is) */}
        <DocumentPreview
          type="invoice"
          documentId={invoiceId}
        />
      </div>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title="Supprimer la facture"
        description={`La facture ${invoice?.numero} sera deplacee dans la corbeille. Vous pourrez la restaurer pendant 30 jours.`}
        confirmLabel="Mettre a la corbeille"
        cancelLabel="Annuler"
        variant="destructive"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}
