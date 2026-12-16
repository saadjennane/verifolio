'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { useRefreshTrigger } from '@/lib/hooks/useRefreshTrigger';
import { Button } from '@/components/ui';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { ListCard, NameAvatar, StatusCell, TitleCell, formatMoney, formatShortDate } from '@/components/ui/list-kit';
import type { QuoteStatus } from '@/lib/supabase/types';
import { QUOTE_STATUSES, statusConfig as toConfig, getQuoteDisplayStatus } from '@/lib/constants/statuses';

interface Quote {
  id: string;
  numero: string;
  status: QuoteStatus;
  date_emission: string;
  total_ttc: number;
  devise: string;
  client: { nom: string } | null;
}

const statusConfig = toConfig(QUOTE_STATUSES);

export function QuotesListTab() {
  const { openTab } = useTabsStore();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchQuotes = useCallback(async () => {
    const supabase = createClient();

    const { data } = await supabase
      .from('quotes')
      .select(`
        *,
        client:clients(nom)
      `)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (data) {
      setQuotes(data);
    }
    setLoading(false);
  }, []);

  // Charger au montage
  useEffect(() => {
    fetchQuotes();
  }, [fetchQuotes]);

  // Écouter les triggers de refresh depuis le chat
  useRefreshTrigger('quotes', fetchQuotes);

  const handleQuoteClick = (e: React.MouseEvent | React.KeyboardEvent, quote: Quote) => {
    const permanent = e.ctrlKey || e.metaKey;
    openTab(
      {
        type: 'quote',
        path: `/quotes/${quote.id}`,
        title: quote.numero,
        entityId: quote.id,
      },
      permanent
    );
  };

  const handleQuoteDoubleClick = (quote: Quote) => {
    openTab(
      {
        type: 'quote',
        path: `/quotes/${quote.id}`,
        title: quote.numero,
        entityId: quote.id,
      },
      true
    );
  };

  const handleNewQuote = () => {
    openTab(
      { type: 'new-quote', path: '/quotes/new', title: 'Nouveau devis' },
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
            <h1 className="text-2xl font-bold text-foreground">Devis</h1>
            <p className="text-sm text-muted-foreground">
              {quotes.length} devis
            </p>
          </div>
          <Button onClick={handleNewQuote}>Nouveau devis</Button>
        </div>

        {/* Liste */}
        {quotes.length > 0 ? (
          <ListCard>
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[24%]">Devis</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead className="w-32 text-center">Statut</TableHead>
                  <TableHead className="w-28 text-right">Émis le</TableHead>
                  <TableHead className="w-36 text-right">Montant TTC</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {quotes.map((quote) => {
                  const config = statusConfig[getQuoteDisplayStatus(quote)] || statusConfig.brouillon;
                  return (
                    <TableRow
                      key={quote.id}
                      tabIndex={0}
                      onClick={(e) => handleQuoteClick(e, quote)}
                      onDoubleClick={() => handleQuoteDoubleClick(quote)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleQuoteClick(e, quote);
                        }
                      }}
                      className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                    >
                      <TableCell>
                        <TitleCell title={quote.numero} />
                      </TableCell>
                      <TableCell>
                        {quote.client?.nom ? (
                          <NameAvatar name={quote.client.nom} />
                        ) : (
                          <span className="text-muted-foreground">Client inconnu</span>
                        )}
                      </TableCell>
                      <StatusCell tone={config.variant} label={config.label} />
                      <TableCell className="text-right text-muted-foreground">{formatShortDate(quote.date_emission)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-foreground">
                        {formatMoney(quote.total_ttc, quote.devise)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </ListCard>
        ) : (
          <ListCard className="flex flex-col items-center gap-4 p-8 text-center">
            <p className="text-muted-foreground">Aucun devis pour le moment</p>
            <Button variant="secondary" onClick={handleNewQuote}>
              Créer votre premier devis
            </Button>
          </ListCard>
        )}
      </div>
    </div>
  );
}
