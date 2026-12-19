'use client';

import type { MissionFinancials } from '@/lib/missions/financials';
import { useEffect, useState, type ReactNode } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { InitialsAvatar, ListCard, StatusCell, STATUS_TONE_BAR, TitleCell } from '@/components/ui/list-kit';
import { BadgeSelector } from '@/components/ui/BadgeSelector';
import { TagColorPicker } from '@/components/ui/TagColorPicker';
import { MissionContactsEditor } from '@/components/missions/MissionContactsEditor';
import { AdminChecklist, type ChecklistItem } from '@/components/ui/AdminChecklist';
import { EntityTasksSection } from '@/components/tasks/EntityTasksSection';
import { EntityEmailsSection } from '@/components/inbox/EntityEmailsSection';
import { EntityAppointmentsSection } from '@/components/calendar/EntityAppointmentsSection';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { getCurrencySymbol, formatAmount as formatNumber } from '@/lib/utils/currency';
import { notify } from '@/lib/ui/dialogs';
import { changeMissionStatus } from '@/lib/missions/status-flow';
import { PaymentsManager } from '@/components/payments/PaymentsManager';
import { MissionVerifolioSection } from '@/components/missions/MissionVerifolioSection';
import { BriefSection } from '@/components/performance/BriefSection';
import { PerformanceDatesSection } from '@/components/performance/PerformanceDatesSection';
import { AdvanceButton } from '@/components/payments/AdvanceButton';
import { getTagColorClass, type TagColor } from '@/lib/constants/badges-tags';
import type { MissionWithRelations } from '@/lib/missions/types';
import type { DeliveryNote, EntityDocument } from '@/lib/supabase/types';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { ServiceTypeBadge } from '@/components/ui/ServiceType';
import { MISSION_STATUSES, STATUS_TONE_TEXT, statusVariants as toVariants, statusLabels as toLabels, type StatusTone } from '@/lib/constants/statuses';

interface MissionDetailTabProps {
  missionId: string;
}

const statusLabels = toLabels(MISSION_STATUSES);

const statusVariants = toVariants(MISSION_STATUSES);

const invoiceStatusLabels: Record<string, string> = {
  brouillon: 'Brouillon',
  envoyee: 'Envoyée',
  payee: 'Payée',
  annulee: 'Annulée',
  supprimee: 'Supprimée',
};

const invoiceStatusTones: Record<string, StatusTone> = {
  brouillon: 'draft',
  envoyee: 'sent',
  payee: 'done',
  annulee: 'closed',
  supprimee: 'closed',
};

const deliveryNoteStatusLabels: Record<string, string> = {
  brouillon: 'Brouillon',
  envoye: 'Envoyé',
  signe: 'Signé',
};

const deliveryNoteStatusTones: Record<string, StatusTone> = {
  brouillon: 'draft',
  envoye: 'sent',
  signe: 'done',
};

export function MissionDetailTab({ missionId }: MissionDetailTabProps) {
  const { closeTab, activeTabId, openTab } = useTabsStore();
  const [mission, setMission] = useState<MissionWithRelations | null>(null);
  const [loading, setLoading] = useState(true);
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [newTag, setNewTag] = useState('');
  const [tagColor, setTagColor] = useState<TagColor>('gray');

  // Bon de livraison state
  const [financials, setFinancials] = useState<MissionFinancials | null>(null);
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNote[]>([]);
  const [loadingBL, setLoadingBL] = useState(false);
  const [creatingBL, setCreatingBL] = useState(false);
  const [blTitle, setBLTitle] = useState('');
  const [showBLForm, setShowBLForm] = useState(false);
  const [downloadingBL, setDownloadingBL] = useState<string | null>(null);

  // Pièces jointes (PO du deal)
  const [dealPO, setDealPO] = useState<EntityDocument | null>(null);
  const [loadingPO, setLoadingPO] = useState(false);

  useEffect(() => {
    loadMission();
    loadCurrency();
    loadDeliveryNotes();
  }, [missionId]);

  // Load PO when mission is loaded (need deal_id)
  useEffect(() => {
    if (mission?.deal_id) {
      loadDealPO(mission.deal_id);
    }
  }, [mission?.deal_id]);

  async function loadMission() {
    setLoading(true);
    try {
      const res = await fetch(`/api/missions/${missionId}`);
      const data = await res.json();

      if (res.ok && data.mission) {
        setMission(data.mission);
        setFinancials(data.financials ?? null);
      } else {
        console.error('Error loading mission:', data.error);
      }
    } catch (error) {
      console.error('Error loading mission:', error);
    } finally {
      setLoading(false);
    }
  }

  async function loadCurrency() {
    try {
      const res = await fetch('/api/settings/currency');
      const json = await res.json();

      if (res.ok && json.data?.currency) {
        setCurrency(json.data.currency);
      }
    } catch (error) {
      console.error('Error loading currency:', error);
    }
  }

  async function loadDeliveryNotes() {
    setLoadingBL(true);
    try {
      const res = await fetch(`/api/missions/${missionId}/delivery-notes`);
      const data = await res.json();
      if (res.ok && data.data) {
        setDeliveryNotes(data.data);
      }
    } catch (error) {
      console.error('Error loading delivery notes:', error);
    } finally {
      setLoadingBL(false);
    }
  }

  async function loadDealPO(dealId: string) {
    setLoadingPO(true);
    try {
      const res = await fetch(`/api/entity-documents?entityType=DEAL&entityId=${dealId}`);
      const data = await res.json();
      if (res.ok && data.data) {
        // Filter PO documents and get the most recent one
        const poDocuments = data.data.filter((doc: EntityDocument) => doc.doc_kind === 'PO');
        if (poDocuments.length > 0) {
          poDocuments.sort(
            (a: EntityDocument, b: EntityDocument) =>
              new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
          setDealPO(poDocuments[0]);
        }
      }
    } catch (error) {
      console.error('Error loading deal PO:', error);
    } finally {
      setLoadingPO(false);
    }
  }

  async function createDeliveryNote() {
    if (!blTitle.trim()) return;
    setCreatingBL(true);
    try {
      const res = await fetch(`/api/missions/${missionId}/delivery-notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: blTitle.trim() }),
      });
      if (res.ok) {
        setBLTitle('');
        setShowBLForm(false);
        await loadDeliveryNotes();
      } else {
        const data = await res.json();
        notify(data.error || 'Erreur lors de la création', 'error');
      }
    } catch (error) {
      console.error('Error creating delivery note:', error);
      notify('Erreur lors de la création', 'error');
    } finally {
      setCreatingBL(false);
    }
  }

  async function updateDeliveryNoteStatus(id: string, status: string) {
    try {
      const res = await fetch(`/api/delivery-notes/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await loadDeliveryNotes();
      } else {
        const data = await res.json();
        notify(data.error || 'Erreur', 'error');
      }
    } catch (error) {
      console.error('Error updating delivery note:', error);
    }
  }

  async function downloadDeliveryNotePDF(dn: DeliveryNote) {
    setDownloadingBL(dn.id);
    try {
      const response = await fetch(`/api/pdf/delivery-note/${dn.id}`);
      if (!response.ok) {
        throw new Error('Erreur lors du téléchargement');
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${dn.delivery_note_number}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Download error:', error);
      notify('Erreur lors du téléchargement du PDF', 'error');
    } finally {
      setDownloadingBL(null);
    }
  }

  async function viewDealPO() {
    if (!dealPO) return;
    try {
      const res = await fetch(`/api/entity-documents/${dealPO.id}`);
      const data = await res.json();
      if (res.ok && data.url) {
        window.open(data.url, '_blank');
      } else {
        notify(data.error || 'Erreur', 'error');
      }
    } catch (error) {
      console.error('Error getting PO URL:', error);
    }
  }

  /** Même flux que la liste des missions (confirmation avant annulation) */
  async function updateStatus(newStatus: string) {
    if (!mission) return;
    try {
      if (await changeMissionStatus({ id: missionId, title: mission.title }, newStatus)) await loadMission();
    } catch (error) {
      console.error('Error updating status:', error);
      notify('Erreur lors du changement de statut', 'error');
    }
  }

  async function addTag() {
    if (!newTag.trim()) return;

    try {
      const res = await fetch(`/api/missions/${missionId}/tags`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag: newTag.trim(), color: tagColor }),
      });

      if (!res.ok) throw new Error('Failed to add tag');

      setNewTag('');
      setTagColor('gray');
      await loadMission();
    } catch (error) {
      console.error('Error adding tag:', error);
    }
  }

  async function removeTag(tag: string) {
    try {
      const res = await fetch(`/api/missions/${missionId}/tags?tag=${encodeURIComponent(tag)}`, {
        method: 'DELETE',
      });

      if (!res.ok) throw new Error('Failed to remove tag');

      await loadMission();
    } catch (error) {
      console.error('Error removing tag:', error);
    }
  }

  async function addBadge(badge: string, variant: string) {
    try {
      const res = await fetch(`/api/missions/${missionId}/badges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ badge, variant }),
      });

      if (!res.ok) throw new Error('Failed to add badge');

      await loadMission();
    } catch (error) {
      console.error('Error adding badge:', error);
    }
  }

  async function removeBadge(badge: string) {
    try {
      const res = await fetch(`/api/missions/${missionId}/badges?badge=${encodeURIComponent(badge)}`, {
        method: 'DELETE',
      });

      if (!res.ok) throw new Error('Failed to remove badge');

      await loadMission();
    } catch (error) {
      console.error('Error removing badge:', error);
    }
  }

  function handleBack() {
    if (activeTabId) {
      closeTab(activeTabId);
    }
    openTab({ type: 'missions', path: '/missions', title: 'Missions' }, true);
  }

  function handleCreateInvoice() {
    openTab(
      {
        type: 'new-invoice-for-mission',
        path: `/missions/${missionId}/new-invoice`,
        title: 'Nouvelle facture',
        entityId: missionId,
      },
      true
    );
  }

  function formatAmount(amount: number | null | undefined, curr: string = DEFAULT_CURRENCY) {
    if (!amount) return '-';
    const symbol = getCurrencySymbol(curr);
    return `${formatNumber(amount)} ${symbol}`;
  }

  function formatDate(dateString: string | null) {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">Chargement…</div>
    );
  }

  if (!mission) {
    return (
      <div className="h-full overflow-auto">
        <div className="mx-auto max-w-5xl px-8 py-8">
          <ListCard className="p-8 text-center text-muted-foreground">
            Mission introuvable
          </ListCard>
        </div>
      </div>
    );
  }

  const hasInvoices = mission.invoices && mission.invoices.length > 0;

  const missionStatusTone = statusVariants[mission.status] ?? 'draft';

  const sectionTitle = (label: string, bar?: string, count?: number, action?: ReactNode) => (
    <div className="flex flex-wrap items-center gap-3">
      {bar && <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />}
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
      {count !== undefined && <span className="text-[13px] text-muted-foreground">{count}</span>}
      {action && <div className="ml-auto flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );

  const linkClass = 'text-left font-medium text-foreground underline-offset-4 hover:text-primary hover:underline';

  const fieldGrid = (fields: { key: string; label: string; value: ReactNode }[]) => (
    <ListCard className="grid flex-1 grid-cols-1 gap-x-8 gap-y-4 p-5 sm:grid-cols-2">
      {fields.map((field) => (
        <div key={field.key} className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{field.label}</span>
          <span className="truncate text-sm font-medium text-foreground">{field.value}</span>
        </div>
      ))}
    </ListCard>
  );

  const loadingLine = (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      Chargement...
    </div>
  );

  const infoFields: { key: string; label: string; value: ReactNode }[] = [
    {
      key: 'client',
      label: 'Client',
      value: mission.client ? (
        <button
          onClick={() => openTab({
            type: 'client',
            path: `/clients/${mission.client!.id}`,
            title: mission.client!.nom,
            entityId: mission.client!.id,
          })}
          className={linkClass}
        >
          {mission.client.nom}
        </button>
      ) : (
        '-'
      ),
    },
    ...(mission.deal
      ? [{
          key: 'deal',
          label: 'Deal',
          value: (
            <button
              onClick={() => openTab({
                type: 'deal',
                path: `/deals/${mission.deal!.id}`,
                title: mission.deal!.title,
                entityId: mission.deal!.id,
              })}
              className={linkClass}
            >
              {mission.deal.title}
            </button>
          ),
        }]
      : []),
    { key: 'estimated', label: 'Montant estimé HT', value: <span className="tabular-nums">{formatAmount(mission.estimated_amount, currency)}</span> },
    { key: 'final', label: 'Montant final HT', value: <span className="tabular-nums">{formatAmount(mission.final_amount, currency)}</span> },
  ];

  const dateFields: { key: string; label: string; value: ReactNode }[] = [
    { key: 'started', label: 'Démarrage', value: formatDate(mission.started_at) },
    { key: 'delivered', label: 'Livraison', value: formatDate(mission.delivered_at) },
    { key: 'invoiced', label: 'Facturation', value: formatDate(mission.invoiced_at) },
    { key: 'paid', label: 'Paiement', value: formatDate(mission.paid_at) },
  ];

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <button onClick={handleBack} className="w-fit text-sm text-muted-foreground hover:text-foreground">
            ← Retour
          </button>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <InitialsAvatar name={mission.client?.nom || mission.title} size="lg" />
              <div className="flex min-w-0 flex-col gap-1.5">
                <h1 className="truncate text-2xl font-bold text-foreground">{mission.title}</h1>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <Badge variant={missionStatusTone} className="h-6 px-2.5 text-[12px]">
                    {statusLabels[mission.status] || mission.status}
                  </Badge>
                  <ServiceTypeBadge value={mission.service_type} />
                  {mission.visible_on_verifolio && (
                    <Badge variant="blue" className="h-6 px-2.5 text-[12px]">Visible Verifolio</Badge>
                  )}
                  {mission.client && <span className="truncate">{mission.client.nom}</span>}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <AdvanceButton clientId={mission.client_id} missionId={missionId} currency={currency} onSaved={loadMission} />
              <Button onClick={() => openTab({ type: 'edit-mission', path: `/missions/${missionId}/edit`, title: 'Modifier la mission', entityId: missionId }, true)}>
                Modifier
              </Button>
            </div>
          </div>
        </div>

        {/* Ligne 1: Informations + Gestion du statut */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <section className="flex flex-col gap-3">
            {sectionTitle('Informations')}
            {fieldGrid(infoFields)}
          </section>

          <section className="flex flex-col gap-3">
            {sectionTitle('Gestion du statut', STATUS_TONE_BAR[missionStatusTone])}
            <ListCard className="flex flex-1 flex-col gap-4 p-5">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                Statut actuel
                <Badge variant={missionStatusTone} className="h-6 px-2.5 text-[12px]">
                  {statusLabels[mission.status] || mission.status}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                {mission.status === 'in_progress' && (
                  <Button size="sm" onClick={() => updateStatus('delivered')}>
                    Marquer livrée
                  </Button>
                )}
                {mission.status === 'to_invoice' && !hasInvoices && (
                  <Button size="sm" variant="danger" onClick={() => updateStatus('cancelled')}>
                    Annuler la mission
                  </Button>
                )}
                {mission.status === 'paid' && (
                  <Button size="sm" onClick={() => updateStatus('closed')}>
                    Fermer la mission
                  </Button>
                )}
                {(mission.status === 'in_progress' || mission.status === 'delivered') && (
                  <Button size="sm" variant="danger" onClick={() => updateStatus('cancelled')}>
                    Annuler
                  </Button>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {mission.status === 'in_progress' && 'La mission est en cours de réalisation.'}
                {mission.status === 'delivered' && 'La mission a été livrée, elle passe automatiquement en "À facturer".'}
                {mission.status === 'to_invoice' && 'La mission est prête à être facturée.'}
                {mission.status === 'invoiced' && 'Une facture a été émise pour cette mission.'}
                {mission.status === 'paid' && 'La mission a été payée. Vous pouvez la fermer.'}
                {mission.status === 'closed' && 'Cette mission est fermée.'}
                {mission.status === 'cancelled' && 'Cette mission a été annulée.'}
              </p>
            </ListCard>
          </section>
        </div>

        {/* Mentalisme : dates de prestation (reprises du deal) */}
        {mission.service_type === 'mentalisme' && <PerformanceDatesSection missionId={missionId} />}

        {/* Brief : note libre (copiée du deal) + questionnaires du deal */}
        <BriefSection
          entity="mission"
          entityId={missionId}
          dealId={mission.deal_id}
          dealTitle={mission.deal?.title}
          initialNotes={mission.brief_notes ?? null}
        />

        {/* Ligne 2: Dates + Checklist admin */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <section className="flex flex-col gap-3">
            {sectionTitle('Dates')}
            {fieldGrid(dateFields)}
          </section>

          <section className="flex flex-col gap-3">
            {sectionTitle('Checklist admin')}
            <ListCard className="flex-1 p-5">
              {(() => {
                // Vérifier si un PO existe (attaché au deal lié)
                const hasPO = dealPO !== null;

                // Vérifier si un bon de livraison a été envoyé
                const hasBLSent = deliveryNotes.some((dn) => dn.status === 'SENT');

                // Vérifier les factures (exclure supprimées et annulées)
                const invoices = mission.invoices || [];
                const activeInvoices = invoices.filter(
                  (mi) => mi.invoice && mi.invoice.status !== 'annulee' && !mi.invoice.deleted_at
                );
                const hasInvoiceSent = activeInvoices.some(
                  (mi) => mi.invoice && ['envoyee', 'payee'].includes(mi.invoice.status)
                );
                const hasInvoicePaid = activeInvoices.some(
                  (mi) => mi.invoice?.status === 'payee'
                );

                // Trouver la première facture envoyée ou payée pour le lien
                const sentInvoice = activeInvoices.find(
                  (mi) => mi.invoice && ['envoyee', 'payee'].includes(mi.invoice.status)
                );
                const paidInvoice = activeInvoices.find(
                  (mi) => mi.invoice?.status === 'payee'
                );

                const checklistItems: ChecklistItem[] = [
                  {
                    label: 'Bon de commande reçu',
                    checked: hasPO,
                    linkText: 'Voir',
                    onLinkClick: hasPO
                      ? () => {
                          const poSection = document.querySelector('[data-section="attachments"]');
                          poSection?.scrollIntoView({ behavior: 'smooth' });
                        }
                      : undefined,
                  },
                  {
                    label: 'Bon de livraison envoyé',
                    checked: hasBLSent,
                    linkText: 'Voir',
                    onLinkClick: hasBLSent
                      ? () => {
                          const blSection = document.querySelector('[data-section="delivery-notes"]');
                          blSection?.scrollIntoView({ behavior: 'smooth' });
                        }
                      : undefined,
                  },
                  {
                    label: 'Facture envoyée',
                    checked: hasInvoiceSent,
                    linkText: 'Voir',
                    onLinkClick: hasInvoiceSent && sentInvoice
                      ? () => {
                          openTab({
                            type: 'invoice',
                            path: `/invoices/${sentInvoice.invoice_id}`,
                            title: sentInvoice.invoice?.numero || 'Facture',
                            entityId: sentInvoice.invoice_id,
                          });
                        }
                      : undefined,
                  },
                  {
                    label: 'Facture payée',
                    checked: hasInvoicePaid,
                    linkText: 'Voir',
                    onLinkClick: hasInvoicePaid && paidInvoice
                      ? () => {
                          openTab({
                            type: 'invoice',
                            path: `/invoices/${paidInvoice.invoice_id}`,
                            title: paidInvoice.invoice?.numero || 'Facture',
                            entityId: paidInvoice.invoice_id,
                          });
                        }
                      : undefined,
                  },
                ];

                return <AdminChecklist items={checklistItems} />;
              })()}
            </ListCard>
          </section>
        </div>

        {/* Contacts */}
        <section className="flex flex-col gap-3">
          {sectionTitle('Contacts', 'bg-[#0067d6]')}
          <ListCard className="p-5">
            <MissionContactsEditor missionId={missionId} onUpdate={loadMission} />
          </ListCard>
        </section>

        {/* Description */}
        {mission.description && (
          <section className="flex flex-col gap-3">
            {sectionTitle('Description')}
            <ListCard className="p-5">
              <p className="whitespace-pre-wrap text-sm text-foreground">{mission.description}</p>
            </ListCard>
          </section>
        )}

        {/* Verifolio : visibilité publique + contexte mission */}
        <section className="flex flex-col gap-3">
          {sectionTitle('Verifolio')}
          <MissionVerifolioSection
            missionId={missionId}
            visible={!!mission.visible_on_verifolio}
            context={mission.mission_context ?? null}
            onSaved={loadMission}
          />
        </section>

        {/* Bloc 2: Factures */}
        <section className="flex flex-col gap-3">
          {sectionTitle(
            'Factures',
            'bg-[#0067d6]',
            mission.invoices?.length ?? 0,
            <Button size="sm" onClick={handleCreateInvoice}>
              + Créer une facture
            </Button>
          )}

          {/* Bloc récapitulatif financier */}
          {financials && (
            <ListCard className="grid grid-cols-2 divide-border md:grid-cols-5 md:divide-x">
              {[
                { label: 'Montant prévu HT', value: financials.plannedHt, className: 'text-foreground' },
                {
                  label: 'Facturé HT',
                  value: financials.invoicedHt,
                  className: STATUS_TONE_TEXT.sent,
                  extra: financials.draftHt > 0 ? `+ ${formatAmount(financials.draftHt, currency)} en brouillon` : null,
                },
                {
                  label: 'Reste à facturer HT',
                  value: financials.toInvoiceHt,
                  className: financials.toInvoiceHt > 0 ? STATUS_TONE_TEXT.progress : 'text-foreground',
                },
                { label: 'Encaissé', value: financials.collected, className: STATUS_TONE_TEXT.done },
                {
                  label: 'Reste à encaisser',
                  value: financials.toCollect,
                  className: financials.toCollect > 0 ? STATUS_TONE_TEXT.progress : 'text-foreground',
                },
              ].map((item) => (
                <div key={item.label} className="flex flex-col gap-0.5 p-5">
                  <span className="text-xs text-muted-foreground">{item.label}</span>
                  <span className={`text-lg font-semibold tabular-nums ${item.className}`}>
                    {formatAmount(item.value, currency)}
                  </span>
                  {item.extra && <span className="text-xs text-muted-foreground">{item.extra}</span>}
                </div>
              ))}
            </ListCard>
          )}

          {/* Tableau des factures */}
          {hasInvoices ? (
            <ListCard>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-40">Numéro</TableHead>
                    <TableHead>Désignation</TableHead>
                    <TableHead className="w-36 text-right">Montant</TableHead>
                    <TableHead className="w-32 text-center">Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {mission.invoices!.map((mi) => {
                    const isDeleted = !!mi.invoice?.deleted_at;
                    const displayStatus = isDeleted ? 'supprimee' : mi.invoice?.status;

                    return (
                      <TableRow key={mi.id} className={isDeleted ? 'opacity-50' : ''}>
                        <TableCell className="whitespace-nowrap">
                          {isDeleted ? (
                            <span className="font-medium text-muted-foreground line-through">
                              {mi.invoice?.numero || 'Facture'}
                            </span>
                          ) : (
                            <button
                              onClick={() => openTab({
                                type: 'invoice',
                                path: `/invoices/${mi.invoice_id}`,
                                title: mi.invoice?.numero || 'Facture',
                                entityId: mi.invoice_id,
                              })}
                              className={linkClass}
                            >
                              {mi.invoice?.numero || 'Facture'}
                            </button>
                          )}
                        </TableCell>
                        <TableCell>
                          <span className={`block truncate ${isDeleted ? 'text-muted-foreground' : 'text-foreground'}`}>
                            {mi.invoice?.notes
                              ? mi.invoice.notes.length > 50
                                ? `${mi.invoice.notes.slice(0, 50)}...`
                                : mi.invoice.notes
                              : '-'}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <span className={`font-medium tabular-nums ${isDeleted ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                            {formatAmount(mi.invoice?.total_ttc, currency)}
                          </span>
                        </TableCell>
                        {displayStatus ? (
                          <StatusCell
                            tone={invoiceStatusTones[displayStatus] || 'draft'}
                            label={invoiceStatusLabels[displayStatus] || displayStatus}
                          />
                        ) : (
                          <TableCell />
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </ListCard>
          ) : (
            <ListCard className="p-6 text-center text-sm text-muted-foreground">Aucune facture</ListCard>
          )}
        </section>

        {/* Paiements reçus (factures + avances) : modification et suppression */}
        <section className="flex flex-col gap-3">
          {sectionTitle('Paiements reçus', 'bg-[#00c875]')}
          <PaymentsManager
            filters={[
              { mission_id: missionId },
              ...(mission.invoices ?? []).map((mi) => ({ invoice_id: mi.invoice_id })),
            ]}
            currency={currency}
            showInvoice
            emptyMessage="Aucun paiement reçu pour cette mission"
            onChanged={loadMission}
            reloadKey={financials?.collected}
          />
        </section>

        {/* Bloc 1: Bon de livraison */}
        <section className="flex flex-col gap-3" data-section="delivery-notes">
          {sectionTitle(
            'Bon de livraison',
            'bg-[#00a9a5]',
            loadingBL ? undefined : deliveryNotes.length,
            deliveryNotes.length > 0 && !showBLForm ? (
              <Button size="sm" variant="secondary" onClick={() => setShowBLForm(true)}>
                + Ajouter un bon de livraison
              </Button>
            ) : undefined
          )}

          {loadingBL ? (
            <ListCard className="p-5">{loadingLine}</ListCard>
          ) : deliveryNotes.length > 0 ? (
            <ListCard>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Bon de livraison</TableHead>
                    <TableHead className="w-32 text-center">Statut</TableHead>
                    <TableHead className="w-52 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deliveryNotes.map((dn) => (
                    <TableRow key={dn.id}>
                      <TableCell>
                        <TitleCell title={dn.delivery_note_number} subtitle={dn.title} />
                      </TableCell>
                      <StatusCell
                        tone={deliveryNoteStatusTones[dn.status] || 'draft'}
                        label={deliveryNoteStatusLabels[dn.status] || dn.status}
                      />
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          {dn.status === 'DRAFT' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => updateDeliveryNoteStatus(dn.id, 'SENT')}
                            >
                              Envoyer
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => downloadDeliveryNotePDF(dn)}
                            disabled={downloadingBL === dn.id}
                          >
                            {downloadingBL === dn.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                            <span className="ml-1">PDF</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ListCard>
          ) : !showBLForm ? (
            <ListCard className="flex flex-wrap items-center justify-between gap-4 p-5">
              <p className="text-sm text-muted-foreground">Aucun bon de livraison</p>
              <Button size="sm" onClick={() => setShowBLForm(true)}>
                + Créer un bon de livraison
              </Button>
            </ListCard>
          ) : null}

          {showBLForm && (
            <ListCard className="flex flex-col gap-3 p-5">
              <h3 className="text-sm font-medium text-foreground">Nouveau bon de livraison</h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={blTitle}
                  onChange={(e) => setBLTitle(e.target.value)}
                  placeholder="Désignation / objet"
                  className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <Button size="sm" onClick={createDeliveryNote} loading={creatingBL}>
                  Créer
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setShowBLForm(false); setBLTitle(''); }}>
                  Annuler
                </Button>
              </div>
            </ListCard>
          )}
        </section>

        {/* Bloc 3: Pièces jointes */}
        <section className="flex flex-col gap-3" data-section="attachments">
          {sectionTitle('Pièces jointes')}
          <ListCard className="p-5">
            {loadingPO ? (
              loadingLine
            ) : mission.deal_id ? (
              <div className="flex flex-col gap-2">
                <h3 className="text-xs text-muted-foreground">Bon de commande (du deal)</h3>
                {dealPO ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Badge variant="done">Reçu</Badge>
                      <span className="truncate text-sm text-foreground">{dealPO.file_name}</span>
                    </div>
                    <Button size="sm" variant="outline" onClick={viewDealPO}>
                      Voir
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Aucun bon de commande attaché au deal.{' '}
                    <button
                      onClick={() => openTab({
                        type: 'deal',
                        path: `/deals/${mission.deal_id}`,
                        title: mission.deal?.title || 'Deal',
                        entityId: mission.deal_id!,
                      })}
                      className="font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
                    >
                      Voir le deal
                    </button>
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Cette mission n’est pas liée à un deal.
              </p>
            )}
          </ListCard>
        </section>

        {/* Tags et Badges */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <section className="flex flex-col gap-3">
            {sectionTitle('Tags', undefined, mission.tags?.length || undefined)}
            <ListCard className="flex flex-1 flex-col gap-3 p-5">
              <div className="flex flex-wrap gap-2">
                {mission.tags && mission.tags.length > 0 ? (
                  mission.tags.map((t) => (
                    <span
                      key={t.tag}
                      className={`${getTagColorClass(t.color || 'gray')} cursor-pointer rounded-full px-3 py-1 text-sm`}
                      onClick={() => removeTag(t.tag)}
                    >
                      {t.tag} ×
                    </span>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">Aucun tag</p>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addTag()}
                  placeholder="Nouveau tag"
                  className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <TagColorPicker selectedColor={tagColor} onColorChange={setTagColor} />
                <Button size="sm" onClick={addTag}>
                  Ajouter
                </Button>
              </div>
            </ListCard>
          </section>

          <section className="flex flex-col gap-3">
            {sectionTitle('Badges', undefined, mission.badges?.length || undefined)}
            <ListCard className="flex flex-1 flex-col gap-3 p-5">
              <div className="flex flex-wrap gap-2">
                {mission.badges && mission.badges.length > 0 ? (
                  mission.badges.map((b) => {
                    const isAutomatic = b.badge === 'EN RETARD';
                    return (
                      <Badge
                        key={b.badge}
                        variant={(b.variant as 'gray' | 'blue' | 'green' | 'yellow' | 'red') || 'gray'}
                        className={isAutomatic ? '' : 'cursor-pointer'}
                        onClick={isAutomatic ? undefined : () => removeBadge(b.badge)}
                      >
                        {b.badge} {!isAutomatic && '×'}
                      </Badge>
                    );
                  })
                ) : (
                  <p className="text-sm text-muted-foreground">Aucun badge</p>
                )}
              </div>
              <BadgeSelector
                onSelect={addBadge}
                existingBadges={mission.badges?.map(b => b.badge) || []}
              />
            </ListCard>
          </section>
        </div>

        {/* Rendez-vous */}
        <ListCard className="p-5">
          <EntityAppointmentsSection entityType="mission" entityId={missionId} />
        </ListCard>

        {/* E-mails */}
        <ListCard className="p-5">
          <EntityEmailsSection entityType="mission" entityId={missionId} />
        </ListCard>

        {/* Taches */}
        <ListCard className="p-5">
          <EntityTasksSection
            entityType="mission"
            entityId={missionId}
            entityName={mission.title}
          />
        </ListCard>
      </div>
    </div>
  );
}
