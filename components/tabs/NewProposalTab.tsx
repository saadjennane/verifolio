'use client';

import { useState, useEffect } from 'react';
import { Button, Input, Select, Checkbox } from '@/components/ui';
import { InitialsAvatar, ListCard } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import type { ProposalTemplate } from '@/lib/types/proposals';

// ============================================================================
// Types
// ============================================================================

interface Deal {
  id: string;
  title: string;
  status: string;
  client_id: string | null;
  client?: {
    id: string;
    nom: string;
    type: string;
  } | null;
}

interface Client {
  id: string;
  nom: string;
  type: string;
  email?: string;
  telephone?: string;
}

interface Contact {
  id: string;
  nom: string;
  prenom: string | null;
  email: string | null;
  telephone: string | null;
}

interface ClientContact {
  contact_id: string;
  contact: Contact;
  role: string | null;
  is_primary: boolean;
}

type WizardPage = 1 | 2;

interface NewProposalTabProps {
  dealId?: string;
}

// ============================================================================
// Component
// ============================================================================

export function NewProposalTab({ dealId: initialDealId }: NewProposalTabProps = {}) {
  const { openTab, closeTab, activeTabId } = useTabsStore();

  // Wizard state
  const [currentPage, setCurrentPage] = useState<WizardPage>(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');

  // Data lists
  const [deals, setDeals] = useState<Deal[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientContacts, setClientContacts] = useState<ClientContact[]>([]);
  const [templates, setTemplates] = useState<ProposalTemplate[]>([]);

  // Page 1 selections
  const [selectedDealId, setSelectedDealId] = useState(initialDealId || '');
  const [selectedDeal, setSelectedDeal] = useState<Deal | null>(null);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);

  // Page 2 selections
  const [creationMode, setCreationMode] = useState<'template' | 'blank' | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');

  // Inline forms state
  const [showQuickDeal, setShowQuickDeal] = useState(false);
  const [showQuickClient, setShowQuickClient] = useState(false);
  const [showQuickContact, setShowQuickContact] = useState(false);
  const [quickDealTitle, setQuickDealTitle] = useState('');
  const [quickClientData, setQuickClientData] = useState({ nom: '', type: 'entreprise', email: '', telephone: '' });
  const [quickContactData, setQuickContactData] = useState({ nom: '', prenom: '', email: '', telephone: '' });
  const [savingQuickDeal, setSavingQuickDeal] = useState(false);
  const [savingQuickClient, setSavingQuickClient] = useState(false);
  const [savingQuickContact, setSavingQuickContact] = useState(false);

  // ============================================================================
  // Load initial data
  // ============================================================================

  useEffect(() => {
    const loadInitialData = async () => {
      try {
        const [dealsRes, clientsRes, templatesRes] = await Promise.all([
          fetch('/api/deals'),
          fetch('/api/clients'),
          fetch('/api/proposals/templates'),
        ]);

        const [dealsData, clientsData, templatesData] = await Promise.all([
          dealsRes.json(),
          clientsRes.json(),
          templatesRes.json(),
        ]);

        const activeDeals = (dealsData.deals || []).filter(
          (d: Deal) => !['lost', 'archived'].includes(d.status)
        );
        setDeals(activeDeals);
        setClients(clientsData.data || []);
        setTemplates(templatesData.data || []);

        // Pré-sélectionner le deal initial
        if (initialDealId) {
          const deal = activeDeals.find((d: Deal) => d.id === initialDealId);
          if (deal) {
            setSelectedDeal(deal);
            setSelectedDealId(deal.id);
            if (deal.client_id && deal.client) {
              setSelectedClientId(deal.client_id);
              setSelectedClient(deal.client);
            }
          }
        }
      } catch {
        setError('Erreur de chargement');
      } finally {
        setIsLoading(false);
      }
    };

    loadInitialData();
  }, [initialDealId]);

  // ============================================================================
  // Load client contacts when client changes
  // ============================================================================

  useEffect(() => {
    if (!selectedClientId) {
      setClientContacts([]);
      setSelectedContactIds([]);
      return;
    }

    const loadClientContacts = async () => {
      try {
        const res = await fetch(`/api/clients/${selectedClientId}/contacts`);
        const data = await res.json();
        const contacts = data.data || [];
        setClientContacts(contacts);
        // Tous cochés par défaut
        setSelectedContactIds(contacts.map((cc: ClientContact) => cc.contact_id));
      } catch {
        console.error('Erreur chargement contacts');
      }
    };

    loadClientContacts();
  }, [selectedClientId]);

  // ============================================================================
  // Handlers - Deal selection
  // ============================================================================

  const handleDealChange = (dealId: string) => {
    setSelectedDealId(dealId);
    const deal = deals.find((d) => d.id === dealId);
    setSelectedDeal(deal || null);

    // Si le deal a un client, le sélectionner automatiquement
    if (deal?.client_id && deal.client) {
      setSelectedClientId(deal.client_id);
      setSelectedClient(deal.client);
    } else {
      setSelectedClientId('');
      setSelectedClient(null);
    }
  };

  const handleCreateQuickDeal = async () => {
    if (!quickDealTitle.trim()) return;

    setSavingQuickDeal(true);
    try {
      // On crée un deal sans client - le client sera ajouté après
      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: quickDealTitle.trim(),
          client_id: selectedClientId || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erreur création deal');
        return;
      }

      const newDeal = data.deal;
      setDeals((prev) => [newDeal, ...prev]);
      setSelectedDealId(newDeal.id);
      setSelectedDeal(newDeal);
      setShowQuickDeal(false);
      setQuickDealTitle('');
    } catch {
      setError('Erreur création deal');
    } finally {
      setSavingQuickDeal(false);
    }
  };

  // ============================================================================
  // Handlers - Client selection
  // ============================================================================

  const handleClientChange = async (clientId: string) => {
    setSelectedClientId(clientId);
    const client = clients.find((c) => c.id === clientId);
    setSelectedClient(client || null);

    // Si un deal est sélectionné et n'a pas de client, l'associer
    if (selectedDealId && clientId) {
      await fetch(`/api/deals/${selectedDealId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: clientId }),
      });
      // Mettre à jour le deal local
      setDeals((prev) =>
        prev.map((d) =>
          d.id === selectedDealId
            ? { ...d, client_id: clientId, client: client || undefined }
            : d
        )
      );
      if (selectedDeal) {
        setSelectedDeal({ ...selectedDeal, client_id: clientId, client: client || undefined });
      }
    }
  };

  const handleCreateQuickClient = async () => {
    if (!quickClientData.nom.trim()) return;

    setSavingQuickClient(true);
    try {
      const res = await fetch('/api/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nom: quickClientData.nom.trim(),
          type: quickClientData.type,
          email: quickClientData.email.trim() || undefined,
          telephone: quickClientData.telephone.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erreur création client');
        return;
      }

      const newClient = data.data;
      setClients((prev) => [newClient, ...prev]);
      await handleClientChange(newClient.id);
      setShowQuickClient(false);
      setQuickClientData({ nom: '', type: 'entreprise', email: '', telephone: '' });
    } catch {
      setError('Erreur création client');
    } finally {
      setSavingQuickClient(false);
    }
  };

  // ============================================================================
  // Handlers - Contact management
  // ============================================================================

  const toggleContact = (contactId: string) => {
    setSelectedContactIds((prev) =>
      prev.includes(contactId)
        ? prev.filter((id) => id !== contactId)
        : [...prev, contactId]
    );
  };

  const handleCreateQuickContact = async () => {
    if (!quickContactData.nom.trim()) return;

    setSavingQuickContact(true);
    try {
      // Créer le contact
      const contactRes = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nom: quickContactData.nom.trim(),
          prenom: quickContactData.prenom.trim() || undefined,
          email: quickContactData.email.trim() || undefined,
          telephone: quickContactData.telephone.trim() || undefined,
        }),
      });

      const contactData = await contactRes.json();
      if (!contactRes.ok) {
        setError(contactData.error || 'Erreur création contact');
        return;
      }

      const newContact = contactData.data;

      // Lier au client
      if (selectedClientId) {
        await fetch(`/api/clients/${selectedClientId}/contacts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contact_id: newContact.id }),
        });
      }

      // Ajouter à la liste et sélectionner
      const newClientContact: ClientContact = {
        contact_id: newContact.id,
        contact: newContact,
        role: null,
        is_primary: clientContacts.length === 0,
      };
      setClientContacts((prev) => [...prev, newClientContact]);
      setSelectedContactIds((prev) => [...prev, newContact.id]);
      setShowQuickContact(false);
      setQuickContactData({ nom: '', prenom: '', email: '', telephone: '' });
    } catch {
      setError('Erreur création contact');
    } finally {
      setSavingQuickContact(false);
    }
  };

  // ============================================================================
  // Navigation
  // ============================================================================

  const canGoToPage2 = selectedDealId && selectedClientId;

  const handleNextPage = () => {
    if (canGoToPage2) {
      setCurrentPage(2);
    }
  };

  const handlePrevPage = () => {
    setCurrentPage(1);
  };

  const handleBack = () => {
    if (activeTabId) {
      closeTab(activeTabId);
    }
  };

  // ============================================================================
  // Create proposal
  // ============================================================================

  const handleCreate = async () => {
    if (!selectedDealId || !selectedClientId) {
      setError('Deal et client requis');
      return;
    }

    if (!creationMode) {
      setError('Choisissez un mode de création');
      return;
    }

    if (creationMode === 'template' && !selectedTemplateId) {
      setError('Sélectionnez une template');
      return;
    }

    setIsCreating(true);
    setError('');

    try {
      // Créer la proposition
      const res = await fetch('/api/proposals/v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deal_id: selectedDealId,
          client_id: selectedClientId,
          title: selectedDeal?.title || 'Nouvelle proposition',
          template_id: creationMode === 'template' ? selectedTemplateId : null,
          contact_ids: selectedContactIds,
          blank: creationMode === 'blank',
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Erreur de création');
        return;
      }

      const proposal = data.data;

      // Fermer et ouvrir l'éditeur
      if (activeTabId) {
        closeTab(activeTabId);
      }

      openTab({
        type: 'edit-proposal',
        path: `/proposals/${proposal.id}/edit`,
        title: `Éditer: ${proposal.title}`,
        entityId: proposal.id,
      }, true);
    } catch {
      setError('Erreur de connexion');
    } finally {
      setIsCreating(false);
    }
  };

  // ============================================================================
  // Render
  // ============================================================================

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">Chargement…</div>
    );
  }

  const sectionTitle = (label: string, bar?: string) => (
    <div className="flex items-center gap-3">
      {bar && <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />}
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
    </div>
  );
  const subPanel = 'space-y-3 rounded-lg border border-border bg-muted/50 p-4';
  const selectedNote = 'mt-3 flex items-center gap-3 rounded-lg border border-[#00c875]/40 bg-[#00c875]/10 p-3';
  const choiceRow = (active: boolean) =>
    `flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${
      active ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted/50'
    }`;
  const modeCard = (active: boolean) =>
    `cursor-pointer rounded-xl border-2 p-4 transition-colors ${
      active ? 'border-primary bg-primary/10' : 'border-border hover:border-muted-foreground/40'
    }`;
  const radioDot = (active: boolean) => (
    <div className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
      active ? 'border-primary' : 'border-border'
    }`}>
      {active && <div className="h-3 w-3 rounded-full bg-primary" />}
    </div>
  );
  const stepCircle = (state: 'active' | 'done' | 'todo') =>
    `flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold ${
      state === 'active' ? 'bg-[#0067d6] text-white' : state === 'done' ? 'bg-[#00c875] text-[#1f2024]' : 'bg-muted text-muted-foreground'
    }`;

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-2xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <button
            onClick={handleBack}
            className="w-fit text-sm text-muted-foreground hover:text-foreground"
          >
            ← Retour
          </button>
          <h1 className="text-2xl font-bold text-foreground">Nouvelle proposition</h1>
        </div>

        {/* Progress indicator */}
        <div className="flex items-center gap-4">
          <div className={`flex items-center gap-2 ${currentPage === 1 ? 'text-foreground' : 'text-muted-foreground'}`}>
            <div className={stepCircle(currentPage === 1 ? 'active' : 'done')}>
              {currentPage === 1 ? '1' : '✓'}
            </div>
            <span className="text-sm font-medium">Deal & Contacts</span>
          </div>
          <div className="h-0.5 flex-1 bg-border" />
          <div className={`flex items-center gap-2 ${currentPage === 2 ? 'text-foreground' : 'text-muted-foreground'}`}>
            <div className={stepCircle(currentPage === 2 ? 'active' : 'todo')}>
              2
            </div>
            <span className="text-sm font-medium">Démarrage</span>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {/* ================================================================== */}
        {/* PAGE 1: Deal / Client / Contacts */}
        {/* ================================================================== */}
        {currentPage === 1 && (
          <div className="flex flex-col gap-8">
            {/* Section Deal */}
            <section className="flex flex-col gap-3">
              {sectionTitle('1. Deal', 'bg-[#0067d6]')}
              <ListCard className="p-5">
                {!showQuickDeal ? (
                  <>
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <Select
                          label="Sélectionner un deal"
                          value={selectedDealId}
                          onChange={(e) => handleDealChange(e.target.value)}
                          options={[
                            { value: '', label: 'Choisir un deal...' },
                            ...deals.map((d) => ({
                              value: d.id,
                              label: `${d.title}${d.client?.nom ? ` (${d.client.nom})` : ''}`,
                            })),
                          ]}
                        />
                      </div>
                      <Button variant="outline" onClick={() => setShowQuickDeal(true)}>
                        + Créer
                      </Button>
                    </div>
                    {selectedDeal && (
                      <div className={selectedNote}>
                        <span aria-hidden="true" className="h-4 w-1 flex-none rounded-full bg-[#00c875]" />
                        <p className="text-sm font-medium text-foreground">{selectedDeal.title}</p>
                      </div>
                    )}
                  </>
                ) : (
                  <div className={subPanel}>
                    <p className="text-sm font-medium text-foreground">Créer un deal rapide</p>
                    <Input
                      label="Titre du deal"
                      value={quickDealTitle}
                      onChange={(e) => setQuickDealTitle(e.target.value)}
                      placeholder="Ex: Refonte site web"
                    />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={handleCreateQuickDeal} loading={savingQuickDeal}>
                        Créer
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setShowQuickDeal(false)}>
                        Annuler
                      </Button>
                    </div>
                  </div>
                )}
              </ListCard>
            </section>

            {/* Section Client */}
            <section className="flex flex-col gap-3">
              {sectionTitle('2. Client', 'bg-[#8e4bd0]')}
              <ListCard className="p-5">
                {selectedDeal?.client ? (
                  <div className="flex items-center gap-3">
                    <InitialsAvatar name={selectedDeal.client.nom} />
                    <p className="text-sm text-foreground">
                      <span className="font-medium">Client du deal :</span> {selectedDeal.client.nom}
                      <span className="ml-2 text-muted-foreground">({selectedDeal.client.type})</span>
                    </p>
                  </div>
                ) : (
                  <>
                    {!showQuickClient ? (
                      <>
                        <div className="flex items-end gap-2">
                          <div className="flex-1">
                            <Select
                              label="Sélectionner un client"
                              value={selectedClientId}
                              onChange={(e) => handleClientChange(e.target.value)}
                              options={[
                                { value: '', label: 'Choisir un client...' },
                                ...clients.map((c) => ({
                                  value: c.id,
                                  label: `${c.nom} (${c.type})`,
                                })),
                              ]}
                            />
                          </div>
                          <Button variant="outline" onClick={() => setShowQuickClient(true)}>
                            + Créer
                          </Button>
                        </div>
                        {selectedClient && (
                          <div className={selectedNote}>
                            <span aria-hidden="true" className="h-4 w-1 flex-none rounded-full bg-[#00c875]" />
                            <p className="text-sm font-medium text-foreground">{selectedClient.nom}</p>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className={subPanel}>
                        <p className="text-sm font-medium text-foreground">Créer un client rapide</p>
                        <Input
                          label="Nom"
                          value={quickClientData.nom}
                          onChange={(e) => setQuickClientData({ ...quickClientData, nom: e.target.value })}
                          placeholder="Nom du client"
                        />
                        <Select
                          label="Type"
                          value={quickClientData.type}
                          onChange={(e) => setQuickClientData({ ...quickClientData, type: e.target.value })}
                          options={[
                            { value: 'entreprise', label: 'Entreprise' },
                            { value: 'particulier', label: 'Particulier' },
                          ]}
                        />
                        <div className="grid grid-cols-2 gap-3">
                          <Input
                            label="Email (optionnel)"
                            type="email"
                            value={quickClientData.email}
                            onChange={(e) => setQuickClientData({ ...quickClientData, email: e.target.value })}
                          />
                          <Input
                            label="Téléphone (optionnel)"
                            value={quickClientData.telephone}
                            onChange={(e) => setQuickClientData({ ...quickClientData, telephone: e.target.value })}
                          />
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" onClick={handleCreateQuickClient} loading={savingQuickClient}>
                            Créer
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => setShowQuickClient(false)}>
                            Annuler
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </ListCard>
            </section>

            {/* Section Contacts */}
            <section className="flex flex-col gap-3">
              {sectionTitle('3. Contacts', 'bg-[#00a9a5]')}
              <ListCard className="p-5">
                {!selectedClientId ? (
                  <p className="text-sm text-muted-foreground">Sélectionnez d&apos;abord un client.</p>
                ) : clientContacts.length === 0 ? (
                  <div className="py-4 text-center">
                    <p className="mb-4 text-sm text-muted-foreground">Aucun contact pour ce client.</p>
                    {!showQuickContact && (
                      <Button variant="secondary" onClick={() => setShowQuickContact(true)}>
                        + Créer un contact
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="mb-4 max-h-48 space-y-2 overflow-auto">
                      {clientContacts.map((cc) => (
                        <label
                          key={cc.contact_id}
                          className={choiceRow(selectedContactIds.includes(cc.contact_id))}
                        >
                          <Checkbox
                            label=""
                            checked={selectedContactIds.includes(cc.contact_id)}
                            onChange={() => toggleContact(cc.contact_id)}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium text-foreground">
                                {cc.contact.prenom ? `${cc.contact.prenom} ${cc.contact.nom}` : cc.contact.nom}
                              </span>
                              {cc.is_primary && (
                                <span className="inline-flex h-5 items-center rounded-md bg-[#00c875] px-2 text-[11px] font-medium text-white">
                                  Principal
                                </span>
                              )}
                            </div>
                            {cc.contact.email && (
                              <p className="truncate text-xs text-muted-foreground">{cc.contact.email}</p>
                            )}
                          </div>
                        </label>
                      ))}
                    </div>
                    {!showQuickContact && (
                      <Button size="sm" variant="outline" onClick={() => setShowQuickContact(true)}>
                        + Ajouter un contact
                      </Button>
                    )}
                  </>
                )}

                {/* Warning si aucun contact sélectionné */}
                {selectedClientId && selectedContactIds.length === 0 && (
                  <div className="mt-4 flex items-center gap-3 rounded-lg border border-[#fdab3d]/50 bg-[#fdab3d]/15 p-3">
                    <span aria-hidden="true" className="h-4 w-1 flex-none rounded-full bg-[#fdab3d]" />
                    <p className="text-sm text-foreground">
                      Aucun contact sélectionné pour l&apos;instant.
                    </p>
                  </div>
                )}

                {/* Quick contact form */}
                {showQuickContact && (
                  <div className={`mt-4 ${subPanel}`}>
                    <p className="text-sm font-medium text-foreground">Ajouter un contact</p>
                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label="Prénom"
                        value={quickContactData.prenom}
                        onChange={(e) => setQuickContactData({ ...quickContactData, prenom: e.target.value })}
                      />
                      <Input
                        label="Nom"
                        value={quickContactData.nom}
                        onChange={(e) => setQuickContactData({ ...quickContactData, nom: e.target.value })}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label="Email"
                        type="email"
                        value={quickContactData.email}
                        onChange={(e) => setQuickContactData({ ...quickContactData, email: e.target.value })}
                      />
                      <Input
                        label="Téléphone"
                        value={quickContactData.telephone}
                        onChange={(e) => setQuickContactData({ ...quickContactData, telephone: e.target.value })}
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={handleCreateQuickContact} loading={savingQuickContact}>
                        Ajouter
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setShowQuickContact(false)}>
                        Annuler
                      </Button>
                    </div>
                  </div>
                )}
              </ListCard>
            </section>

            {/* Navigation Page 1 */}
            <div className="flex justify-end">
              <Button onClick={handleNextPage} disabled={!canGoToPage2}>
                Suivant
              </Button>
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* PAGE 2: Mode de création */}
        {/* ================================================================== */}
        {currentPage === 2 && (
          <div className="flex flex-col gap-8">
            <section className="flex flex-col gap-3">
              {sectionTitle('Mode de création', 'bg-[#0067d6]')}
              <ListCard className="p-5">
                <p className="mb-5 text-sm text-muted-foreground">
                  Choisissez comment démarrer votre proposition.
                </p>

                <div className="space-y-4">
                  {/* Option: Template */}
                  <div
                    className={modeCard(creationMode === 'template')}
                    onClick={() => setCreationMode('template')}
                  >
                    <div className="mb-2 flex items-center gap-3">
                      {radioDot(creationMode === 'template')}
                      <span className="font-medium text-foreground">Démarrer depuis une template</span>
                    </div>
                    <p className="ml-8 text-sm text-muted-foreground">
                      Utilisez une structure prédéfinie avec des sections existantes.
                    </p>
                  </div>

                  {/* Template selection */}
                  {creationMode === 'template' && (
                    <div className="ml-8 space-y-2">
                      {templates.length === 0 ? (
                        <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
                          Aucune template disponible.
                        </p>
                      ) : (
                        templates.map((template) => (
                          <label
                            key={template.id}
                            className={choiceRow(selectedTemplateId === template.id)}
                          >
                            <input
                              type="radio"
                              name="template"
                              value={template.id}
                              checked={selectedTemplateId === template.id}
                              onChange={(e) => setSelectedTemplateId(e.target.value)}
                              className="sr-only"
                            />
                            <div
                              className={`h-4 w-4 flex-none rounded-full border-2 ${
                                selectedTemplateId === template.id ? 'border-primary bg-primary' : 'border-border bg-transparent'
                              }`}
                            />
                            <div className="min-w-0">
                              <span className="font-medium text-foreground">{template.name}</span>
                              {template.description && (
                                <p className="text-xs text-muted-foreground">{template.description}</p>
                              )}
                            </div>
                          </label>
                        ))
                      )}
                    </div>
                  )}

                  {/* Option: Blank */}
                  <div
                    className={modeCard(creationMode === 'blank')}
                    onClick={() => {
                      setCreationMode('blank');
                      setSelectedTemplateId('');
                    }}
                  >
                    <div className="mb-2 flex items-center gap-3">
                      {radioDot(creationMode === 'blank')}
                      <span className="font-medium text-foreground">Démarrer depuis une page blanche</span>
                    </div>
                    <p className="ml-8 text-sm text-muted-foreground">
                      Structure minimale : 1 page, 1 section, 1 bloc texte vide.
                    </p>
                  </div>
                </div>
              </ListCard>
            </section>

            {/* Résumé */}
            <section className="flex flex-col gap-3">
              {sectionTitle('Résumé')}
              <ListCard className="grid grid-cols-1 gap-x-8 gap-y-4 p-5 sm:grid-cols-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">Deal :</span>
                  <span className="truncate text-sm font-medium text-foreground">{selectedDeal?.title}</span>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">Client :</span>
                  <span className="truncate text-sm font-medium text-foreground">{selectedClient?.nom || selectedDeal?.client?.nom}</span>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">Contacts :</span>
                  <span className="truncate text-sm font-medium text-foreground">{selectedContactIds.length} sélectionné(s)</span>
                </div>
              </ListCard>
            </section>

            {/* Navigation Page 2 */}
            <div className="flex justify-between">
              <Button variant="secondary" onClick={handlePrevPage}>
                Précédent
              </Button>
              <Button
                onClick={handleCreate}
                loading={isCreating}
                disabled={!creationMode || (creationMode === 'template' && !selectedTemplateId)}
              >
                Créer la proposition
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
