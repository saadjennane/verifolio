'use client';

import { useOverdueDelayDays } from '@/lib/hooks/useOverdueDelayDays';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import {
  GroupToggle,
  ListCard,
  NameAvatar,
  StatusCell,
  TableGroup,
  TitleCell,
  formatMoney,
  formatShortDate,
  groupByStatus,
  useGroupedView,
} from '@/components/ui/list-kit';
import { netToCollect, toVatWithholdingRate } from '@/lib/invoices/vatWithholding';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { EntitySelectionModal } from '@/components/documents/EntitySelectionModal';
import { useBulkSelection } from '@/lib/hooks/useBulkSelection';
import { BulkActionBar } from '@/components/ui/BulkActionBar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChevronDown, Upload, Building2, Users } from 'lucide-react';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { DOCUMENT_STATUSES, statusVariants as toVariants, statusLabels as toLabels, getQuoteDisplayStatus, getInvoiceDisplayStatus } from '@/lib/constants/statuses';

// ================== TYPES ==================

interface Quote {
  id: string;
  numero: string;
  date_emission: string;
  status: string;
  total_ttc: number;
  client: { nom: string } | null;
  deal_id: string | null;
  service_type?: string | null;
  deal?: { title: string } | null;
}

interface Invoice {
  id: string;
  numero: string;
  date_emission: string;
  status: string;
  total_ttc: number;
  client: { nom: string } | null;
  mission_id: string | null;
  stamped_document_url: string | null;
  service_type?: string | null;
  total_tva?: number;
  vat_withholding_rate?: number;
  mission?: { title: string } | null;
}

interface Proposal {
  id: string;
  title: string;
  created_at: string;
  status: string;
  client: { nom: string } | null;
  service_type?: string | null;
}

interface Brief {
  id: string;
  title: string;
  created_at: string;
  status: string;
  client: { nom: string } | null;
  deal: { title: string } | null;
}

interface DeliveryNote {
  id: string;
  numero: string;
  date_emission: string;
  status: string;
  client: { id: string; nom: string } | null;
  mission: { id: string; title: string } | null;
}

// Supplier document types
interface SupplierQuote {
  id: string;
  reference: string | null;
  date_devis: string | null;
  status: string;
  total_ttc: number | null;
  supplier: { id: string; nom: string } | null;
}

interface SupplierInvoice {
  id: string;
  numero: string | null;
  date_facture: string | null;
  status: string;
  total_ttc: number | null;
  supplier: { id: string; nom: string } | null;
}

interface SupplierDeliveryNote {
  id: string;
  reference: string | null;
  date_reception: string;
  supplier: { id: string; nom: string } | null;
}

interface PurchaseOrder {
  id: string;
  numero: string;
  date_emission: string;
  status: string;
  total_ttc: number | null;
  supplier: { id: string; nom: string } | null;
}

// ================== STATUS CONFIG ==================

const statusVariants = toVariants(DOCUMENT_STATUSES);

const statusLabels = toLabels(DOCUMENT_STATUSES);

// Onglets segmentés (même rendu que les fiches client / contact)
const TAB_LIST = 'h-auto flex-wrap rounded-lg border border-border bg-muted p-0.5';
const TAB_TRIGGER =
  'h-8 flex-none rounded-md px-3 text-[13px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm dark:text-muted-foreground dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-background';

// ================== PROPS ==================

interface DocumentsListTabProps {
  initialTab?: string;
  initialFamily?: 'clients' | 'suppliers';
  /** 'unpaid': sent, partially paid and overdue invoices; 'overdue': overdue only */
  initialInvoiceFilter?: InvoiceFilter;
}

const CLIENT_TABS = ['proposals', 'briefs', 'quotes', 'invoices', 'delivery-notes'] as const;
type InvoiceFilter = 'all' | 'unpaid' | 'overdue';
const UNPAID_INVOICE_STATUSES = ['envoyee', 'en_retard', 'partielle'];

type DocumentFamily = 'clients' | 'suppliers';
type ClientDocumentTab = 'proposals' | 'briefs' | 'quotes' | 'invoices' | 'delivery-notes';
type SupplierDocumentTab = 'supplier-quotes' | 'supplier-invoices' | 'supplier-delivery-notes' | 'purchase-orders';

// ================== COMPONENT ==================

export function DocumentsListTab({ initialTab, initialFamily = 'clients', initialInvoiceFilter = 'all' }: DocumentsListTabProps) {
  const overdueDays = useOverdueDelayDays();
  const [groupedQuotes, setGroupedQuotes] = useGroupedView('quotes-grouped');
  const [groupedInvoices, setGroupedInvoices] = useGroupedView('invoices-grouped');
  const { openTab } = useTabsStore();

  // Family level state
  const [family, setFamily] = useState<DocumentFamily>(initialFamily);

  // Client documents
  const toClientTab = (t?: string): ClientDocumentTab =>
    (CLIENT_TABS as readonly string[]).includes(t || '') ? (t as ClientDocumentTab) : 'quotes';
  const [clientTab, setClientTab] = useState<ClientDocumentTab>(toClientTab(initialTab));
  const [invoiceFilter, setInvoiceFilter] = useState<InvoiceFilter>(initialInvoiceFilter);

  // The same component instance can be reused when another documents tab is activated
  useEffect(() => {
    setClientTab(toClientTab(initialTab));
    setInvoiceFilter(initialInvoiceFilter);
  }, [initialTab, initialInvoiceFilter]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNote[]>([]);

  // Supplier documents
  const [supplierTab, setSupplierTab] = useState<SupplierDocumentTab>('supplier-invoices');
  const [supplierQuotes, setSupplierQuotes] = useState<SupplierQuote[]>([]);
  const [supplierInvoices, setSupplierInvoices] = useState<SupplierInvoice[]>([]);
  const [supplierDeliveryNotes, setSupplierDeliveryNotes] = useState<SupplierDeliveryNote[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);

  const [loading, setLoading] = useState(true);
  const [currency, setCurrency] = useState<string>(DEFAULT_CURRENCY);

  // Modal state
  const [showMissionModal, setShowMissionModal] = useState(false);
  const [showDealModal, setShowDealModal] = useState(false);
  const [showMissionModalForBL, setShowMissionModalForBL] = useState(false);
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [supplierModalType, setSupplierModalType] = useState<'quote' | 'invoice' | 'delivery-note' | 'po'>('invoice');

  // Bulk selection for each document type
  const quotesBulk = useBulkSelection({ items: quotes, getItemId: (q) => q.id });
  const invoicesBulk = useBulkSelection({ items: invoices, getItemId: (i) => i.id });
  const proposalsBulk = useBulkSelection({ items: proposals, getItemId: (p) => p.id });
  const briefsBulk = useBulkSelection({ items: briefs, getItemId: (b) => b.id });
  const deliveryNotesBulk = useBulkSelection({ items: deliveryNotes, getItemId: (d) => d.id });

  // Delete confirmation state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Get current bulk selection based on active tab
  const getCurrentBulk = () => {
    if (family === 'clients') {
      switch (clientTab) {
        case 'quotes': return quotesBulk;
        case 'invoices': return invoicesBulk;
        case 'proposals': return proposalsBulk;
        case 'briefs': return briefsBulk;
        case 'delivery-notes': return deliveryNotesBulk;
      }
    }
    // For supplier docs, no bulk selection for now
    return quotesBulk;
  };

  const currentBulk = getCurrentBulk();

  const handleFamilyChange = (value: string) => {
    setFamily(value as DocumentFamily);
    // Exit selection mode when changing families
    quotesBulk.exitSelectionMode();
    invoicesBulk.exitSelectionMode();
    proposalsBulk.exitSelectionMode();
    briefsBulk.exitSelectionMode();
    deliveryNotesBulk.exitSelectionMode();
  };

  const handleClientTabChange = (value: string) => {
    quotesBulk.exitSelectionMode();
    invoicesBulk.exitSelectionMode();
    proposalsBulk.exitSelectionMode();
    briefsBulk.exitSelectionMode();
    deliveryNotesBulk.exitSelectionMode();
    setClientTab(value as ClientDocumentTab);
  };

  const handleSupplierTabChange = (value: string) => {
    setSupplierTab(value as SupplierDocumentTab);
  };

  useEffect(() => {
    loadDocuments();
    // Fetch currency setting
    fetch('/api/settings/currency')
      .then((res) => res.json())
      .then((response) => {
        if (response.data?.currency) setCurrency(response.data.currency);
      })
      .catch(console.error);
  }, []);

  async function loadDocuments() {
    setLoading(true);
    try {
      const supabase = createClient();

      // Load client documents
      const [quotesRes, invoicesRes, proposalsRes, briefsRes, deliveryNotesRes] = await Promise.all([
        supabase.from('quotes').select('*, client:clients(nom), deal:deals(title)').is('deleted_at', null).order('date_emission', { ascending: false }),
        supabase.from('invoices').select('*, client:clients(nom), mission:missions!invoices_mission_id_fkey(title), mission_invoices(mission_id), payments(amount, payment_type, payment_status)').is('deleted_at', null).order('date_emission', { ascending: false }),
        supabase.from('proposals').select('*, client:clients(nom)').is('deleted_at', null).not('client_id', 'is', null).order('created_at', { ascending: false }),
        supabase.from('briefs').select('*, client:clients(nom), deal:deals(title)').is('deleted_at', null).order('created_at', { ascending: false }),
        supabase.from('delivery_notes').select('*, client:clients(id, nom), mission:missions(id, title)').is('deleted_at', null).order('date_emission', { ascending: false }),
      ]);

      if (!quotesRes.error) setQuotes(quotesRes.data as Quote[] || []);
      if (!invoicesRes.error) {
        const transformedInvoices = (invoicesRes.data || []).map(inv => ({
          ...inv,
          mission_id: inv.mission_invoices?.[0]?.mission_id || null,
        }));
        setInvoices(transformedInvoices as Invoice[]);
      }
      if (!proposalsRes.error) setProposals(proposalsRes.data as Proposal[] || []);
      if (!briefsRes.error) setBriefs(briefsRes.data as Brief[] || []);
      if (!deliveryNotesRes.error) setDeliveryNotes(deliveryNotesRes.data as DeliveryNote[] || []);

      // Load supplier documents
      const [sQuotesRes, sInvoicesRes, sDeliveryNotesRes, poRes] = await Promise.all([
        supabase.from('supplier_quotes').select('*, supplier:clients(id, nom)').is('deleted_at', null).order('created_at', { ascending: false }),
        supabase.from('supplier_invoices').select('*, supplier:clients(id, nom)').is('deleted_at', null).order('created_at', { ascending: false }),
        supabase.from('supplier_delivery_notes').select('*, supplier:clients(id, nom)').is('deleted_at', null).order('date_reception', { ascending: false }),
        supabase.from('purchase_orders').select('*, supplier:clients(id, nom)').is('deleted_at', null).order('date_emission', { ascending: false }),
      ]);

      if (!sQuotesRes.error) setSupplierQuotes(sQuotesRes.data as SupplierQuote[] || []);
      if (!sInvoicesRes.error) setSupplierInvoices(sInvoicesRes.data as SupplierInvoice[] || []);
      if (!sDeliveryNotesRes.error) setSupplierDeliveryNotes(sDeliveryNotesRes.data as SupplierDeliveryNote[] || []);
      if (!poRes.error) setPurchaseOrders(poRes.data as PurchaseOrder[] || []);
    } catch (error) {
      console.error('Error loading documents:', error);
    } finally {
      setLoading(false);
    }
  }

  const formatDate = formatShortDate;

  function formatAmount(amount: number | null | undefined) {
    if (!amount) return '-';
    return formatMoney(amount, getCurrencySymbol(currency));
  }

  // ================== CLIENT DOC HANDLERS ==================

  function handleNewQuote() {
    setShowDealModal(true);
  }

  function handleNewInvoice() {
    setShowMissionModal(true);
  }

  function handleNewDeliveryNote() {
    setShowMissionModalForBL(true);
  }

  function handleDealSelected(dealId: string) {
    openTab({
      type: 'new-quote-for-deal',
      path: `#new-quote-for-deal-${dealId}`,
      title: 'Nouveau Devis',
      entityId: dealId,
    });
  }

  function handleMissionSelected(missionId: string) {
    openTab({
      type: 'new-invoice-for-mission',
      path: `#new-invoice-for-mission-${missionId}`,
      title: 'Nouvelle Facture',
      entityId: missionId,
    });
  }

  function handleMissionSelectedForBL(missionId: string) {
    openTab({
      type: 'new-delivery-note-for-mission',
      path: `#new-delivery-note-for-mission-${missionId}`,
      title: 'Nouveau BL',
      entityId: missionId,
    });
  }

  function handleNewProposal() {
    openTab({
      type: 'new-proposal',
      path: '/proposals/new',
      title: 'Nouvelle Proposition',
    });
  }

  function handleProposalTemplates() {
    openTab({
      type: 'proposal-templates',
      path: '/proposals/templates',
      title: 'Templates propositions',
    });
  }

  function handleNewBrief() {
    openTab({
      type: 'new-brief',
      path: '/briefs/new',
      title: 'Nouveau Brief',
    });
  }

  function handleBriefTemplates() {
    openTab({
      type: 'brief-templates',
      path: '/briefs/templates',
      title: 'Templates briefs',
    });
  }

  // ================== SUPPLIER DOC HANDLERS ==================

  function handleNewPurchaseOrder() {
    setSupplierModalType('po');
    setShowSupplierModal(true);
  }

  function handleImportSupplierInvoice() {
    setSupplierModalType('invoice');
    setShowSupplierModal(true);
  }

  function handleImportSupplierQuote() {
    setSupplierModalType('quote');
    setShowSupplierModal(true);
  }

  function handleImportSupplierDeliveryNote() {
    setSupplierModalType('delivery-note');
    setShowSupplierModal(true);
  }

  function handleSupplierSelected(supplierId: string) {
    if (supplierModalType === 'po') {
      openTab({
        type: 'new-purchase-order',
        path: `#new-purchase-order-${supplierId}`,
        title: 'Nouveau Bon de Commande',
        entityId: supplierId,
      });
    } else if (supplierModalType === 'invoice') {
      openTab({
        type: 'new-supplier-invoice',
        path: `#new-supplier-invoice-${supplierId}`,
        title: 'Nouvelle Facture Fournisseur',
        entityId: supplierId,
      });
    } else if (supplierModalType === 'quote') {
      openTab({
        type: 'new-supplier-quote',
        path: `#new-supplier-quote-${supplierId}`,
        title: 'Nouveau Devis Fournisseur',
        entityId: supplierId,
      });
    } else if (supplierModalType === 'delivery-note') {
      openTab({
        type: 'new-supplier-delivery-note',
        path: `#new-supplier-delivery-note-${supplierId}`,
        title: 'Nouveau BL Fournisseur',
        entityId: supplierId,
      });
    }
    setShowSupplierModal(false);
  }

  // ================== BULK ACTIONS ==================

  async function handleBulkDelete() {
    setIsDeleting(true);
    try {
      const ids = currentBulk.selectedIds;
      const endpoint = family === 'clients' ? clientTab : supplierTab;
      const response = await fetch(`/api/${endpoint}/bulk`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(ids) }),
      });

      if (response.ok) {
        currentBulk.exitSelectionMode();
        loadDocuments();
      }
    } catch (error) {
      console.error('Bulk delete error:', error);
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  }

  async function handleBulkStatusChange(newStatus: string) {
    try {
      const ids = currentBulk.selectedIds;
      const endpoint = family === 'clients' ? clientTab : supplierTab;
      const response = await fetch(`/api/${endpoint}/bulk`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(ids), updates: { status: newStatus } }),
      });

      if (response.ok) {
        currentBulk.exitSelectionMode();
        loadDocuments();
      }
    } catch (error) {
      console.error('Bulk status change error:', error);
    }
  }

  // Change status of a single document
  async function handleSingleStatusChange(
    docType: 'quotes' | 'invoices' | 'proposals' | 'briefs' | 'delivery-notes',
    docId: string,
    newStatus: string
  ) {
    try {
      const response = await fetch(`/api/${docType}/bulk`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [docId], updates: { status: newStatus } }),
      });

      if (response.ok) {
        loadDocuments();
      }
    } catch (error) {
      console.error('Status change error:', error);
    }
  }

  // Get status options based on document type
  function getStatusOptionsForDocType(docType: 'quotes' | 'invoices' | 'proposals' | 'briefs' | 'delivery-notes') {
    switch (docType) {
      case 'quotes':
        return [
          { value: 'brouillon', label: 'Brouillon' },
          { value: 'envoye', label: 'Envoyé' },
          { value: 'accepted', label: 'Accepté' },
          { value: 'refused', label: 'Refusé' },
        ];
      case 'invoices':
        return [
          { value: 'brouillon', label: 'Brouillon' },
          { value: 'envoyee', label: 'Envoyée' },
          { value: 'payee', label: 'Payée' },
          { value: 'annulee', label: 'Annulée' },
        ];
      case 'proposals':
      case 'briefs':
        return [
          { value: 'DRAFT', label: 'Brouillon' },
          { value: 'SENT', label: 'Envoyé' },
          { value: 'RESPONDED', label: 'Répondu' },
        ];
      case 'delivery-notes':
        return [
          { value: 'brouillon', label: 'Brouillon' },
          { value: 'envoye', label: 'Envoyé' },
          { value: 'signe', label: 'Signé' },
        ];
      default:
        return [];
    }
  }

  // Status cell: the whole cell takes the status colour; click to change it
  function renderStatusBadge(
    docType: 'quotes' | 'invoices' | 'proposals' | 'briefs' | 'delivery-notes',
    docId: string,
    currentStatus: string
  ) {
    const options = getStatusOptionsForDocType(docType);
    const label = statusLabels[currentStatus] || currentStatus;
    return (
      <StatusCell tone={statusVariants[currentStatus] || 'draft'} label={label} className="p-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
            <button type="button" className="h-full min-h-[60px] w-full px-2 focus:outline-none hover:opacity-90">
              {label}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent onClick={(e) => e.stopPropagation()}>
            {options.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onClick={() => handleSingleStatusChange(docType, docId, option.value)}
                className={option.value === currentStatus ? 'bg-muted' : ''}
              >
                <Badge variant={statusVariants[option.value] || 'gray'} className="mr-2">
                  {option.label}
                </Badge>
                {option.value === currentStatus && <span className="ml-auto text-xs">✓</span>}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </StatusCell>
    );
  }

  const getStatusOptions = (): { value: string; label: string }[] => {
    if (family === 'clients') {
      switch (clientTab) {
        case 'quotes':
          return [
            { value: 'brouillon', label: 'Brouillon' },
            { value: 'envoye', label: 'Envoyé' },
          ];
        case 'invoices':
          return [
            { value: 'brouillon', label: 'Brouillon' },
            { value: 'envoyee', label: 'Envoyée' },
            { value: 'payee', label: 'Payée' },
            { value: 'annulee', label: 'Annulée' },
          ];
        case 'proposals':
        case 'briefs':
          return [
            { value: 'DRAFT', label: 'Brouillon' },
            { value: 'SENT', label: 'Envoyé' },
          ];
        case 'delivery-notes':
          return [
            { value: 'brouillon', label: 'Brouillon' },
            { value: 'envoye', label: 'Envoyé' },
            { value: 'signe', label: 'Signé' },
          ];
      }
    }
    return [];
  };

  const getDocumentTypeLabel = (): string => {
    if (family === 'clients') {
      switch (clientTab) {
        case 'quotes': return 'devis';
        case 'invoices': return 'factures';
        case 'proposals': return 'propositions';
        case 'briefs': return 'briefs';
        case 'delivery-notes': return 'bons de livraison';
      }
    }
    switch (supplierTab) {
      case 'supplier-quotes': return 'devis fournisseur';
      case 'supplier-invoices': return 'factures fournisseur';
      case 'supplier-delivery-notes': return 'BL fournisseur';
      case 'purchase-orders': return 'bons de commande';
    }
    return 'documents';
  };

  const getBulkActions = () => [
    {
      label: 'Supprimer',
      onClick: () => setShowDeleteConfirm(true),
      variant: 'destructive' as const,
    },
  ];

  // ================== RENDER HELPERS ==================

  const renderEmptyState = (message: string, onAction: () => void, actionLabel: string) => (
    <div className="flex flex-col items-center gap-4 p-8 text-center">
      <p className="text-muted-foreground">{message}</p>
      <Button onClick={onAction}>{actionLabel}</Button>
    </div>
  );

  const renderQuotesTable = (rows: Quote[]) => (
    <Table className="table-fixed">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {quotesBulk.isSelectionMode && <TableHead className="w-10"></TableHead>}
          <TableHead>Devis</TableHead>
          <TableHead className="w-[26%]">Client</TableHead>
          <TableHead className="w-32 text-center">Statut</TableHead>
          <TableHead className="w-36 text-right">Montant TTC</TableHead>
          <TableHead className="w-24 text-right">Date</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((quote) => (
          <TableRow
            key={quote.id}
            onClick={() => {
              if (quotesBulk.isSelectionMode) {
                quotesBulk.toggleItem(quote.id);
              } else {
                openTab({ type: 'quote', path: `/quotes/${quote.id}`, title: quote.numero, entityId: quote.id });
              }
            }}
            className="cursor-pointer"
          >
            {quotesBulk.isSelectionMode && (
              <TableCell onClick={(e) => e.stopPropagation()}>
                <Checkbox checked={quotesBulk.isSelected(quote.id)} onCheckedChange={() => quotesBulk.toggleItem(quote.id)} />
              </TableCell>
            )}
            <TableCell>
              <TitleCell title={quote.numero} service={quote.service_type} subtitle={quote.deal?.title || (quote.deal_id ? undefined : 'Sans deal')} />
            </TableCell>
            <TableCell><NameAvatar name={quote.client?.nom} /></TableCell>
            {renderStatusBadge('quotes', quote.id, getQuoteDisplayStatus(quote))}
            <TableCell className="text-right tabular-nums">{formatAmount(quote.total_ttc)}</TableCell>
            <TableCell className="text-right text-muted-foreground">{formatDate(quote.date_emission)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  const renderInvoicesTable = (rows: Invoice[]) => (
    <Table className="table-fixed">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {invoicesBulk.isSelectionMode && <TableHead className="w-10"></TableHead>}
          <TableHead>Facture</TableHead>
          <TableHead className="w-[26%]">Client</TableHead>
          <TableHead className="w-32 text-center">Statut</TableHead>
          <TableHead className="w-36 text-right">Montant TTC</TableHead>
          <TableHead className="w-24 text-right">Date</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((invoice) => {
          const rate = toVatWithholdingRate(invoice.vat_withholding_rate);
          const subtitle = [
            invoice.mission?.title || (invoice.mission_id ? null : 'Sans mission'),
            rate ? `Retenue TVA ${rate} %` : null,
            invoice.stamped_document_url ? 'Cachetée' : null,
          ].filter(Boolean).join(' · ');
          return (
            <TableRow
              key={invoice.id}
              onClick={() => {
                if (invoicesBulk.isSelectionMode) {
                  invoicesBulk.toggleItem(invoice.id);
                } else {
                  openTab({ type: 'invoice', path: `/invoices/${invoice.id}`, title: invoice.numero, entityId: invoice.id });
                }
              }}
              className="cursor-pointer"
            >
              {invoicesBulk.isSelectionMode && (
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Checkbox checked={invoicesBulk.isSelected(invoice.id)} onCheckedChange={() => invoicesBulk.toggleItem(invoice.id)} />
                </TableCell>
              )}
              <TableCell>
                <TitleCell title={invoice.numero} service={invoice.service_type} subtitle={subtitle || undefined} />
              </TableCell>
              <TableCell><NameAvatar name={invoice.client?.nom} /></TableCell>
              {renderStatusBadge('invoices', invoice.id, getInvoiceDisplayStatus(invoice, overdueDays))}
              <TableCell className="text-right tabular-nums">
                <div className="flex flex-col items-end gap-0.5">
                  <span>{formatAmount(invoice.total_ttc)}</span>
                  {rate > 0 && (
                    <span className="text-xs text-muted-foreground">
                      net {formatAmount(netToCollect(invoice.total_ttc, invoice.total_tva || 0, rate))}
                    </span>
                  )}
                </div>
              </TableCell>
              <TableCell className="text-right text-muted-foreground">{formatDate(invoice.date_emission)}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );

  const unpaidInvoices = invoices.filter((inv) => UNPAID_INVOICE_STATUSES.includes(getInvoiceDisplayStatus(inv, overdueDays)));
  const overdueInvoices = invoices.filter((inv) => getInvoiceDisplayStatus(inv, overdueDays) === 'en_retard');
  const visibleInvoices = invoiceFilter === 'unpaid' ? unpaidInvoices : invoiceFilter === 'overdue' ? overdueInvoices : invoices;

  const renderClientDocuments = () => (
    <Tabs value={clientTab} onValueChange={handleClientTabChange} className="gap-4">
      <TabsList className={TAB_LIST}>
        <TabsTrigger value="proposals" className={TAB_TRIGGER}>Propositions<span className="text-muted-foreground">{proposals.length}</span></TabsTrigger>
        <TabsTrigger value="briefs" className={TAB_TRIGGER}>Briefs<span className="text-muted-foreground">{briefs.length}</span></TabsTrigger>
        <TabsTrigger value="quotes" className={TAB_TRIGGER}>Devis<span className="text-muted-foreground">{quotes.length}</span></TabsTrigger>
        <TabsTrigger value="invoices" className={TAB_TRIGGER}>Factures<span className="text-muted-foreground">{invoices.length}</span></TabsTrigger>
        <TabsTrigger value="delivery-notes" className={TAB_TRIGGER}>Bons de livraison<span className="text-muted-foreground">{deliveryNotes.length}</span></TabsTrigger>
      </TabsList>

      {/* Quotes */}
      <TabsContent value="quotes">
        {loading ? (
          <ListCard className="p-8 text-center text-muted-foreground">Chargement…</ListCard>
        ) : quotes.length === 0 ? (
          <ListCard>{renderEmptyState('Aucun devis', handleNewQuote, 'Créer un devis')}</ListCard>
        ) : (
          <div className="flex flex-col gap-8">
            <div className="flex justify-end"><GroupToggle grouped={groupedQuotes} onChange={setGroupedQuotes} /></div>
            {groupedQuotes ? (
              groupByStatus(quotes, getQuoteDisplayStatus, ['brouillon', 'envoye', 'accepted', 'refused', 'expire']).map((g) => (
                <TableGroup key={g.status || 'other'} label={statusLabels[g.status] || 'Autres'} tone={statusVariants[g.status] || 'draft'} count={g.rows.length}>
                  {renderQuotesTable(g.rows)}
                </TableGroup>
              ))
            ) : (
              <ListCard>{renderQuotesTable(quotes)}</ListCard>
            )}
          </div>
        )}
      </TabsContent>

      {/* Invoices */}
      <TabsContent value="invoices">
        {loading ? (
          <ListCard className="p-8 text-center text-muted-foreground">Chargement…</ListCard>
        ) : invoices.length === 0 ? (
          <ListCard>{renderEmptyState('Aucune facture', handleNewInvoice, 'Créer une facture')}</ListCard>
        ) : (
          <div className="flex flex-col gap-8">
            <div className="flex items-center justify-between gap-3">
              <div role="group" aria-label="Filtre" className="inline-flex rounded-lg border border-border bg-muted p-0.5">
                {([['all', 'Toutes'], ['unpaid', 'Impayées'], ['overdue', 'En retard']] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={invoiceFilter === value}
                    onClick={() => setInvoiceFilter(value)}
                    className={`h-8 rounded-md px-3 text-[13px] font-medium transition-colors ${invoiceFilter === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                  >
                    {label}
                    {value !== 'all' && <span className="ml-1.5 text-muted-foreground">{(value === 'unpaid' ? unpaidInvoices : overdueInvoices).length}</span>}
                  </button>
                ))}
              </div>
              <GroupToggle grouped={groupedInvoices} onChange={setGroupedInvoices} />
            </div>
            {visibleInvoices.length === 0 ? (
              <ListCard className="p-8 text-center text-muted-foreground">{invoiceFilter === 'overdue' ? 'Aucune facture en retard.' : 'Aucune facture impayée.'}</ListCard>
            ) : groupedInvoices ? (
              groupByStatus(visibleInvoices, (inv) => getInvoiceDisplayStatus(inv, overdueDays), ['brouillon', 'envoyee', 'en_retard', 'partielle', 'payee', 'annulee']).map((g) => (
                <TableGroup key={g.status || 'other'} label={statusLabels[g.status] || 'Autres'} tone={statusVariants[g.status] || 'draft'} count={g.rows.length}>
                  {renderInvoicesTable(g.rows)}
                </TableGroup>
              ))
            ) : (
              <ListCard>{renderInvoicesTable(visibleInvoices)}</ListCard>
            )}
          </div>
        )}
      </TabsContent>

      {/* Proposals */}
      <TabsContent value="proposals">
        <div className="mb-4 flex justify-end">
          {!proposalsBulk.isSelectionMode && (
            <Button variant="outline" size="sm" onClick={handleProposalTemplates}>
              Gérer les templates
            </Button>
          )}
        </div>
        <ListCard>
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement…</div>
          ) : proposals.length === 0 ? (
            renderEmptyState('Aucune proposition', handleNewProposal, 'Créer une proposition')
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {proposalsBulk.isSelectionMode && <TableHead className="w-10"></TableHead>}
                  <TableHead>Titre</TableHead>
                  <TableHead className="w-[24%]">Client</TableHead>
                  <TableHead className="w-28 text-right">Date création</TableHead>
                  <TableHead className="w-32 text-center">Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {proposals.map((proposal) => (
                  <TableRow
                    key={proposal.id}
                    onClick={() => {
                      if (proposalsBulk.isSelectionMode) {
                        proposalsBulk.toggleItem(proposal.id);
                      } else {
                        openTab({
                          type: 'proposal',
                          path: `/proposals/${proposal.id}`,
                          title: proposal.title,
                          entityId: proposal.id,
                        });
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {proposalsBulk.isSelectionMode && (
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={proposalsBulk.isSelected(proposal.id)}
                          onCheckedChange={() => proposalsBulk.toggleItem(proposal.id)}
                        />
                      </TableCell>
                    )}
                    <TableCell><TitleCell title={proposal.title} service={proposal.service_type} /></TableCell>
                    <TableCell><NameAvatar name={proposal.client?.nom} /></TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(proposal.created_at)}</TableCell>
                    {renderStatusBadge('proposals', proposal.id, proposal.status)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ListCard>
      </TabsContent>

      {/* Briefs */}
      <TabsContent value="briefs">
        <div className="mb-4 flex justify-end">
          {!briefsBulk.isSelectionMode && (
            <Button variant="outline" size="sm" onClick={handleBriefTemplates}>
              Gérer les templates
            </Button>
          )}
        </div>
        <ListCard>
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement…</div>
          ) : briefs.length === 0 ? (
            renderEmptyState('Aucun brief', handleNewBrief, 'Créer un brief')
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {briefsBulk.isSelectionMode && <TableHead className="w-10"></TableHead>}
                  <TableHead>Titre</TableHead>
                  <TableHead className="w-[24%]">Client</TableHead>
                  <TableHead className="w-[20%]">Deal</TableHead>
                  <TableHead className="w-28 text-right">Date création</TableHead>
                  <TableHead className="w-32 text-center">Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {briefs.map((brief) => (
                  <TableRow
                    key={brief.id}
                    onClick={() => {
                      if (briefsBulk.isSelectionMode) {
                        briefsBulk.toggleItem(brief.id);
                      } else {
                        openTab({
                          type: 'brief',
                          path: `/briefs/${brief.id}`,
                          title: brief.title,
                          entityId: brief.id,
                        });
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {briefsBulk.isSelectionMode && (
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={briefsBulk.isSelected(brief.id)}
                          onCheckedChange={() => briefsBulk.toggleItem(brief.id)}
                        />
                      </TableCell>
                    )}
                    <TableCell><TitleCell title={brief.title} /></TableCell>
                    <TableCell><NameAvatar name={brief.client?.nom} /></TableCell>
                    <TableCell className="truncate text-muted-foreground">{brief.deal?.title || '-'}</TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(brief.created_at)}</TableCell>
                    {renderStatusBadge('briefs', brief.id, brief.status)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ListCard>
      </TabsContent>

      {/* Delivery Notes */}
      <TabsContent value="delivery-notes">
        <ListCard>
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement…</div>
          ) : deliveryNotes.length === 0 ? (
            renderEmptyState('Aucun bon de livraison', handleNewDeliveryNote, 'Créer un bon de livraison')
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {deliveryNotesBulk.isSelectionMode && <TableHead className="w-10"></TableHead>}
                  <TableHead>Numéro</TableHead>
                  <TableHead className="w-[24%]">Client</TableHead>
                  <TableHead className="w-[22%]">Mission</TableHead>
                  <TableHead className="w-24 text-right">Date</TableHead>
                  <TableHead className="w-32 text-center">Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deliveryNotes.map((dn) => (
                  <TableRow
                    key={dn.id}
                    onClick={() => {
                      if (deliveryNotesBulk.isSelectionMode) {
                        deliveryNotesBulk.toggleItem(dn.id);
                      } else {
                        openTab({
                          type: 'delivery-note',
                          path: `/delivery-notes/${dn.id}`,
                          title: dn.numero,
                          entityId: dn.id,
                        });
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {deliveryNotesBulk.isSelectionMode && (
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={deliveryNotesBulk.isSelected(dn.id)}
                          onCheckedChange={() => deliveryNotesBulk.toggleItem(dn.id)}
                        />
                      </TableCell>
                    )}
                    <TableCell><TitleCell title={dn.numero} /></TableCell>
                    <TableCell><NameAvatar name={dn.client?.nom} /></TableCell>
                    <TableCell className="truncate text-muted-foreground">{dn.mission?.title || '-'}</TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(dn.date_emission)}</TableCell>
                    {renderStatusBadge('delivery-notes', dn.id, dn.status)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ListCard>
      </TabsContent>
    </Tabs>
  );

  const renderSupplierDocuments = () => (
    <Tabs value={supplierTab} onValueChange={handleSupplierTabChange} className="gap-4">
      <TabsList className={TAB_LIST}>
        <TabsTrigger value="supplier-invoices" className={TAB_TRIGGER}>Factures reçues<span className="text-muted-foreground">{supplierInvoices.length}</span></TabsTrigger>
        <TabsTrigger value="supplier-quotes" className={TAB_TRIGGER}>Devis reçus<span className="text-muted-foreground">{supplierQuotes.length}</span></TabsTrigger>
        <TabsTrigger value="supplier-delivery-notes" className={TAB_TRIGGER}>BL reçus<span className="text-muted-foreground">{supplierDeliveryNotes.length}</span></TabsTrigger>
        <TabsTrigger value="purchase-orders" className={TAB_TRIGGER}>Bons de commande<span className="text-muted-foreground">{purchaseOrders.length}</span></TabsTrigger>
      </TabsList>

      {/* Supplier Invoices */}
      <TabsContent value="supplier-invoices">
        <ListCard>
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement…</div>
          ) : supplierInvoices.length === 0 ? (
            renderEmptyState('Aucune facture fournisseur', handleImportSupplierInvoice, 'Importer une facture')
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Numéro</TableHead>
                  <TableHead className="w-[26%]">Fournisseur</TableHead>
                  <TableHead className="w-24 text-right">Date</TableHead>
                  <TableHead className="w-32 text-center">Statut</TableHead>
                  <TableHead className="w-36 text-right">Montant TTC</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {supplierInvoices.map((inv) => (
                  <TableRow
                    key={inv.id}
                    onClick={() => {
                      openTab({
                        type: 'supplier-invoice',
                        path: `/suppliers/invoices/${inv.id}`,
                        title: inv.numero || 'Facture fournisseur',
                        entityId: inv.id,
                      });
                    }}
                    className="cursor-pointer"
                  >
                    <TableCell><TitleCell title={inv.numero || '-'} /></TableCell>
                    <TableCell><NameAvatar name={inv.supplier?.nom} /></TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(inv.date_facture)}</TableCell>
                    <StatusCell tone={statusVariants[inv.status] || 'draft'} label={statusLabels[inv.status] || inv.status} />
                    <TableCell className="text-right tabular-nums">{formatAmount(inv.total_ttc)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ListCard>
      </TabsContent>

      {/* Supplier Quotes */}
      <TabsContent value="supplier-quotes">
        <ListCard>
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement…</div>
          ) : supplierQuotes.length === 0 ? (
            renderEmptyState('Aucun devis fournisseur', handleImportSupplierQuote, 'Importer un devis')
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Référence</TableHead>
                  <TableHead className="w-[26%]">Fournisseur</TableHead>
                  <TableHead className="w-24 text-right">Date</TableHead>
                  <TableHead className="w-32 text-center">Statut</TableHead>
                  <TableHead className="w-36 text-right">Montant TTC</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {supplierQuotes.map((quote) => (
                  <TableRow
                    key={quote.id}
                    onClick={() => {
                      openTab({
                        type: 'supplier-quote',
                        path: `/suppliers/quotes/${quote.id}`,
                        title: quote.reference || 'Devis fournisseur',
                        entityId: quote.id,
                      });
                    }}
                    className="cursor-pointer"
                  >
                    <TableCell><TitleCell title={quote.reference || '-'} /></TableCell>
                    <TableCell><NameAvatar name={quote.supplier?.nom} /></TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(quote.date_devis)}</TableCell>
                    <StatusCell tone={statusVariants[quote.status] || 'draft'} label={statusLabels[quote.status] || quote.status} />
                    <TableCell className="text-right tabular-nums">{formatAmount(quote.total_ttc)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ListCard>
      </TabsContent>

      {/* Supplier Delivery Notes */}
      <TabsContent value="supplier-delivery-notes">
        <ListCard>
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement…</div>
          ) : supplierDeliveryNotes.length === 0 ? (
            renderEmptyState('Aucun BL fournisseur', handleImportSupplierDeliveryNote, 'Importer un BL')
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Référence</TableHead>
                  <TableHead className="w-[26%]">Fournisseur</TableHead>
                  <TableHead className="w-32 text-right">Date réception</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {supplierDeliveryNotes.map((dn) => (
                  <TableRow
                    key={dn.id}
                    onClick={() => {
                      openTab({
                        type: 'supplier-delivery-note',
                        path: `/suppliers/delivery-notes/${dn.id}`,
                        title: dn.reference || 'BL fournisseur',
                        entityId: dn.id,
                      });
                    }}
                    className="cursor-pointer"
                  >
                    <TableCell><TitleCell title={dn.reference || '-'} /></TableCell>
                    <TableCell><NameAvatar name={dn.supplier?.nom} /></TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(dn.date_reception)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ListCard>
      </TabsContent>

      {/* Purchase Orders */}
      <TabsContent value="purchase-orders">
        <ListCard>
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement…</div>
          ) : purchaseOrders.length === 0 ? (
            renderEmptyState('Aucun bon de commande', handleNewPurchaseOrder, 'Créer un bon de commande')
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Numéro</TableHead>
                  <TableHead className="w-[26%]">Fournisseur</TableHead>
                  <TableHead className="w-24 text-right">Date</TableHead>
                  <TableHead className="w-32 text-center">Statut</TableHead>
                  <TableHead className="w-36 text-right">Montant TTC</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {purchaseOrders.map((po) => (
                  <TableRow
                    key={po.id}
                    onClick={() => {
                      openTab({
                        type: 'purchase-order',
                        path: `/purchase-orders/${po.id}`,
                        title: po.numero,
                        entityId: po.id,
                      });
                    }}
                    className="cursor-pointer"
                  >
                    <TableCell><TitleCell title={po.numero} /></TableCell>
                    <TableCell><NameAvatar name={po.supplier?.nom} /></TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(po.date_emission)}</TableCell>
                    <StatusCell tone={statusVariants[po.status] || 'draft'} label={statusLabels[po.status] || po.status} />
                    <TableCell className="text-right tabular-nums">{formatAmount(po.total_ttc)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ListCard>
      </TabsContent>
    </Tabs>
  );

  // ================== MAIN RENDER ==================

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Documents</h1>
            <p className="text-sm text-muted-foreground">
              {family === 'clients' ? 'Documents clients' : 'Documents fournisseurs'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {family === 'clients' && !currentBulk.isSelectionMode && (
              <>
                {clientTab === 'quotes' && (
                  <Button onClick={handleNewQuote}>Nouveau Devis</Button>
                )}
                {clientTab === 'invoices' && (
                  <Button onClick={handleNewInvoice}>Nouvelle Facture</Button>
                )}
                {clientTab === 'proposals' && (
                  <Button onClick={handleNewProposal}>Nouvelle Proposition</Button>
                )}
                {clientTab === 'briefs' && (
                  <Button onClick={handleNewBrief}>Nouveau Brief</Button>
                )}
                {clientTab === 'delivery-notes' && (
                  <Button onClick={handleNewDeliveryNote}>Nouveau BL</Button>
                )}
              </>
            )}
            {family === 'suppliers' && (
              <>
                <Button variant="outline" onClick={() => openTab({ type: 'supplier-consultations', path: '/suppliers/consultations', title: 'Consultations' }, true)}>
                  Consultations
                </Button>
                <Button variant="outline" onClick={() => openTab({ type: 'expenses', path: '/expenses', title: 'Dépenses' }, true)}>
                  Dépenses
                </Button>
                {supplierTab === 'supplier-invoices' && (
                  <Button onClick={handleImportSupplierInvoice}>
                    <Upload className="h-4 w-4" />
                    Importer
                  </Button>
                )}
                {supplierTab === 'supplier-quotes' && (
                  <Button onClick={handleImportSupplierQuote}>
                    <Upload className="h-4 w-4" />
                    Importer
                  </Button>
                )}
                {supplierTab === 'supplier-delivery-notes' && (
                  <Button onClick={handleImportSupplierDeliveryNote}>
                    <Upload className="h-4 w-4" />
                    Importer
                  </Button>
                )}
                {supplierTab === 'purchase-orders' && (
                  <Button onClick={handleNewPurchaseOrder}>
                    Nouveau Bon de Commande
                  </Button>
                )}
              </>
            )}
            {family === 'clients' && (
              <Button
                variant={currentBulk.isSelectionMode ? 'ghost' : 'outline'}
                onClick={currentBulk.isSelectionMode ? currentBulk.exitSelectionMode : currentBulk.enterSelectionMode}
              >
                {currentBulk.isSelectionMode ? 'Annuler' : 'Modifier'}
              </Button>
            )}
          </div>
        </div>

        {/* Family Tabs */}
        <Tabs value={family} onValueChange={handleFamilyChange} className="gap-4">
          <TabsList className={TAB_LIST}>
            <TabsTrigger value="clients" className={TAB_TRIGGER}>
              <Users className="h-4 w-4" aria-hidden="true" />
              Clients
            </TabsTrigger>
            <TabsTrigger value="suppliers" className={TAB_TRIGGER}>
              <Building2 className="h-4 w-4" aria-hidden="true" />
              Fournisseurs
            </TabsTrigger>
          </TabsList>

          <TabsContent value="clients">
            {renderClientDocuments()}
          </TabsContent>

          <TabsContent value="suppliers">
            {renderSupplierDocuments()}
          </TabsContent>
        </Tabs>
      </div>

      {/* Bulk Action Bar */}
      {family === 'clients' && currentBulk.hasSelection && (
        <BulkActionBar
          selectedCount={currentBulk.selectedCount}
          totalCount={currentBulk.totalCount}
          onSelectAll={currentBulk.selectAll}
          onDeselectAll={currentBulk.deselectAll}
          actions={getBulkActions()}
          onExit={currentBulk.exitSelectionMode}
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                Changer statut <ChevronDown className="ml-1 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {getStatusOptions().map((option) => (
                <DropdownMenuItem key={option.value} onClick={() => handleBulkStatusChange(option.value)}>
                  {option.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </BulkActionBar>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title={`Supprimer les ${getDocumentTypeLabel()}`}
        description={`${currentBulk.selectedCount} ${getDocumentTypeLabel()} seront supprimés. Cette action est réversible.`}
        confirmLabel="Supprimer"
        variant="destructive"
        loading={isDeleting}
        onConfirm={handleBulkDelete}
      />

      {/* Mission Selection Modal for Invoice */}
      <EntitySelectionModal
        isOpen={showMissionModal}
        onClose={() => setShowMissionModal(false)}
        entityType="mission"
        onSelect={handleMissionSelected}
      />

      {/* Deal Selection Modal for Quote */}
      <EntitySelectionModal
        isOpen={showDealModal}
        onClose={() => setShowDealModal(false)}
        entityType="deal"
        onSelect={handleDealSelected}
      />

      {/* Mission Selection Modal for Delivery Note */}
      <EntitySelectionModal
        isOpen={showMissionModalForBL}
        onClose={() => setShowMissionModalForBL(false)}
        entityType="mission"
        onSelect={handleMissionSelectedForBL}
      />

      {/* Supplier Selection Modal */}
      <EntitySelectionModal
        isOpen={showSupplierModal}
        onClose={() => setShowSupplierModal(false)}
        entityType="supplier"
        onSelect={handleSupplierSelected}
      />
    </div>
  );
}
