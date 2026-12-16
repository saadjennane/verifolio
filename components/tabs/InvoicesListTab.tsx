'use client';

import { useOverdueDelayDays } from '@/lib/hooks/useOverdueDelayDays';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { useRefreshTrigger } from '@/lib/hooks/useRefreshTrigger';
import { Button } from '@/components/ui';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { ListCard, NameAvatar, StatusCell, TitleCell, formatMoney, formatShortDate } from '@/components/ui/list-kit';
import type { InvoiceStatus } from '@/lib/supabase/types';
import { INVOICE_STATUSES, statusConfig as toConfig, getInvoiceDisplayStatus } from '@/lib/constants/statuses';

interface Invoice {
  id: string;
  numero: string;
  status: InvoiceStatus;
  date_emission: string;
  date_echeance: string | null;
  total_ttc: number;
  devise: string;
  client: { nom: string } | null;
}

const statusConfig = toConfig(INVOICE_STATUSES);

export function InvoicesListTab() {
  const overdueDays = useOverdueDelayDays();
  const { openTab } = useTabsStore();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchInvoices = useCallback(async () => {
    const supabase = createClient();

    const { data } = await supabase
      .from('invoices')
      .select(`
        *,
        client:clients(nom),
        payments(amount, payment_type, payment_status)
      `)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (data) {
      setInvoices(data);
    }
    setLoading(false);
  }, []);

  // Charger au montage
  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  // Écouter les triggers de refresh depuis le chat
  useRefreshTrigger('invoices', fetchInvoices);

  const handleInvoiceClick = (e: React.MouseEvent | React.KeyboardEvent, invoice: Invoice) => {
    const permanent = e.ctrlKey || e.metaKey;
    openTab(
      {
        type: 'invoice',
        path: `/invoices/${invoice.id}`,
        title: invoice.numero,
        entityId: invoice.id,
      },
      permanent
    );
  };

  const handleInvoiceDoubleClick = (invoice: Invoice) => {
    openTab(
      {
        type: 'invoice',
        path: `/invoices/${invoice.id}`,
        title: invoice.numero,
        entityId: invoice.id,
      },
      true
    );
  };

  const handleNewInvoice = () => {
    openTab(
      { type: 'new-invoice', path: '/invoices/new', title: 'Nouvelle facture' },
      true
    );
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">Chargement…</div>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Factures</h1>
            <p className="text-sm text-muted-foreground">
              {invoices.length} facture{invoices.length > 1 ? 's' : ''}
            </p>
          </div>
          <Button onClick={handleNewInvoice}>Nouvelle facture</Button>
        </div>

        {/* Liste */}
        {invoices.length > 0 ? (
          <ListCard>
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[22%]">Facture</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead className="w-32 text-center">Statut</TableHead>
                  <TableHead className="w-28 text-right">Émise le</TableHead>
                  <TableHead className="w-28 text-right">Échéance</TableHead>
                  <TableHead className="w-36 text-right">Montant TTC</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((invoice) => {
                  const config = statusConfig[getInvoiceDisplayStatus(invoice, overdueDays)] || statusConfig.brouillon;
                  return (
                    <TableRow
                      key={invoice.id}
                      tabIndex={0}
                      onClick={(e) => handleInvoiceClick(e, invoice)}
                      onDoubleClick={() => handleInvoiceDoubleClick(invoice)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleInvoiceClick(e, invoice);
                        }
                      }}
                      className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                    >
                      <TableCell>
                        <TitleCell title={invoice.numero} />
                      </TableCell>
                      <TableCell>
                        {invoice.client?.nom ? (
                          <NameAvatar name={invoice.client.nom} />
                        ) : (
                          <span className="text-muted-foreground">Client inconnu</span>
                        )}
                      </TableCell>
                      <StatusCell tone={config.variant} label={config.label} />
                      <TableCell className="text-right text-muted-foreground">{formatShortDate(invoice.date_emission)}</TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {invoice.date_echeance && invoice.status !== 'payee' ? formatShortDate(invoice.date_echeance) : '—'}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-foreground">
                        {formatMoney(invoice.total_ttc, invoice.devise)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </ListCard>
        ) : (
          <ListCard className="flex flex-col items-center gap-4 p-8 text-center">
            <p className="text-muted-foreground">Aucune facture pour le moment</p>
            <Button variant="secondary" onClick={handleNewInvoice}>
              Créer votre première facture
            </Button>
          </ListCard>
        )}
      </div>
    </div>
  );
}
