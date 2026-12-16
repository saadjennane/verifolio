'use client';

import { useState, useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { DocumentPreview } from '@/components/documents/DocumentPreview';
import { DocumentActions } from '@/components/documents/DocumentActions';
import { SendHistory } from '@/components/documents/SendHistory';
import { Badge, Button } from '@/components/ui';
import { InitialsAvatar, ListCard } from '@/components/ui/list-kit';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { QuoteWithClientAndItems, Company } from '@/lib/supabase/types';
import { QUOTE_STATUSES, STATUS_TONE_CLASSES, statusConfig as toConfig, getQuoteDisplayStatus } from '@/lib/constants/statuses';
import { cn } from '@/lib/utils';

type ExtendedQuoteStatus = 'brouillon' | 'envoye' | 'accepted' | 'refused';

interface QuoteDetailTabProps {
  quoteId: string;
}

const statusConfig = toConfig(QUOTE_STATUSES);

const statusOptions: { value: ExtendedQuoteStatus; label: string }[] = [
  { value: 'brouillon', label: 'Brouillon' },
  { value: 'envoye', label: 'Envoyé' },
  { value: 'accepted', label: 'Accepté' },
  { value: 'refused', label: 'Refusé' },
];

export function QuoteDetailTab({ quoteId }: QuoteDetailTabProps) {
  const { openTab, updateTabTitle, closeTab, tabs, activeTabId } = useTabsStore();
  const [quote, setQuote] = useState<QuoteWithClientAndItems | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    async function fetchQuote() {
      const supabase = createClient();

      const { data: quoteData, error } = await supabase
        .from('quotes')
        .select(`
          *,
          client:clients(*),
          items:quote_line_items(*)
        `)
        .eq('id', quoteId)
        .single();

      if (error || !quoteData) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      // Récupérer la company
      const { data: { user } } = await supabase.auth.getUser();
      const { data: companyData } = await supabase
        .from('companies')
        .select('*')
        .eq('user_id', user?.id)
        .single();

      setQuote(quoteData as QuoteWithClientAndItems);
      setCompany(companyData);

      // Mettre à jour le titre de l'onglet
      updateTabTitle(
        useTabsStore.getState().tabs.find(t => t.entityId === quoteId)?.id || '',
        quoteData.numero
      );

      setLoading(false);
    }

    fetchQuote();
  }, [quoteId, updateTabTitle]);

  const handleBackToDocuments = () => {
    openTab({ type: 'documents', path: '/documents', title: 'Documents' }, true);
  };

  const handleEdit = () => {
    openTab(
      {
        type: 'edit-quote',
        path: `/quotes/${quoteId}/edit`,
        title: `Modifier ${quote?.numero}`,
        entityId: quoteId,
      },
      true
    );
  };

  const handleDelete = async () => {
    setDeleting(true);
    const supabase = createClient();

    // Get deal_id before deleting (to redirect back to deal if linked)
    const dealId = (quote as { deal_id?: string })?.deal_id;

    // Soft delete - set deleted_at timestamp (keeps in trash for 30 days)
    const { error } = await supabase
      .from('quotes')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', quoteId);

    if (error) {
      console.error('Error deleting quote:', error);
      setDeleting(false);
      setDeleteDialogOpen(false);
      return;
    }

    // Close current tab and go back to deal (if linked) or documents list
    const currentTab = tabs.find(t => t.id === activeTabId);
    if (currentTab) closeTab(currentTab.id);

    if (dealId) {
      openTab({
        type: 'deal',
        path: `/deals/${dealId}`,
        title: 'Deal',
        entityId: dealId,
      }, true);
    } else {
      openTab({ type: 'documents', path: '/documents', title: 'Documents' }, true);
    }
  };

  const handleStatusChange = async (newStatus: ExtendedQuoteStatus) => {
    if (!quote || quote.status === newStatus) return;

    try {
      const response = await fetch('/api/quotes/bulk', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [quoteId], updates: { status: newStatus } }),
      });

      if (response.ok) {
        // Use type assertion since extended statuses are valid at runtime
        setQuote({ ...quote, status: newStatus as unknown as typeof quote.status });
      }
    } catch (error) {
      console.error('Status change error:', error);
    }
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
            <p className="text-lg text-muted-foreground">Devis non trouvé</p>
            <button
              onClick={handleBackToDocuments}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Retour aux devis
            </button>
          </ListCard>
        </div>
      </div>
    );
  }

  const config = statusConfig[quote ? getQuoteDisplayStatus(quote) : 'brouillon'] || statusConfig.brouillon;

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <button
            onClick={handleBackToDocuments}
            className="w-fit text-sm text-muted-foreground hover:text-foreground"
          >
            ← Retour aux devis
          </button>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <InitialsAvatar name={quote?.client?.nom || quote?.numero || 'Devis'} size="lg" />
              <div className="flex min-w-0 flex-col gap-1.5">
                <h1 className="truncate text-2xl font-bold text-foreground">{quote?.numero}</h1>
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
                              option.value === quote?.status && 'ring-2 ring-inset ring-foreground/40'
                            )}
                          >
                            {option.label}
                            {option.value === quote?.status && <span className="ml-auto text-xs">✓</span>}
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {quote?.client?.nom && <span className="truncate">{quote.client.nom}</span>}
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
                aria-label="Supprimer le devis"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Actions + Send History */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <ListCard className="p-5 lg:col-span-2">
            <DocumentActions
              type="quote"
              id={quoteId}
              status={quote?.status || 'brouillon'}
              clientEmail={quote?.client?.email}
              clientId={quote?.client_id}
              documentTitle={quote?.numero || 'Devis'}
            />
          </ListCard>
          <ListCard className="flex flex-col gap-3 p-5">
            <h2 className="text-[15px] font-semibold text-foreground">Envois</h2>
            <SendHistory resourceType="quote" resourceId={quoteId} />
          </ListCard>
        </div>

        {/* Preview (frozen PDF template: rendered as is) */}
        <DocumentPreview
          type="quote"
          documentId={quoteId}
        />
      </div>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title="Supprimer le devis"
        description={`Le devis ${quote?.numero} sera déplacé dans la corbeille. Vous pourrez le restaurer pendant 30 jours.`}
        confirmLabel="Mettre à la corbeille"
        cancelLabel="Annuler"
        variant="destructive"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}
