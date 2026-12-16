'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { InitialsAvatar, ListCard, StatusCell, STATUS_TONE_BAR, TitleCell } from '@/components/ui/list-kit';
import { BadgeSelector } from '@/components/ui/BadgeSelector';
import { TagColorPicker } from '@/components/ui/TagColorPicker';
import { StructureTemplateModal } from '@/components/modals/StructureTemplateModal';
import { CreateBriefModal } from '@/components/modals/CreateBriefModal';
import { DealContactsEditor } from '@/components/deals/DealContactsEditor';
import { DealPOUploader } from '@/components/deals/DealPOUploader';
import { AdminChecklist, type ChecklistItem } from '@/components/ui/AdminChecklist';
import { EntityTasksSection } from '@/components/tasks/EntityTasksSection';
import { EntityEmailsSection } from '@/components/inbox/EntityEmailsSection';
import { EntityAppointmentsSection } from '@/components/calendar/EntityAppointmentsSection';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { getCurrencySymbol, formatAmount as formatNumber } from '@/lib/utils/currency';
import { getTagColorClass, type TagColor } from '@/lib/constants/badges-tags';
import type { DealWithRelations } from '@/lib/deals';
import type { EntityDocument } from '@/lib/supabase/types';
import type { BriefListItem } from '@/lib/briefs/types';
import { BRIEF_STATUS_LABELS, BRIEF_STATUS_VARIANTS } from '@/lib/briefs/types';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { ServiceTypeBadge } from '@/components/ui/ServiceType';
import { DEAL_STATUSES, statusVariants as toVariants, statusLabels as toLabels, type StatusTone } from '@/lib/constants/statuses';

const statusVariants = toVariants(DEAL_STATUSES);

const statusLabels = toLabels(DEAL_STATUSES);

interface DealDetailTabProps {
  dealId: string;
}

export function DealDetailTab({ dealId }: DealDetailTabProps) {
  const { openTab, closeTab, activeTabId } = useTabsStore();
  const [deal, setDeal] = useState<DealWithRelations | null>(null);
  const [loading, setLoading] = useState(true);
  const [newTag, setNewTag] = useState('');
  const [tagColor, setTagColor] = useState<TagColor>('gray');
  const [showProposalModal, setShowProposalModal] = useState(false);
  const [showBriefModal, setShowBriefModal] = useState(false);

  // Briefs linked to this deal
  const [briefs, setBriefs] = useState<BriefListItem[]>([]);

  // Checklist admin state
  const [hasPO, setHasPO] = useState(false);

  useEffect(() => {
    loadDeal();
    loadPOStatus();
    loadBriefs();
  }, [dealId]);

  async function loadDeal() {
    setLoading(true);
    try {
      const res = await fetch(`/api/deals/${dealId}`);
      if (!res.ok) throw new Error('Failed to load deal');

      const data = await res.json();
      setDeal(data.deal);
    } catch (error) {
      console.error('Error loading deal:', error);
    } finally {
      setLoading(false);
    }
  }

  async function loadPOStatus() {
    try {
      const res = await fetch(`/api/entity-documents?entityType=DEAL&entityId=${dealId}`);
      const data = await res.json();
      if (res.ok && data.data) {
        const poDocuments = data.data.filter((doc: EntityDocument) => doc.doc_kind === 'PO');
        setHasPO(poDocuments.length > 0);
      }
    } catch (error) {
      console.error('Error loading PO status:', error);
    }
  }

  async function loadBriefs() {
    try {
      const res = await fetch(`/api/briefs?deal_id=${dealId}`);
      const data = await res.json();
      if (res.ok && data.data) {
        setBriefs(data.data);
      }
    } catch (error) {
      console.error('Error loading briefs:', error);
    }
  }

  async function updateStatus(newStatus: string) {
    try {
      // Gagné sans devis : possible (ça arrive), avec un simple avertissement
      if (newStatus === 'won' && deal?.status !== 'won') {
        const docs = await checkDocuments(true);
        if (!docs) {
          const confirmed = window.confirm('Ce deal n’a pas de devis. Le marquer gagné quand même ?');
          if (!confirmed) return;
        }
      }

      // Vérifier les documents si on passe en SENT
      if (newStatus === 'sent' && deal?.status !== 'sent') {
        const hasDocuments = await checkDocuments();
        if (!hasDocuments) {
          const confirmed = window.confirm(
            `Souhaitez-vous marquer ce deal comme envoyé même si vous n'avez pas envoyé de proposition ou devis ?`
          );
          if (!confirmed) {
            return;
          }
        }
      }

      const res = await fetch(`/api/deals/${dealId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!res.ok) {
        const error = await res.json();
        alert(error.error || 'Erreur lors du changement de statut');
        return;
      }

      await loadDeal();

      // Si passage en WON, proposer de créer une mission
      if (newStatus === 'won' && !deal?.mission) {
        const createMission = window.confirm(
          'Deal gagné ! Souhaitez-vous créer une mission pour ce deal ?\n\n' +
          'La mission permettra de suivre la réalisation du projet, de lier des factures et de demander des avis clients.'
        );
        if (createMission) await createMissionForDeal();
      }
    } catch (error) {
      console.error('Error updating status:', error);
      alert('Erreur lors du changement de statut');
    }
  }

  async function checkDocuments(quoteOnly = false): Promise<boolean> {
    try {
      const res = await fetch(`/api/deals/${dealId}/check-documents`);
      if (!res.ok) return true;
      const data = await res.json();
      return quoteOnly ? data.hasQuote : data.hasAnyDocument;
    } catch (error) {
      console.error('Error checking documents:', error);
      return true;
    }
  }

  async function createMissionForDeal() {
    try {
      const missionRes = await fetch(`/api/deals/${dealId}/create-mission`, { method: 'POST' });
      const missionData = await missionRes.json();
      if (!missionRes.ok) {
        alert(missionData.error || 'Erreur lors de la création de la mission');
        return;
      }
      alert(missionData.message || 'Mission créée avec succès !');
      await loadDeal();
    } catch (error) {
      console.error('Error creating mission:', error);
      alert('Erreur lors de la création de la mission');
    }
  }

  /** Bouton « Créer la mission » : un deal non gagné passe d'abord en Gagné, après avertissement */
  async function startMission() {
    if (!deal) return;
    if (deal.status !== 'won') {
      const ok = window.confirm('Une mission se lance depuis un deal gagné. Passer ce deal en Gagné et créer la mission ?');
      if (!ok) return;
      const res = await fetch(`/api/deals/${dealId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'won' }),
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        alert(error.error || 'Erreur lors du changement de statut');
        return;
      }
    }
    await createMissionForDeal();
  }

  async function backToDraft() {
    try {
      const res = await fetch(`/api/deals/${dealId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ back_to_draft: true }),
      });

      if (!res.ok) {
        const error = await res.json();
        alert(error.error || 'Erreur');
        return;
      }

      await loadDeal();
    } catch (error) {
      console.error('Error:', error);
      alert('Erreur');
    }
  }

  async function addTag() {
    if (!newTag.trim() || !deal) return;

    const tagToAdd = newTag.trim();
    const colorToAdd = tagColor;
    const tempId = `temp-${Date.now()}`;

    // Optimistic update - add tag to local state immediately
    setDeal(prev => prev ? {
      ...prev,
      tags: [...(prev.tags || []), {
        id: tempId,
        deal_id: dealId,
        tag: tagToAdd,
        color: colorToAdd,
        created_at: new Date().toISOString(),
      }]
    } : null);
    setNewTag('');
    setTagColor('gray');

    try {
      const res = await fetch(`/api/deals/${dealId}/tags`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag: tagToAdd, color: colorToAdd }),
      });

      if (!res.ok) {
        // Revert on error
        setDeal(prev => prev ? {
          ...prev,
          tags: (prev.tags || []).filter(t => t.tag !== tagToAdd)
        } : null);
        throw new Error('Failed to add tag');
      }
    } catch (error) {
      console.error('Error adding tag:', error);
    }
  }

  async function removeTag(tag: string) {
    if (!deal) return;

    // Save previous state for rollback
    const previousTags = deal.tags || [];

    // Optimistic update - remove tag from local state immediately
    setDeal(prev => prev ? {
      ...prev,
      tags: (prev.tags || []).filter(t => t.tag !== tag)
    } : null);

    try {
      const res = await fetch(`/api/deals/${dealId}/tags?tag=${encodeURIComponent(tag)}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        // Revert on error
        setDeal(prev => prev ? { ...prev, tags: previousTags } : null);
        throw new Error('Failed to remove tag');
      }
    } catch (error) {
      console.error('Error removing tag:', error);
    }
  }

  async function addBadge(badge: string, variant: string) {
    if (!deal) return;

    const tempId = `temp-${Date.now()}`;

    // Optimistic update - add badge to local state immediately
    setDeal(prev => prev ? {
      ...prev,
      badges: [...(prev.badges || []), {
        id: tempId,
        deal_id: dealId,
        badge,
        variant,
        created_at: new Date().toISOString(),
      }]
    } : null);

    try {
      const res = await fetch(`/api/deals/${dealId}/badges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ badge, variant }),
      });

      if (!res.ok) {
        // Revert on error
        setDeal(prev => prev ? {
          ...prev,
          badges: (prev.badges || []).filter(b => b.badge !== badge)
        } : null);
        throw new Error('Failed to add badge');
      }
    } catch (error) {
      console.error('Error adding badge:', error);
    }
  }

  async function removeBadge(badge: string) {
    if (!deal) return;

    // Save previous state for rollback
    const previousBadges = deal.badges || [];

    // Optimistic update - remove badge from local state immediately
    setDeal(prev => prev ? {
      ...prev,
      badges: (prev.badges || []).filter(b => b.badge !== badge)
    } : null);

    try {
      const res = await fetch(`/api/deals/${dealId}/badges?badge=${encodeURIComponent(badge)}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        // Revert on error
        setDeal(prev => prev ? { ...prev, badges: previousBadges } : null);
        throw new Error('Failed to remove badge');
      }
    } catch (error) {
      console.error('Error removing badge:', error);
    }
  }

  function formatDate(dateString: string | null) {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function formatAmount(amount: number | null | undefined, currency: string = DEFAULT_CURRENCY) {
    if (!amount) return '-';
    const symbol = getCurrencySymbol(currency);
    return `${formatNumber(amount)} ${symbol}`;
  }

  function handleBack() {
    if (activeTabId) {
      closeTab(activeTabId);
    }
    openTab({ type: 'deals', path: '/deals', title: 'Deals' }, true);
  }

  function handleCreateQuote() {
    openTab(
      {
        type: 'new-quote-for-deal',
        path: `/deals/${dealId}/new-quote`,
        title: 'Nouveau devis',
        entityId: dealId,
      },
      true
    );
  }

  function handleProposalCreated(proposalId: string) {
    // Ouvrir la proposition dans un nouvel onglet
    openTab(
      {
        type: 'proposal',
        path: `/proposals/${proposalId}`,
        title: 'Proposition',
        entityId: proposalId,
      },
      true
    );

    // Recharger le deal pour voir le nouveau document
    loadDeal();
  }

  function handleBriefCreated(briefId: string) {
    // Ouvrir le brief dans un nouvel onglet
    openTab(
      {
        type: 'brief',
        path: `/briefs/${briefId}`,
        title: 'Brief',
        entityId: briefId,
      },
      true
    );

    // Recharger les briefs
    loadBriefs();
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">Chargement…</div>
    );
  }

  if (!deal) {
    return <div className="p-8 text-muted-foreground">Deal introuvable</div>;
  }

  const dealStatusTone = statusVariants[deal.status] ?? 'draft';

  const sectionTitle = (label: string, bar?: string, count?: number, action?: ReactNode) => (
    <div className="flex flex-wrap items-center gap-3">
      {bar && <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />}
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
      {count !== undefined && <span className="text-[13px] text-muted-foreground">{count}</span>}
      {action && <div className="ml-auto flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );

  const linkClass = 'text-left font-medium text-foreground underline-offset-4 hover:text-primary hover:underline';

  const infoFields: { key: string; label: string; value: ReactNode }[] = [
    {
      key: 'client',
      label: 'Client',
      value: deal.client ? (
        <button
          onClick={() => openTab({
            type: 'client',
            path: `/clients/${deal.client!.id}`,
            title: deal.client!.nom,
            entityId: deal.client!.id,
          })}
          className={linkClass}
        >
          {deal.client.nom}
        </button>
      ) : '-',
    },
    ...(deal.mission
      ? [{
          key: 'mission',
          label: 'Mission',
          value: (
            <button
              onClick={() => openTab({
                type: 'mission',
                path: `/missions/${deal.mission!.id}`,
                title: deal.mission!.title,
                entityId: deal.mission!.id,
              })}
              className={linkClass}
            >
              {deal.mission.title}
            </button>
          ),
        }]
      : []),
    { key: 'amount', label: 'Montant estimé HT', value: <span className="tabular-nums">{formatAmount(deal.estimated_amount, deal.currency || DEFAULT_CURRENCY)}</span> },
    { key: 'created', label: 'Date de création', value: formatDate(deal.created_at) },
    ...(deal.sent_at ? [{ key: 'sent', label: 'Date d’envoi', value: formatDate(deal.sent_at) }] : []),
    ...(deal.won_at ? [{ key: 'won', label: 'Date de gain', value: formatDate(deal.won_at) }] : []),
    ...(deal.lost_at ? [{ key: 'lost', label: 'Date de perte', value: formatDate(deal.lost_at) }] : []),
  ];

  // Documents : briefs, puis devis, puis propositions
  const quoteDocs = deal.documents?.filter(d => d.document_type === 'quote') ?? [];
  const proposalDocs = deal.documents?.filter(d => d.document_type === 'proposal') ?? [];
  const documentRows: { key: string; kind: string; title: string; tone: StatusTone; label: string; onClick: () => void }[] = [
    ...briefs.map((brief) => ({
      key: `brief-${brief.id}`,
      kind: 'Brief',
      title: brief.title,
      tone: BRIEF_STATUS_VARIANTS[brief.status] ?? 'draft',
      label: BRIEF_STATUS_LABELS[brief.status],
      onClick: () => openTab({
        type: 'brief',
        path: `/briefs/${brief.id}`,
        title: brief.title,
        entityId: brief.id,
      }),
    })),
    ...quoteDocs.map((d) => ({
      key: d.id,
      kind: 'Devis',
      title: d.quote?.numero || `Devis #${d.quote_id?.slice(0, 8)}`,
      tone: (
        d.quote?.status === 'envoye' ? 'sent' :
        d.quote?.status === 'accepted' ? 'done' :
        d.quote?.status === 'refused' ? 'late' : 'draft'
      ) as StatusTone,
      label:
        d.quote?.status === 'brouillon' ? 'Brouillon' :
        d.quote?.status === 'envoye' ? 'Envoyé' :
        d.quote?.status === 'accepted' ? 'Accepté' :
        d.quote?.status === 'refused' ? 'Refusé' : 'Brouillon',
      onClick: () => {
        if (d.quote_id) {
          openTab({
            type: 'quote',
            path: `/quotes/${d.quote_id}`,
            title: d.quote?.numero ? `Devis ${d.quote.numero}` : 'Devis',
            entityId: d.quote_id,
          });
        }
      },
    })),
    ...proposalDocs.map((d) => ({
      key: d.id,
      kind: 'Proposition',
      title: d.proposal?.title || `Proposition #${d.proposal_id?.slice(0, 8)}`,
      tone: (
        d.proposal?.status === 'SENT' ? 'sent' :
        d.proposal?.status === 'ACCEPTED' ? 'done' :
        d.proposal?.status === 'REFUSED' ? 'late' : 'draft'
      ) as StatusTone,
      label:
        d.proposal?.status === 'DRAFT' ? 'Brouillon' :
        d.proposal?.status === 'SENT' ? 'Envoyé' :
        d.proposal?.status === 'ACCEPTED' ? 'Accepté' :
        d.proposal?.status === 'REFUSED' ? 'Refusé' : 'Brouillon',
      onClick: () => {
        if (d.proposal_id) {
          openTab({
            type: 'proposal',
            path: `/proposals/${d.proposal_id}`,
            title: d.proposal?.title || 'Proposition',
            entityId: d.proposal_id,
          });
        }
      },
    })),
  ];
  const showNoDocuments = !(deal.documents && deal.documents.length > 0) && briefs.length === 0;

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
              <InitialsAvatar name={deal.client?.nom || deal.title} size="lg" />
              <div className="flex min-w-0 flex-col gap-1.5">
                <h1 className="truncate text-2xl font-bold text-foreground">{deal.title}</h1>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <Badge variant={dealStatusTone} className="h-6 px-2.5 text-[12px]">
                    {statusLabels[deal.status]}
                  </Badge>
                  <ServiceTypeBadge value={deal.service_type} />
                  {deal.client && <span className="truncate">{deal.client.nom}</span>}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button onClick={() => openTab({
                type: 'edit-deal',
                path: `/deals/${dealId}/edit`,
                title: 'Modifier le deal',
                entityId: dealId,
              }, true)}>
                Modifier
              </Button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          {/* Informations principales */}
          <section className="flex flex-col gap-3">
            {sectionTitle('Informations')}
            <ListCard className="grid flex-1 grid-cols-1 gap-x-8 gap-y-4 p-5 sm:grid-cols-2">
              {infoFields.map((field) => (
                <div key={field.key} className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">{field.label}</span>
                  <span className="truncate text-sm font-medium text-foreground">{field.value}</span>
                </div>
              ))}
            </ListCard>
          </section>

          {/* Changement de statut */}
          <section className="flex flex-col gap-3">
            {sectionTitle('Gestion du statut', STATUS_TONE_BAR[dealStatusTone])}
            <ListCard className="flex flex-1 flex-col gap-4 p-5">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                Statut actuel
                <Badge variant={dealStatusTone} className="h-6 px-2.5 text-[12px]">
                  {statusLabels[deal.status]}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                {deal.status === 'new' && (
                  <>
                    <Button size="sm" onClick={() => updateStatus('draft')}>
                      Passer en brouillon
                    </Button>
                    <Button size="sm" onClick={() => updateStatus('sent')}>
                      Marquer envoyé
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => updateStatus('won')}>
                      Marquer gagné
                    </Button>
                  </>
                )}
                {deal.status === 'draft' && (
                  <>
                    <Button size="sm" onClick={() => updateStatus('sent')}>
                      Marquer envoyé
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => updateStatus('won')}>
                      Marquer gagné
                    </Button>
                  </>
                )}
                {deal.status === 'sent' && (
                  <>
                    <Button size="sm" variant="secondary" onClick={backToDraft}>
                      Retour brouillon
                    </Button>
                    <Button size="sm" onClick={() => updateStatus('won')}>
                      Marquer gagné
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => updateStatus('lost')}>
                      Marquer perdu
                    </Button>
                  </>
                )}
                {(deal.status === 'won' || deal.status === 'lost') && (
                  <Button size="sm" variant="secondary" onClick={() => updateStatus('archived')}>
                    Archiver
                  </Button>
                )}
                {!deal.mission && deal.status !== 'lost' && deal.status !== 'archived' && (
                  <Button size="sm" onClick={startMission}>
                    Créer la mission
                  </Button>
                )}
              </div>
            </ListCard>
          </section>
        </div>

        {/* Description */}
        {deal.description && (
          <section className="flex flex-col gap-3">
            {sectionTitle('Description')}
            <ListCard className="p-5">
              <p className="whitespace-pre-wrap text-sm text-foreground">{deal.description}</p>
            </ListCard>
          </section>
        )}

        {/* Documents */}
        <section className="flex flex-col gap-3">
          {sectionTitle(
            'Documents',
            'bg-[#0067d6]',
            documentRows.length,
            <>
              <Button size="sm" onClick={handleCreateQuote}>
                + Créer un devis
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setShowProposalModal(true)}>
                + Créer une proposition
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setShowBriefModal(true)}>
                + Créer un brief
              </Button>
            </>
          )}
          {documentRows.length > 0 && (
            <ListCard>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Document</TableHead>
                    <TableHead className="w-32">Type</TableHead>
                    <TableHead className="w-32 text-center">Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {documentRows.map((row) => (
                    <TableRow key={row.key} onClick={row.onClick} className="cursor-pointer">
                      <TableCell><TitleCell title={row.title} /></TableCell>
                      <TableCell className="text-muted-foreground">{row.kind}</TableCell>
                      <StatusCell tone={row.tone} label={row.label} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ListCard>
          )}
          {showNoDocuments && (
            <ListCard className="p-6 text-center text-sm text-muted-foreground">Aucun document</ListCard>
          )}
        </section>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          {/* Checklist admin */}
          <section className="flex flex-col gap-3">
            {sectionTitle('Checklist admin')}
            <ListCard className="flex-1 p-5">
              {(() => {
                // Vérifier si au moins un devis a été envoyé
                const hasQuoteSent = deal.documents?.some(
                  (d) => d.document_type === 'quote' && d.quote?.status === 'envoye'
                ) || false;

                const checklistItems: ChecklistItem[] = [
                  {
                    label: 'Devis envoyé',
                    checked: hasQuoteSent,
                    linkText: 'Voir',
                    onLinkClick: hasQuoteSent
                      ? () => {
                          const sentQuote = deal.documents?.find(
                            (d) => d.document_type === 'quote' && d.quote?.status === 'envoye'
                          );
                          if (sentQuote?.quote_id) {
                            openTab({
                              type: 'quote',
                              path: `/quotes/${sentQuote.quote_id}`,
                              title: `Devis ${sentQuote.quote?.numero || ''}`,
                              entityId: sentQuote.quote_id,
                            });
                          }
                        }
                      : undefined,
                  },
                  {
                    label: 'Bon de commande reçu',
                    checked: hasPO,
                    linkText: 'Voir',
                    onLinkClick: hasPO
                      ? () => {
                          // Scroll to PO section (or just focus on it)
                          const poSection = document.querySelector('[data-section="po"]');
                          poSection?.scrollIntoView({ behavior: 'smooth' });
                        }
                      : undefined,
                  },
                ];

                return <AdminChecklist items={checklistItems} />;
              })()}
            </ListCard>
          </section>

          {/* Bon de commande (PO) */}
          <section className="flex flex-col gap-3" data-section="po">
            {sectionTitle('Bon de commande')}
            <ListCard className="flex-1 p-5">
              <DealPOUploader dealId={dealId} onUploadComplete={loadPOStatus} />
            </ListCard>
          </section>
        </div>

        {/* Contacts */}
        <section className="flex flex-col gap-3">
          {sectionTitle('Contacts', 'bg-[#0067d6]')}
          <ListCard className="p-5">
            <DealContactsEditor dealId={dealId} onUpdate={loadDeal} />
          </ListCard>
        </section>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          {/* Tags */}
          <section className="flex flex-col gap-3">
            {sectionTitle('Tags', undefined, deal.tags?.length || undefined)}
            <ListCard className="flex flex-1 flex-col gap-3 p-5">
              <div className="flex flex-wrap gap-2">
                {deal.tags && deal.tags.length > 0 ? (
                  deal.tags.map((t) => (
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

          {/* Badges */}
          <section className="flex flex-col gap-3">
            {sectionTitle('Badges', undefined, deal.badges?.length || undefined)}
            <ListCard className="flex flex-1 flex-col gap-3 p-5">
              <div className="flex flex-wrap gap-2">
                {deal.badges && deal.badges.length > 0 ? (
                  deal.badges.map((b) => {
                    const isAutomatic = b.badge === 'EN RETARD';
                    return (
                      <Badge
                        key={b.badge}
                        variant={b.variant as any || 'gray'}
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
                existingBadges={deal.badges?.map(b => b.badge) || []}
              />
            </ListCard>
          </section>
        </div>

        {/* Rendez-vous */}
        <ListCard className="p-5">
          <EntityAppointmentsSection entityType="deal" entityId={dealId} />
        </ListCard>

        {/* E-mails */}
        <ListCard className="p-5">
          <EntityEmailsSection entityType="deal" entityId={dealId} />
        </ListCard>

        {/* Taches */}
        <ListCard className="p-5">
          <EntityTasksSection
            entityType="deal"
            entityId={dealId}
            entityName={deal.title}
          />
        </ListCard>
      </div>

      {/* Modal de création de proposition */}
      <StructureTemplateModal
        isOpen={showProposalModal}
        onClose={() => setShowProposalModal(false)}
        dealId={dealId}
        clientId={deal.client_id || undefined}
        onCreated={handleProposalCreated}
      />

      {/* Modal de création de brief */}
      <CreateBriefModal
        isOpen={showBriefModal}
        onClose={() => setShowBriefModal(false)}
        dealId={dealId}
        dealTitle={deal.title}
        onCreated={handleBriefCreated}
      />
    </div>
  );
}
