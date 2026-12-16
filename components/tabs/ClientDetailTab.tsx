'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { Button } from '@/components/ui';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { InitialsAvatar, ListCard, RoleTags, StatusCell, TitleCell, formatMoney } from '@/components/ui/list-kit';
import { EntityTasksSection } from '@/components/tasks/EntityTasksSection';
import { EntityEmailsSection } from '@/components/inbox/EntityEmailsSection';
import { EntityAppointmentsSection } from '@/components/calendar/EntityAppointmentsSection';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { Mail, Phone } from 'lucide-react';
import { AdvanceButton } from '@/components/payments/AdvanceButton';
import { PaymentsManager } from '@/components/payments/PaymentsManager';
import type { Client } from '@/lib/supabase/types';
import type { CustomField } from '@/lib/types/settings';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { DEAL_MISSION_STATUSES, STATUS_TONE_TEXT } from '@/lib/constants/statuses';

interface ClientDetailTabProps {
  clientId: string;
}

interface Balance {
  total_facture: number;
  total_paye: number;
  total_restant: number;
}

interface ClientContact {
  id: string;
  role: string | null;
  is_primary: boolean;
  handles_billing: boolean;
  handles_commercial: boolean;
  handles_ops: boolean;
  handles_management: boolean;
  preferred_channel: 'email' | 'phone' | null;
  contact: { id: string; nom: string; prenom: string | null; email: string | null; telephone: string | null } | null;
}

interface DealItem {
  id: string;
  title: string;
  status: string;
  estimated_amount: number | null;
}

interface MissionItem {
  id: string;
  title: string;
  status: string;
}

type TabId = 'infos' | 'deals' | 'missions';

export function ClientDetailTab({ clientId }: ClientDetailTabProps) {
  const { openTab, closeTab, tabs, activeTabId, updateTabTitle } = useTabsStore();
  const [client, setClient] = useState<Client | null>(null);
  const [balance, setBalance] = useState<Balance | null>(null);
  // Avances reçues pas encore rattachées à une facture
  const [openAdvances, setOpenAdvances] = useState(0);
  const [clientContacts, setClientContacts] = useState<ClientContact[]>([]);
  const [deals, setDeals] = useState<DealItem[]>([]);
  const [missions, setMissions] = useState<MissionItem[]>([]);
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('infos');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});

  useEffect(() => {
    fetchClient();
  }, [clientId]);

  async function fetchClient() {
    const supabase = createClient();

    const [clientRes, balanceRes, currencyRes, contactsRes, advancesRes] = await Promise.all([
      supabase.from('clients').select('*').eq('id', clientId).maybeSingle(),
      supabase.from('client_balances').select('*').eq('client_id', clientId).maybeSingle(),
      fetch('/api/settings/currency').then(r => r.json()),
      supabase
        .from('client_contacts')
        .select(`
          *,
          contact:contacts(id, nom, prenom, email, telephone)
        `)
        .eq('client_id', clientId),
      supabase
        .from('payments')
        .select('amount')
        .eq('client_id', clientId)
        .eq('payment_type', 'advance')
        .is('invoice_id', null),
    ]);

    if (clientRes.error || !clientRes.data) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setClient(clientRes.data);
    if (balanceRes.data) {
      setBalance(balanceRes.data);
    }
    if (currencyRes.data?.currency) {
      setCurrency(currencyRes.data.currency);
    }
    setOpenAdvances((advancesRes.data ?? []).reduce((sum, p) => sum + Number(p.amount || 0), 0));
    if (contactsRes.data) {
      setClientContacts(contactsRes.data);
    }

    // Update tab title
    updateTabTitle(
      useTabsStore.getState().tabs.find(t => t.entityId === clientId)?.id || '',
      clientRes.data.nom
    );

    // Fetch deals for this client
    const { data: dealsData } = await supabase
      .from('deals')
      .select('id, title, status, estimated_amount')
      .eq('client_id', clientId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (dealsData) {
      setDeals(dealsData);
    }

    // Fetch missions for this client
    const { data: missionsData } = await supabase
      .from('missions')
      .select('id, title, status')
      .eq('client_id', clientId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (missionsData) {
      setMissions(missionsData);
    }

    // Get user for fetching custom fields
    const { data: { user } } = await supabase.auth.getUser();

    // Fetch custom fields for clients
    if (user) {
      const { data: fields } = await supabase
        .from('custom_fields')
        .select('*')
        .eq('user_id', user.id)
        .eq('scope', 'client')
        .eq('is_active', true)
        .order('created_at');

      if (fields && fields.length > 0) {
        console.log('[ClientDetailTab] Loaded custom fields:', fields);
        setCustomFields(fields);

        // Fetch values for these fields
        const { data: values, error: valuesError } = await supabase
          .from('custom_field_values')
          .select('field_id, value_text')
          .eq('entity_type', 'client')
          .eq('entity_id', clientId)
          .in('field_id', fields.map(f => f.id));

        console.log('[ClientDetailTab] Fetched values:', { values, valuesError, clientId });

        if (values) {
          const valueMap: Record<string, string> = {};
          for (const v of values) {
            valueMap[v.field_id] = v.value_text || '';
          }
          console.log('[ClientDetailTab] Value map:', valueMap);
          setFieldValues(valueMap);
        }
      }
    }

    setLoading(false);
  }

  const handleBackToCompanies = () => {
    openTab({ type: 'companies', path: '/companies', title: 'Entreprises' }, true);
  };

  const handleContactClick = (contact: { id: string; nom: string; prenom: string | null }) => {
    const displayName = contact.prenom ? `${contact.prenom} ${contact.nom}` : contact.nom;
    openTab({
      type: 'contact',
      path: `/contacts/${contact.id}`,
      title: displayName,
      entityId: contact.id,
    }, true);
  };

  const handleDealClick = (deal: DealItem) => {
    openTab({
      type: 'deal',
      path: `/deals/${deal.id}`,
      title: deal.title,
      entityId: deal.id,
    }, true);
  };

  const handleMissionClick = (mission: MissionItem) => {
    openTab({
      type: 'mission',
      path: `/missions/${mission.id}`,
      title: mission.title,
      entityId: mission.id,
    }, true);
  };

  const handleEdit = () => {
    openTab({
      type: 'edit-company',
      path: `/companies/${clientId}/edit`,
      title: 'Modifier',
      entityId: clientId,
    }, true);
  };

  const handleNewContact = () => {
    openTab(
      { type: 'new-contact', path: '/contacts/new', title: 'Nouveau contact' },
      true
    );
  };

  const handleDeleteClient = async () => {
    if (!client) return;

    setDeleting(true);
    const supabase = createClient();

    const { error } = await supabase
      .from('clients')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', client.id)
      .is('deleted_at', null);

    if (error) {
      console.error('Error deleting client:', error);
      setDeleting(false);
      setShowDeleteConfirm(false);
      return;
    }

    const currentTab = tabs.find((t) => t.id === activeTabId);
    if (currentTab) {
      closeTab(currentTab.id);
    }
    openTab({ type: 'companies', path: '/companies', title: 'Entreprises' }, true);
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">Chargement…</div>
    );
  }

  if (notFound) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-muted-foreground">
        <p className="text-lg">Client non trouvé</p>
        <button onClick={handleBackToCompanies} className="text-sm text-foreground underline-offset-4 hover:underline">
          Retour aux entreprises
        </button>
      </div>
    );
  }

  const tabItems: { id: TabId; label: string; count?: number }[] = [
    { id: 'infos', label: 'Informations' },
    { id: 'deals', label: 'Deals', count: deals.length },
    { id: 'missions', label: 'Missions', count: missions.length },
  ];

  const symbol = getCurrencySymbol(currency);
  const relation = client as (Client & { is_client?: boolean; is_supplier?: boolean }) | null;
  const subtitle = [
    client?.type === 'entreprise' ? 'Entreprise' : 'Particulier',
    relation?.is_client ? 'Client' : null,
    relation?.is_supplier ? 'Fournisseur' : null,
  ].filter(Boolean).join(' · ');

  // Main contact first
  const sortedContacts = [...clientContacts]
    .filter((cc) => cc.contact)
    .sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary));

  const infoFields: { key: string; label: string; value: string | null | undefined; wide?: boolean }[] = [
    { key: 'nom', label: 'Nom', value: client?.nom },
    { key: 'type', label: 'Type', value: client?.type === 'entreprise' ? 'Entreprise' : 'Particulier' },
    ...(client?.email ? [{ key: 'email', label: 'E-mail', value: client.email }] : []),
    ...(client?.telephone ? [{ key: 'telephone', label: 'Téléphone', value: client.telephone }] : []),
    ...(client?.adresse ? [{ key: 'adresse', label: 'Adresse', value: client.adresse, wide: true }] : []),
    // Champs personnalisés
    ...customFields
      .filter((field) => fieldValues[field.id])
      .map((field) => ({ key: field.id, label: field.label, value: fieldValues[field.id] })),
  ];

  const statusCell = (status: string) => {
    const def = DEAL_MISSION_STATUSES[status];
    return <StatusCell tone={def?.tone ?? 'draft'} label={def?.label ?? status} />;
  };

  const sectionTitle = (label: string, bar?: string, count?: number, action?: ReactNode) => (
    <div className="flex items-center gap-3">
      {bar && <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />}
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
      {count !== undefined && <span className="text-[13px] text-muted-foreground">{count}</span>}
      {action && <div className="ml-auto">{action}</div>}
    </div>
  );

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <button onClick={handleBackToCompanies} className="w-fit text-sm text-muted-foreground hover:text-foreground">
            ← Entreprises
          </button>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              {client && <ClientLogo name={client.nom} logoUrl={client.logo_url} />}
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="truncate text-2xl font-bold text-foreground">{client?.nom}</h1>
                <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {client?.email && (
                <a href={`mailto:${client.email}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm text-foreground hover:bg-muted">
                  <Mail className="h-4 w-4" aria-hidden="true" /> E-mail
                </a>
              )}
              {client?.telephone && (
                <a href={`tel:${client.telephone.replace(/\s/g, '')}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm text-foreground hover:bg-muted">
                  <Phone className="h-4 w-4" aria-hidden="true" /> Appeler
                </a>
              )}
              <AdvanceButton clientId={clientId} currency={currency} onSaved={fetchClient} />
              <Button onClick={handleEdit}>Modifier</Button>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="Sections" className="inline-flex w-fit rounded-lg border border-border bg-muted p-0.5">
          {tabItems.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`h-8 rounded-md px-3 text-[13px] font-medium transition-colors ${
                activeTab === tab.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className="ml-1.5 text-muted-foreground">{tab.count}</span>
              )}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === 'infos' && (
          <div className="flex flex-col gap-8">
            {/* Solde client */}
            {balance && (
              <section className="flex flex-col gap-3">
                {sectionTitle('Solde client')}
                <ListCard className={`grid grid-cols-1 divide-y divide-border sm:divide-x sm:divide-y-0 ${openAdvances > 0 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                  {[
                    { label: 'Facturé', value: balance.total_facture, className: 'text-foreground' },
                    { label: 'Payé', value: balance.total_paye, className: STATUS_TONE_TEXT.done },
                    {
                      label: 'Restant',
                      value: balance.total_restant,
                      className: Number(balance.total_restant) > 0 ? STATUS_TONE_TEXT.progress : 'text-muted-foreground',
                    },
                    ...(openAdvances > 0
                      ? [{ label: 'Avances non affectées', value: openAdvances, className: STATUS_TONE_TEXT.done }]
                      : []),
                  ].map((item) => (
                    <div key={item.label} className="flex flex-col gap-0.5 p-5">
                      <span className="text-xs text-muted-foreground">{item.label}</span>
                      <span className={`text-lg font-semibold tabular-nums ${item.className}`}>
                        {formatMoney(Number(item.value), symbol)}
                      </span>
                    </div>
                  ))}
                </ListCard>
              </section>
            )}

            {/* Avances reçues : modification et suppression */}
            <section className="flex flex-col gap-3">
              {sectionTitle('Avances reçues', 'bg-[#00c875]')}
              <PaymentsManager
                filters={[{ client_id: clientId, payment_type: 'advance' }]}
                currency={currency}
                showInvoice
                showMission
                emptyMessage="Aucune avance enregistrée"
                onChanged={fetchClient}
                reloadKey={openAdvances}
              />
            </section>

            {/* Informations client */}
            <section className="flex flex-col gap-3">
              {sectionTitle('Informations')}
              <ListCard className="grid grid-cols-1 gap-x-8 gap-y-4 p-5 sm:grid-cols-2">
                {infoFields.map((field) => (
                  <div key={field.key} className={`flex min-w-0 flex-col gap-0.5 ${field.wide ? 'sm:col-span-2' : ''}`}>
                    <span className="text-xs text-muted-foreground">{field.label}</span>
                    <span className={`text-sm font-medium text-foreground ${field.wide ? 'whitespace-pre-line' : 'truncate'}`}>
                      {field.value || '—'}
                    </span>
                  </div>
                ))}
              </ListCard>
            </section>

            {/* Contacts liés */}
            <section className="flex flex-col gap-3">
              {sectionTitle(
                'Contacts',
                'bg-[#0067d6]',
                sortedContacts.length,
                <Button variant="secondary" size="sm" onClick={handleNewContact}>+ Ajouter</Button>
              )}
              {sortedContacts.length > 0 ? (
                <ListCard>
                  <Table className="table-fixed">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Contact</TableHead>
                        <TableHead className="w-[22%]">Fonction</TableHead>
                        <TableHead className="w-[30%]">Rôles</TableHead>
                        <TableHead className="w-24">Canal</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedContacts.map((cc) => {
                        const contact = cc.contact;
                        if (!contact) return null;
                        const displayName = contact.prenom ? `${contact.prenom} ${contact.nom}` : contact.nom;
                        return (
                          <TableRow key={cc.id} onClick={() => handleContactClick(contact)} className="cursor-pointer">
                            <TableCell>
                              <div className="flex min-w-0 items-center gap-2.5">
                                <InitialsAvatar name={displayName} />
                                <TitleCell
                                  title={displayName}
                                  subtitle={[contact.email, contact.telephone].filter(Boolean).join(' · ') || undefined}
                                />
                              </div>
                            </TableCell>
                            <TableCell className="truncate text-muted-foreground">{cc.role || '—'}</TableCell>
                            <TableCell><RoleTags roles={cc} /></TableCell>
                            <TableCell className="text-muted-foreground">
                              {cc.preferred_channel === 'email' ? 'E-mail' : cc.preferred_channel === 'phone' ? 'Téléphone' : '—'}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </ListCard>
              ) : (
                <ListCard className="p-6 text-center text-sm text-muted-foreground">Aucun contact lié à ce client</ListCard>
              )}
            </section>

            {/* Zone de danger */}
            <section className="flex flex-col gap-3">
              {sectionTitle('Suppression')}
              <ListCard className="flex flex-wrap items-center justify-between gap-4 p-5">
                <p className="text-sm text-muted-foreground">
                  Le client sera envoyé dans la corbeille. Vous pourrez le restaurer pendant 30 jours.
                </p>
                <Button variant="danger" onClick={() => setShowDeleteConfirm(true)}>
                  Supprimer ce client
                </Button>
              </ListCard>
            </section>
          </div>
        )}

        {activeTab === 'deals' && (
          deals.length > 0 ? (
            <ListCard>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Deal</TableHead>
                    <TableHead className="w-36 text-right">Montant estimé</TableHead>
                    <TableHead className="w-32 text-center">Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deals.map((deal) => (
                    <TableRow key={deal.id} onClick={() => handleDealClick(deal)} className="cursor-pointer">
                      <TableCell><TitleCell title={deal.title} /></TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(deal.estimated_amount || null, symbol)}
                      </TableCell>
                      {statusCell(deal.status)}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ListCard>
          ) : (
            <ListCard className="p-8 text-center text-muted-foreground">Aucun deal pour ce client</ListCard>
          )
        )}

        {activeTab === 'missions' && (
          missions.length > 0 ? (
            <ListCard>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Mission</TableHead>
                    <TableHead className="w-32 text-center">Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {missions.map((mission) => (
                    <TableRow key={mission.id} onClick={() => handleMissionClick(mission)} className="cursor-pointer">
                      <TableCell><TitleCell title={mission.title} /></TableCell>
                      {statusCell(mission.status)}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ListCard>
          ) : (
            <ListCard className="p-8 text-center text-muted-foreground">Aucune mission pour ce client</ListCard>
          )
        )}

        {/* Rendez-vous, e-mails, tâches */}
        {client && (
          <ListCard className="p-5">
            <EntityAppointmentsSection entityType="client" entityId={client.id} />
          </ListCard>
        )}

        {client && (
          <ListCard className="p-5">
            <EntityEmailsSection entityType="client" entityId={client.id} />
          </ListCard>
        )}

        {client && (
          <ListCard className="p-5">
            <EntityTasksSection
              entityType="client"
              entityId={client.id}
              entityName={client.nom}
            />
          </ListCard>
        )}

        {/* Modal de confirmation de suppression */}
        {showDeleteConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="mx-4 max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
              <h3 className="mb-2 text-lg font-semibold text-foreground">Confirmer la suppression</h3>
              <p className="mb-4 text-sm text-muted-foreground">
                Êtes-vous sûr de vouloir supprimer le client{' '}
                <strong className="text-foreground">{client?.nom}</strong> ?
              </p>
              <div className="flex justify-end gap-3">
                <Button variant="secondary" onClick={() => setShowDeleteConfirm(false)} disabled={deleting}>
                  Annuler
                </Button>
                <Button variant="danger" onClick={handleDeleteClient} loading={deleting}>
                  Supprimer
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Logo du client s'il existe et se charge, sinon ses initiales */
function ClientLogo({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!logoUrl || failed) return <InitialsAvatar name={name} size="lg" />;
  return (
    <span className="flex h-14 w-14 flex-none items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoUrl} alt={`Logo de ${name}`} className="h-full w-full object-contain p-1" onError={() => setFailed(true)} />
    </span>
  );
}
