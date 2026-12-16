'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { ListCard, NameAvatar, StatusCell, TitleCell, formatMoney, formatShortDate } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { STATUS_TONE_TEXT, SUPPLIER_INVOICE_STATUSES, statusVariants as toVariants, statusLabels as toLabels } from '@/lib/constants/statuses';

interface SupplierInvoice {
  id: string;
  numero: string | null;
  date_facture: string | null;
  date_echeance: string | null;
  total_ttc: number | null;
  status: string;
  supplier: {
    id: string;
    nom: string;
  } | null;
}

const statusVariants = toVariants(SUPPLIER_INVOICE_STATUSES);

const statusLabels = toLabels(SUPPLIER_INVOICE_STATUSES);

export function SupplierInvoicesListView() {
  const { openTab } = useTabsStore();
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'paid' | 'overdue'>('all');

  useEffect(() => {
    loadInvoices();
  }, []);

  async function loadInvoices() {
    setLoading(true);
    try {
      const res = await fetch('/api/suppliers/invoices');
      if (res.ok) {
        const data = await res.json();
        setInvoices(data.data || []);
      }
    } catch (error) {
      console.error('Error loading invoices:', error);
    } finally {
      setLoading(false);
    }
  }

  function formatAmount(amount: number | null) {
    if (!amount) return '-';
    return formatMoney(amount, getCurrencySymbol(DEFAULT_CURRENCY));
  }

  function isOverdue(invoice: SupplierInvoice): boolean {
    if (invoice.status === 'paid' || !invoice.date_echeance) return false;
    return new Date(invoice.date_echeance) < new Date();
  }

  const filteredInvoices = invoices.filter((invoice) => {
    if (filter === 'all') return true;
    if (filter === 'overdue') return isOverdue(invoice);
    return invoice.status === filter;
  });

  const stats = {
    pending: invoices.filter(i => i.status === 'pending').length,
    overdue: invoices.filter(i => isOverdue(i)).length,
    paid: invoices.filter(i => i.status === 'paid').length,
    totalPending: invoices
      .filter(i => i.status === 'pending')
      .reduce((sum, i) => sum + (i.total_ttc || 0), 0),
  };

  const openNewInvoice = () =>
    openTab({
      type: 'new-supplier-invoice',
      path: '/suppliers/invoices/new',
      title: 'Nouvelle facture',
    }, true);

  const filters: { value: typeof filter; label: string }[] = [
    { value: 'all', label: 'Toutes' },
    { value: 'pending', label: `En attente (${stats.pending})` },
    { value: 'overdue', label: `En retard (${stats.overdue})` },
    { value: 'paid', label: `Payées (${stats.paid})` },
  ];

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Factures fournisseurs</h1>
            <p className="text-sm text-muted-foreground">
              Gérez les factures reçues de vos fournisseurs
            </p>
          </div>
          <Button onClick={openNewInvoice}>
            Ajouter une facture
          </Button>
        </div>

        {/* Stats */}
        <ListCard className="grid grid-cols-2 divide-border md:grid-cols-4 md:divide-x">
          {[
            { label: 'En attente', value: String(stats.pending), className: STATUS_TONE_TEXT.sent },
            { label: 'En retard', value: String(stats.overdue), className: STATUS_TONE_TEXT.late },
            { label: 'Payées', value: String(stats.paid), className: STATUS_TONE_TEXT.done },
            { label: 'Total à payer', value: formatAmount(stats.totalPending), className: 'text-foreground' },
          ].map((item) => (
            <div key={item.label} className="flex flex-col gap-0.5 p-5">
              <span className="text-xs text-muted-foreground">{item.label}</span>
              <span className={`text-lg font-semibold tabular-nums ${item.className}`}>{item.value}</span>
            </div>
          ))}
        </ListCard>

        <div className="flex flex-col gap-3">
          {/* Filters */}
          <div role="group" aria-label="Filtrer" className="inline-flex w-fit flex-wrap rounded-lg border border-border bg-muted p-0.5">
            {filters.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={`h-8 rounded-md px-3 text-[13px] font-medium transition-colors ${
                  filter === f.value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <ListCard>
            {loading ? (
              <div className="p-8 text-center text-muted-foreground">Chargement...</div>
            ) : filteredInvoices.length === 0 ? (
              <div className="flex flex-col items-center gap-4 p-8 text-center">
                <p className="text-muted-foreground">
                  {filter === 'all' ? 'Aucune facture fournisseur' : 'Aucune facture pour ce filtre'}
                </p>
                {filter === 'all' && (
                  <Button onClick={openNewInvoice}>
                    Ajouter la première facture
                  </Button>
                )}
              </div>
            ) : (
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Numéro</TableHead>
                    <TableHead className="w-[26%]">Fournisseur</TableHead>
                    <TableHead className="w-24 text-right">Date</TableHead>
                    <TableHead className="w-28 text-right">Échéance</TableHead>
                    <TableHead className="w-32 text-center">Statut</TableHead>
                    <TableHead className="w-36 text-right">Montant TTC</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredInvoices.map((invoice) => (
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
                      <TableCell><TitleCell title={invoice.numero || '-'} /></TableCell>
                      <TableCell><NameAvatar name={invoice.supplier?.nom} /></TableCell>
                      <TableCell className="text-right text-muted-foreground">{formatShortDate(invoice.date_facture)}</TableCell>
                      <TableCell className="text-right">
                        <span className={isOverdue(invoice) ? `font-medium ${STATUS_TONE_TEXT.late}` : 'text-muted-foreground'}>
                          {formatShortDate(invoice.date_echeance)}
                        </span>
                      </TableCell>
                      <StatusCell
                        tone={isOverdue(invoice) ? 'late' : statusVariants[invoice.status] || 'draft'}
                        label={isOverdue(invoice) ? 'En retard' : statusLabels[invoice.status] || invoice.status}
                      />
                      <TableCell className="text-right tabular-nums">{formatAmount(invoice.total_ttc)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </ListCard>
        </div>
      </div>
    </div>
  );
}
