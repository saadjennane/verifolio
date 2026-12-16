'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { ListCard, NameAvatar, StatusCell, TitleCell, formatMoney, formatShortDate } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { SUPPLIER_QUOTE_STATUSES, statusVariants as toVariants, statusLabels as toLabels } from '@/lib/constants/statuses';

interface SupplierQuote {
  id: string;
  reference: string | null;
  date_devis: string | null;
  total_ttc: number | null;
  status: string;
  is_selected: boolean;
  supplier: {
    id: string;
    nom: string;
  } | null;
  consultation: {
    id: string;
    title: string;
  } | null;
}

const statusVariants = toVariants(SUPPLIER_QUOTE_STATUSES);

const statusLabels = toLabels(SUPPLIER_QUOTE_STATUSES);

export function SupplierQuotesListView() {
  const { openTab } = useTabsStore();
  const [quotes, setQuotes] = useState<SupplierQuote[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadQuotes();
  }, []);

  async function loadQuotes() {
    setLoading(true);
    try {
      const res = await fetch('/api/suppliers/quotes');
      if (res.ok) {
        const data = await res.json();
        setQuotes(data.data || []);
      }
    } catch (error) {
      console.error('Error loading quotes:', error);
    } finally {
      setLoading(false);
    }
  }

  function formatAmount(amount: number | null) {
    if (!amount) return '-';
    return formatMoney(amount, getCurrencySymbol(DEFAULT_CURRENCY));
  }

  const openNewQuote = () =>
    openTab({
      type: 'new-supplier-quote',
      path: '/suppliers/quotes/new',
      title: 'Nouveau devis',
    }, true);

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Devis fournisseurs</h1>
            <p className="text-sm text-muted-foreground">
              Tous les devis reçus de vos fournisseurs
            </p>
          </div>
          <Button onClick={openNewQuote}>
            Ajouter un devis
          </Button>
        </div>

        <ListCard>
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement...</div>
          ) : quotes.length === 0 ? (
            <div className="flex flex-col items-center gap-4 p-8 text-center">
              <p className="text-muted-foreground">Aucun devis fournisseur</p>
              <Button onClick={openNewQuote}>
                Ajouter le premier devis
              </Button>
            </div>
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Référence</TableHead>
                  <TableHead className="w-[22%]">Fournisseur</TableHead>
                  <TableHead className="w-[20%]">Consultation</TableHead>
                  <TableHead className="w-24 text-right">Date</TableHead>
                  <TableHead className="w-32 text-center">Statut</TableHead>
                  <TableHead className="w-36 text-right">Montant TTC</TableHead>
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
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-2">
                        <TitleCell title={quote.reference || '-'} />
                        {quote.is_selected && (
                          <Badge variant="green">Retenu</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell><NameAvatar name={quote.supplier?.nom} /></TableCell>
                    <TableCell>
                      {quote.consultation ? (
                        <span className="block truncate text-foreground" title={quote.consultation.title}>
                          {quote.consultation.title}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatShortDate(quote.date_devis)}</TableCell>
                    <StatusCell
                      tone={statusVariants[quote.status] || 'draft'}
                      label={statusLabels[quote.status] || quote.status}
                    />
                    <TableCell className="text-right tabular-nums">{formatAmount(quote.total_ttc)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ListCard>
      </div>
    </div>
  );
}
