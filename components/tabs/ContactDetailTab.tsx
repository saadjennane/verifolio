'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { applySoleContactRuleForContact } from '@/lib/contacts/sole-contact';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { Mail, Phone } from 'lucide-react';
import { Button } from '@/components/ui';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { InitialsAvatar, ListCard, NameAvatar, RoleTags, StatusCell, TitleCell } from '@/components/ui/list-kit';
import { EntityTasksSection } from '@/components/tasks/EntityTasksSection';
import type { Contact } from '@/lib/types/contacts';
import { DEAL_MISSION_STATUSES } from '@/lib/constants/statuses';

function formatContactName(contact: Contact): string {
  const parts: string[] = [];
  if (contact.civilite) parts.push(contact.civilite);
  if (contact.prenom) parts.push(contact.prenom);
  parts.push(contact.nom);
  return parts.join(' ');
}

interface ContactDetailTabProps {
  contactId: string;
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
  client: { id: string; nom: string; type: string } | null;
}

interface DealItem {
  id: string;
  title: string;
  status: string;
  estimated_amount: number | null;
  client: { id: string; nom: string } | null;
}

interface MissionItem {
  id: string;
  title: string;
  status: string;
  client: { id: string; nom: string } | null;
}

type TabId = 'infos' | 'deals' | 'missions';


export function ContactDetailTab({ contactId }: ContactDetailTabProps) {
  const { openTab, closeTab, tabs, activeTabId, updateTabTitle } = useTabsStore();
  const [contact, setContact] = useState<Contact | null>(null);
  const [clientContacts, setClientContacts] = useState<ClientContact[]>([]);
  const [deals, setDeals] = useState<DealItem[]>([]);
  const [missions, setMissions] = useState<MissionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('infos');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetchContact();
  }, [contactId]);

  async function fetchContact() {
    const supabase = createClient();

    // Fetch contact with client links
    const { data: contactData, error: contactError } = await supabase
      .from('contacts')
      .select(`
        *,
        client_links:client_contacts(
          id,
          role,
          is_primary,
          handles_billing,
          handles_commercial,
          handles_ops,
          handles_management,
          preferred_channel,
          client:clients(id, nom, type)
        )
      `)
      .eq('id', contactId)
      .single();

    if (contactError || !contactData) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setContact(contactData);

    // Convert client_links
    const links = contactData.client_links;
    if (links) {
      const clientContactsList = (Array.isArray(links) ? links : [links]) as ClientContact[];
      setClientContacts(clientContactsList);
    }

    // Update tab title
    const displayName = formatContactName(contactData);
    updateTabTitle(
      useTabsStore.getState().tabs.find((t) => t.entityId === contactId)?.id || '',
      displayName
    );

    // Fetch deals linked to this contact
    const { data: dealContacts } = await supabase
      .from('deal_contacts')
      .select(`
        deal:deals(
          id,
          title,
          status,
          estimated_amount,
          client:clients(id, nom)
        )
      `)
      .eq('contact_id', contactId);

    if (dealContacts) {
      const dealsList = dealContacts
        .map((dc) => {
          // Supabase returns nested relations as arrays
          const dealData = Array.isArray(dc.deal) ? dc.deal[0] : dc.deal;
          if (!dealData) return null;
          // Handle client array from Supabase join
          const clientData = Array.isArray(dealData.client) ? dealData.client[0] : dealData.client;
          return {
            id: dealData.id,
            title: dealData.title,
            status: dealData.status,
            estimated_amount: dealData.estimated_amount,
            client: clientData || null,
          } as DealItem;
        })
        .filter((d): d is DealItem => d !== null);
      setDeals(dealsList);
    }

    // Fetch missions linked to this contact
    const { data: missionContacts } = await supabase
      .from('mission_contacts')
      .select(`
        mission:missions(
          id,
          title,
          status,
          client:clients(id, nom)
        )
      `)
      .eq('contact_id', contactId);

    if (missionContacts) {
      const missionsList = missionContacts
        .map((mc) => {
          // Supabase returns nested relations as arrays
          const missionData = Array.isArray(mc.mission) ? mc.mission[0] : mc.mission;
          if (!missionData) return null;
          // Handle client array from Supabase join
          const clientData = Array.isArray(missionData.client) ? missionData.client[0] : missionData.client;
          return {
            id: missionData.id,
            title: missionData.title,
            status: missionData.status,
            client: clientData || null,
          } as MissionItem;
        })
        .filter((m): m is MissionItem => m !== null);
      setMissions(missionsList);
    }

    setLoading(false);
  }

  const handleBackToContacts = () => {
    openTab({ type: 'contacts', path: '/contacts', title: 'Contacts' }, true);
  };

  const handleClientClick = (client: { id: string; nom: string }) => {
    openTab({
      type: 'client',
      path: `/clients/${client.id}`,
      title: client.nom,
      entityId: client.id,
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
      type: 'edit-contact',
      path: `/contacts/${contactId}/edit`,
      title: 'Modifier le contact',
      entityId: contactId,
    }, true);
  };

  const handleDeleteContact = async () => {
    if (!contact) return;

    setDeleting(true);
    const supabase = createClient();

    const { error } = await supabase
      .from('contacts')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', contact.id)
      .is('deleted_at', null);

    if (error) {
      console.error('Error deleting contact:', error);
      setDeleting(false);
      setShowDeleteConfirm(false);
      return;
    }

    // The client's remaining contact may now be the only one
    await applySoleContactRuleForContact(supabase, contact.id);

    const currentTab = tabs.find((t) => t.id === activeTabId);
    if (currentTab) {
      closeTab(currentTab.id);
    }
    openTab({ type: 'contacts', path: '/contacts', title: 'Contacts' }, true);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-500">
        <p className="text-lg mb-4">Contact non trouvé</p>
        <button onClick={handleBackToContacts} className="text-blue-600 hover:text-blue-700">
          Retour aux contacts
        </button>
      </div>
    );
  }

  const tabItems: { id: TabId; label: string; count?: number }[] = [
    { id: 'infos', label: 'Informations' },
    { id: 'deals', label: 'Deals', count: deals.length },
    { id: 'missions', label: 'Missions', count: missions.length },
  ];

  const name = contact ? formatContactName(contact) : '';
  const plain = contact ? [contact.prenom, contact.nom].filter(Boolean).join(' ') : '';
  const mainLink = clientContacts.find((cc) => cc.is_primary) ?? clientContacts[0];

  const statusCell = (status: string) => {
    const def = DEAL_MISSION_STATUSES[status];
    return <StatusCell tone={def?.tone ?? 'draft'} label={def?.label ?? status} />;
  };

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <button onClick={handleBackToContacts} className="w-fit text-sm text-muted-foreground hover:text-foreground">
            ← Contacts
          </button>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              {plain && <InitialsAvatar name={plain} size="lg" />}
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="truncate text-2xl font-bold text-foreground">{name}</h1>
                <p className="truncate text-sm text-muted-foreground">
                  {[mainLink?.role, mainLink?.client?.nom].filter(Boolean).join(' · ') || 'Rattaché à aucun client'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {contact?.email && (
                <a href={`mailto:${contact.email}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm text-foreground hover:bg-muted">
                  <Mail className="h-4 w-4" aria-hidden="true" /> E-mail
                </a>
              )}
              {contact?.telephone && (
                <a href={`tel:${contact.telephone.replace(/\s/g, '')}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm text-foreground hover:bg-muted">
                  <Phone className="h-4 w-4" aria-hidden="true" /> Appeler
                </a>
              )}
              <Button onClick={handleEdit}>Modifier</Button>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="Sections" className="inline-flex w-fit rounded-lg border border-border bg-muted p-0.5">
          {tabItems.map((tab) => (
            <button
              key={tab.id}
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

        {activeTab === 'infos' && (
          <div className="flex flex-col gap-8">
            {/* Coordonnées */}
            <section className="flex flex-col gap-3">
              <h2 className="text-[15px] font-semibold text-foreground">Coordonnées</h2>
              <ListCard className="grid grid-cols-1 gap-x-8 gap-y-4 p-5 sm:grid-cols-2">
                {[
                  ['Civilité', contact?.civilite],
                  ['Prénom', contact?.prenom],
                  ['Nom', contact?.nom],
                  ['E-mail', contact?.email],
                  ['Téléphone', contact?.telephone],
                ].map(([label, value]) => (
                  <div key={label as string} className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">{label}</span>
                    <span className="truncate text-sm font-medium text-foreground">{value || '—'}</span>
                  </div>
                ))}
              </ListCard>
            </section>

            {/* Clients */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#0067d6]" />
                <h2 className="text-[15px] font-semibold text-foreground">Clients</h2>
                <span className="text-[13px] text-muted-foreground">{clientContacts.length}</span>
              </div>
              {clientContacts.length > 0 ? (
                <ListCard>
                  <Table className="table-fixed">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Client</TableHead>
                        <TableHead className="w-[28%]">Fonction</TableHead>
                        <TableHead className="w-[34%]">Rôles</TableHead>
                        <TableHead className="w-24">Canal</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {clientContacts.map((cc) => {
                        const client = cc.client;
                        if (!client) return null;
                        return (
                          <TableRow key={cc.id} onClick={() => handleClientClick(client)} className="cursor-pointer">
                            <TableCell><NameAvatar name={client.nom} /></TableCell>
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
                <ListCard className="p-6 text-center text-sm text-muted-foreground">Ce contact n&apos;est lié à aucun client</ListCard>
              )}
            </section>

            {/* Zone de danger */}
            <section className="flex flex-col gap-3">
              <h2 className="text-[15px] font-semibold text-foreground">Suppression</h2>
              <ListCard className="flex flex-wrap items-center justify-between gap-4 p-5">
                <p className="text-sm text-muted-foreground">
                  Le contact sera envoyé dans la corbeille. Vous pourrez le restaurer pendant 30 jours.
                </p>
                <Button variant="danger" onClick={() => setShowDeleteConfirm(true)}>
                  Supprimer ce contact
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
                    <TableHead className="w-[28%]">Client</TableHead>
                    <TableHead className="w-32 text-center">Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deals.map((deal) => (
                    <TableRow key={deal.id} onClick={() => handleDealClick(deal)} className="cursor-pointer">
                      <TableCell><TitleCell title={deal.title} /></TableCell>
                      <TableCell><NameAvatar name={deal.client?.nom} /></TableCell>
                      {statusCell(deal.status)}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ListCard>
          ) : (
            <ListCard className="p-8 text-center text-muted-foreground">Aucun deal lié à ce contact</ListCard>
          )
        )}

        {activeTab === 'missions' && (
          missions.length > 0 ? (
            <ListCard>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Mission</TableHead>
                    <TableHead className="w-[28%]">Client</TableHead>
                    <TableHead className="w-32 text-center">Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {missions.map((mission) => (
                    <TableRow key={mission.id} onClick={() => handleMissionClick(mission)} className="cursor-pointer">
                      <TableCell><TitleCell title={mission.title} /></TableCell>
                      <TableCell><NameAvatar name={mission.client?.nom} /></TableCell>
                      {statusCell(mission.status)}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ListCard>
          ) : (
            <ListCard className="p-8 text-center text-muted-foreground">Aucune mission liée à ce contact</ListCard>
          )
        )}

        {/* Section Taches */}
        {contact && (
          <ListCard className="p-5">
            <div>
              <EntityTasksSection
                entityType="contact"
                entityId={contact.id}
                entityName={formatContactName(contact)}
              />
            </div>
          </ListCard>
        )}

        {/* Modal de confirmation de suppression */}
        {showDeleteConfirm && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-md mx-4 shadow-xl">
              <h3 className="text-lg font-medium text-gray-900 mb-2">Confirmer la suppression</h3>
              <p className="text-sm text-gray-500 mb-4">
                Êtes-vous sûr de vouloir supprimer le contact{' '}
                <strong>{contact ? formatContactName(contact) : ''}</strong> ?
              </p>
              <div className="flex gap-3 justify-end">
                <Button variant="secondary" onClick={() => setShowDeleteConfirm(false)} disabled={deleting}>
                  Annuler
                </Button>
                <Button variant="danger" onClick={handleDeleteContact} loading={deleting}>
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
