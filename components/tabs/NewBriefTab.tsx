'use client';

import { useState, useEffect } from 'react';
import { Button, Select, Checkbox } from '@/components/ui';
import { InitialsAvatar, ListCard } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import type { BriefTemplate } from '@/lib/briefs/types';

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

type Step = 'deal' | 'template';

export function NewBriefTab() {
  const { openTab, closeTab, tabs, activeTabId } = useTabsStore();

  // Data
  const [deals, setDeals] = useState<Deal[]>([]);
  const [templates, setTemplates] = useState<BriefTemplate[]>([]);
  const [clientContacts, setClientContacts] = useState<ClientContact[]>([]);

  // Selection state
  const [selectedDealId, setSelectedDealId] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);

  // UI state
  const [step, setStep] = useState<Step>('deal');
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');

  // Derived data
  const selectedDeal = deals.find((d) => d.id === selectedDealId);

  // Load deals and templates on mount
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        const [dealsRes, templatesRes] = await Promise.all([
          fetch('/api/deals'),
          fetch('/api/briefs/templates'),
        ]);

        const [dealsData, templatesData] = await Promise.all([
          dealsRes.json(),
          templatesRes.json(),
        ]);

        // Check for API errors
        if (!dealsRes.ok) {
          setError(dealsData.error || `Erreur deals: ${dealsRes.status}`);
          return;
        }
        if (!templatesRes.ok) {
          setError(templatesData.error || `Erreur templates: ${templatesRes.status}`);
          return;
        }

        // Filter active deals only (like proposals)
        const activeDeals = (dealsData.deals || []).filter(
          (d: Deal) => !['lost', 'archived'].includes(d.status)
        );
        setDeals(activeDeals);
        setTemplates(templatesData.data || []);

        // Auto-select default template if one exists
        const defaultTemplate = (templatesData.data || []).find(
          (t: BriefTemplate) => t.is_default
        );
        if (defaultTemplate) {
          setSelectedTemplateId(defaultTemplate.id);
        }
      } catch (err) {
        console.error('Error loading brief data:', err);
        setError('Erreur de chargement');
      } finally {
        setIsLoading(false);
      }
    };

    loadInitialData();
  }, []);

  // Load client contacts when deal changes
  useEffect(() => {
    const clientId = selectedDeal?.client_id;
    if (!clientId) {
      setClientContacts([]);
      setSelectedContactIds([]);
      return;
    }

    const loadClientContacts = async () => {
      try {
        const res = await fetch(`/api/clients/${clientId}/contacts`);
        const data = await res.json();
        const contacts = data.data || [];
        setClientContacts(contacts);
        // All contacts pre-checked by default
        setSelectedContactIds(contacts.map((cc: ClientContact) => cc.contact_id));
      } catch {
        console.error('Erreur chargement contacts');
      }
    };

    loadClientContacts();
  }, [selectedDeal?.client_id]);

  const handleDealChange = (dealId: string) => {
    setSelectedDealId(dealId);
  };

  const toggleContact = (contactId: string) => {
    setSelectedContactIds((prev) =>
      prev.includes(contactId)
        ? prev.filter((id) => id !== contactId)
        : [...prev, contactId]
    );
  };

  const handleNextStep = () => {
    if (step === 'deal' && selectedDealId) {
      setStep('template');
    }
  };

  const handlePrevStep = () => {
    if (step === 'template') {
      setStep('deal');
    }
  };

  const handleCreate = async () => {
    if (!selectedDealId || !selectedTemplateId) return;

    setIsCreating(true);
    setError('');

    try {
      const res = await fetch('/api/briefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deal_id: selectedDealId,
          template_id: selectedTemplateId,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Erreur de creation');
        return;
      }

      const createdBrief = data.data;

      // Close current tab and open brief detail
      const currentTab = tabs.find((t) => t.id === activeTabId);
      if (currentTab) {
        closeTab(currentTab.id);
      }

      openTab({
        type: 'brief',
        path: `/briefs/${createdBrief.id}`,
        title: createdBrief.title,
        entityId: createdBrief.id,
      }, true);
    } catch {
      setError('Erreur de connexion');
    } finally {
      setIsCreating(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  const sectionTitle = (label: string, bar: string) => (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
    </div>
  );

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-bold text-foreground">Nouveau brief</h1>
          <p className="text-sm text-muted-foreground">
            Creez un brief pour collecter des informations aupres de votre client.
          </p>
        </div>

        {/* Progress */}
        <div className="flex items-center gap-2">
          {['deal', 'template'].map((s, idx) => {
            const isActive = step === s;
            const isPast = step === 'template' && s === 'deal';

            return (
              <div key={s} className="flex items-center gap-2">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : isPast
                      ? 'bg-[#00c875] text-white'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {isPast ? '✓' : idx + 1}
                </div>
                {idx < 1 && <div className="h-0.5 w-12 bg-border" />}
              </div>
            );
          })}
        </div>

        {error && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {/* Step: Deal */}
        {step === 'deal' && (
          <div className="flex flex-col gap-8">
            {/* Section Deal */}
            <section className="flex flex-col gap-3">
              {sectionTitle('1. Choisir le deal', 'bg-[#0067d6]')}
              <ListCard className="flex flex-col gap-4 p-5">
                <p className="text-sm text-muted-foreground">
                  Le brief sera lie a ce deal et au client associe.
                </p>

                {deals.length === 0 ? (
                  <div className="flex flex-col items-center gap-4 py-8 text-center">
                    <p className="text-muted-foreground">Aucun deal disponible.</p>
                    <Button
                      variant="secondary"
                      onClick={() => openTab({ type: 'new-deal', path: '/deals/new', title: 'Nouveau deal' })}
                    >
                      Creer un deal
                    </Button>
                  </div>
                ) : (
                  <>
                    <Select
                      label="Deal"
                      value={selectedDealId}
                      onChange={(e) => handleDealChange(e.target.value)}
                      options={[
                        { value: '', label: 'Selectionnez un deal...' },
                        ...deals.map((d) => ({
                          value: d.id,
                          label: `${d.title}${d.client?.nom ? ` (${d.client.nom})` : ''}`,
                        })),
                      ]}
                    />

                    {selectedDeal && (
                      <div className="rounded-lg border border-[#00c875]/30 bg-[#00c875]/10 px-3 py-2.5">
                        <p className="text-sm font-medium text-foreground">{selectedDeal.title}</p>
                      </div>
                    )}
                  </>
                )}
              </ListCard>
            </section>

            {/* Section Client */}
            {selectedDeal && (
              <section className="flex flex-col gap-3">
                {sectionTitle('2. Client', 'bg-[#8e4bd0]')}
                <ListCard className="p-5">
                  {selectedDeal.client ? (
                    <div className="flex items-center gap-3">
                      <InitialsAvatar name={selectedDeal.client.nom} />
                      <p className="text-sm text-foreground">
                        <span className="text-muted-foreground">Client du deal :</span>{' '}
                        <span className="font-medium">{selectedDeal.client.nom}</span>
                        <span className="ml-2 text-muted-foreground">({selectedDeal.client.type})</span>
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-start gap-3 rounded-lg border border-[#fdab3d]/40 bg-[#fdab3d]/10 p-3">
                      <p className="text-sm text-foreground">
                        Ce deal n'a pas de client associe. Veuillez d'abord associer un client au deal.
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openTab({
                          type: 'deal',
                          path: `/deals/${selectedDeal.id}`,
                          title: selectedDeal.title,
                          entityId: selectedDeal.id,
                        })}
                      >
                        Ouvrir le deal
                      </Button>
                    </div>
                  )}
                </ListCard>
              </section>
            )}

            {/* Section Contacts */}
            {selectedDeal?.client && (
              <section className="flex flex-col gap-3">
                {sectionTitle('3. Contacts', 'bg-[#00a9a5]')}
                <ListCard className="p-5">
                  {clientContacts.length === 0 ? (
                    <div className="flex flex-col items-center gap-1 py-4 text-center">
                      <p className="text-muted-foreground">Aucun contact pour ce client.</p>
                      <p className="text-sm text-muted-foreground">
                        Le brief pourra quand meme etre envoye au client.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      <p className="text-sm text-muted-foreground">
                        Selectionnez les contacts qui recevront le brief.
                      </p>
                      <div className="flex max-h-48 flex-col gap-2 overflow-auto">
                        {clientContacts.map((cc) => (
                          <label
                            key={cc.contact_id}
                            className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${
                              selectedContactIds.includes(cc.contact_id)
                                ? 'border-primary bg-primary/5'
                                : 'border-border hover:bg-muted'
                            }`}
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
                                  <span className="inline-flex h-5 items-center rounded-md bg-[#00c875] px-2 text-[12px] font-medium text-white">
                                    Principal
                                  </span>
                                )}
                              </div>
                              {cc.contact.email && (
                                <p className="truncate text-sm text-muted-foreground">{cc.contact.email}</p>
                              )}
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </ListCard>
              </section>
            )}

            {/* Navigation */}
            <div className="flex justify-end">
              <Button onClick={handleNextStep} disabled={!selectedDealId || !selectedDeal?.client}>
                Suivant
              </Button>
            </div>
          </div>
        )}

        {/* Step: Template */}
        {step === 'template' && (
          <div className="flex flex-col gap-8">
            <section className="flex flex-col gap-3">
              {sectionTitle('2. Choisir le template', 'bg-[#0067d6]')}
              <ListCard className="flex flex-col gap-4 p-5">
                <p className="text-sm text-muted-foreground">
                  Les questions du template seront copiees dans votre brief.
                </p>

                {templates.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-8 text-center">
                    <p className="text-muted-foreground">Aucun template disponible.</p>
                    <p className="mb-2 text-sm text-muted-foreground">
                      Creez un template pour commencer a utiliser les briefs.
                    </p>
                    <Button
                      variant="primary"
                      onClick={() => openTab({
                        type: 'settings',
                        path: '/settings?tab=brief-templates',
                        title: 'Parametres',
                      })}
                    >
                      Creer un template
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {templates.map((template) => (
                      <label
                        key={template.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                          selectedTemplateId === template.id
                            ? 'border-primary bg-primary/5'
                            : 'border-border hover:bg-muted'
                        }`}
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
                          className={`mt-0.5 h-4 w-4 flex-shrink-0 rounded-full border-2 ${
                            selectedTemplateId === template.id
                              ? 'border-primary bg-primary'
                              : 'border-border'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-foreground">{template.name}</span>
                            {template.is_default && (
                              <span className="inline-flex h-5 items-center rounded-md bg-[#0067d6] px-2 text-[12px] font-medium text-white">
                                Par defaut
                              </span>
                            )}
                          </div>
                          {template.description && (
                            <p className="mt-0.5 text-sm text-muted-foreground">{template.description}</p>
                          )}
                        </div>
                      </label>
                    ))}

                    {/* Link to create new template */}
                    <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
                      <p className="text-sm text-muted-foreground">
                        Aucun template ne vous convient ?
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openTab({
                          type: 'settings',
                          path: '/settings?tab=brief-templates',
                          title: 'Parametres',
                        })}
                      >
                        Creer une template
                      </Button>
                    </div>
                  </div>
                )}
              </ListCard>
            </section>

            {/* Resume */}
            <section className="flex flex-col gap-3">
              {sectionTitle('Resume', 'bg-[#676879]')}
              <ListCard className="grid grid-cols-1 gap-x-8 gap-y-4 p-5 sm:grid-cols-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">Deal :</span>
                  <span className="truncate text-sm font-medium text-foreground">{selectedDeal?.title}</span>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">Client :</span>
                  <span className="truncate text-sm font-medium text-foreground">{selectedDeal?.client?.nom}</span>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">Contacts :</span>
                  <span className="truncate text-sm font-medium text-foreground">{selectedContactIds.length} selectionne(s)</span>
                </div>
              </ListCard>
            </section>

            {/* Navigation */}
            <div className="flex justify-between">
              <Button variant="secondary" onClick={handlePrevStep}>
                Precedent
              </Button>
              <Button
                onClick={handleCreate}
                disabled={!selectedTemplateId}
                loading={isCreating}
              >
                Creer le brief
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
