'use client';

import { useState, useEffect } from 'react';
import { notify } from '@/lib/ui/dialogs';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';
import { ListCard, InitialsAvatar, RoleTags } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { ClientFormModal } from '@/components/modals/ClientFormModal';
import { getCurrencySymbol } from '@/lib/utils/currency';
import { ServiceTypePicker } from '@/components/ui/ServiceType';
import { isServiceType, type ServiceType } from '@/lib/constants/service-types';
import type { Client } from '@/lib/supabase/types';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { PerformanceDateEditor } from '@/components/performance/PerformanceDateEditor';
import { formatPerformanceDate, sortPerformanceDates, type PerformanceDateInput } from '@/lib/performance/format';

interface DealFormTabProps {
  dealId?: string;
  returnToProposal?: boolean;
}

interface ClientContact {
  contact_id: string;
  contact: {
    id: string;
    nom: string;
    prenom: string | null;
    civilite: string | null;
    email: string | null;
  };
  role: string | null;
  is_primary: boolean;
  handles_billing: boolean;
  handles_commercial: boolean;
  handles_ops: boolean;
  handles_management: boolean;
}

function formatContactName(contact: ClientContact['contact']): string {
  const parts: string[] = [];
  if (contact.civilite) parts.push(contact.civilite);
  if (contact.prenom) parts.push(contact.prenom);
  parts.push(contact.nom);
  return parts.join(' ');
}

function getResponsibilityLabels(cc: ClientContact): string[] {
  const labels: string[] = [];
  if (cc.is_primary) labels.push('Principal');
  if (cc.handles_billing) labels.push('Facturation');
  if (cc.handles_commercial) labels.push('Commercial');
  if (cc.handles_ops) labels.push('Opérations');
  if (cc.handles_management) labels.push('Direction');
  return labels;
}

const fieldClass =
  'w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';
const labelClass = 'mb-1 block text-xs font-medium text-muted-foreground';

export function DealFormTab({ dealId, returnToProposal }: DealFormTabProps) {
  const { closeTab, openTab, activeTabId } = useTabsStore();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingDeal, setLoadingDeal] = useState(!!dealId);
  const [showClientModal, setShowClientModal] = useState(false);
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [clientContacts, setClientContacts] = useState<ClientContact[]>([]);
  const [selectedContactIds, setSelectedContactIds] = useState<Set<string>>(new Set());
  const [loadingContacts, setLoadingContacts] = useState(false);

  const isEditMode = !!dealId;

  const [formData, setFormData] = useState({
    title: '',
    client_id: '',
    description: '',
    estimated_amount: '',
  });
  const [serviceType, setServiceType] = useState<ServiceType | null>(null);
  const [briefNotes, setBriefNotes] = useState('');
  // Mentalisme, creation only: dates saved right after the deal is created
  const [draftDates, setDraftDates] = useState<PerformanceDateInput[]>([]);
  const [addingDate, setAddingDate] = useState(false);

  useEffect(() => {
    loadClients();
    loadCurrency();
    if (dealId) {
      loadDeal();
    }
  }, [dealId]);

  async function loadDeal() {
    if (!dealId) return;

    setLoadingDeal(true);
    try {
      const res = await fetch(`/api/deals/${dealId}`);
      const json = await res.json();

      if (res.ok && json.deal) {
        const deal = json.deal;
        setFormData({
          title: deal.title || '',
          client_id: deal.client_id || '',
          description: deal.description || '',
          estimated_amount: deal.estimated_amount ? String(deal.estimated_amount) : '',
        });
        setServiceType(isServiceType(deal.service_type) ? deal.service_type : null);
        setBriefNotes(deal.brief_notes || '');

        // Charger les contacts du client
        if (deal.client_id) {
          await loadClientContacts(deal.client_id);

          // Sélectionner les contacts déjà liés au deal
          if (deal.contacts && deal.contacts.length > 0) {
            setSelectedContactIds(new Set(deal.contacts.map((c: { contact_id: string }) => c.contact_id)));
          }
        }
      }
    } catch (error) {
      console.error('Error loading deal:', error);
    } finally {
      setLoadingDeal(false);
    }
  }

  async function loadClients() {
    try {
      const supabase = createClient();

      const { data, error } = await supabase
        .from('clients')
        .select('id, nom, type, email')
        .order('nom', { ascending: true });

      if (error) {
        console.error('Error loading clients:', error);
      } else {
        setClients(data as Client[] || []);
      }
    } catch (error) {
      console.error('Error loading clients:', error);
    }
  }

  async function loadCurrency() {
    try {
      const res = await fetch('/api/settings/currency');
      const json = await res.json();

      if (res.ok && json.data?.currency) {
        setCurrency(json.data.currency);
      } else {
        console.error('Error loading currency:', json.error);
      }
    } catch (error) {
      console.error('Error loading currency:', error);
    }
  }

  async function loadClientContacts(clientId: string) {
    if (!clientId) {
      setClientContacts([]);
      setSelectedContactIds(new Set());
      return;
    }

    setLoadingContacts(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('client_contacts')
        .select(`
          contact_id,
          role,
          is_primary,
          handles_billing,
          handles_commercial,
          handles_ops,
          handles_management,
          contact:contacts(id, nom, prenom, civilite, email)
        `)
        .eq('client_id', clientId);

      if (error) {
        console.error('Error loading client contacts:', error);
        return;
      }

      // Extraire le contact depuis la relation
      const contacts = (data || []).map(cc => {
        const contact = Array.isArray(cc.contact) ? cc.contact[0] : cc.contact;
        return {
          ...cc,
          contact,
        } as ClientContact;
      }).filter(cc => cc.contact);

      setClientContacts(contacts);
      // Auto-sélectionner tous les contacts
      setSelectedContactIds(new Set(contacts.map(cc => cc.contact_id)));
    } catch (error) {
      console.error('Error loading client contacts:', error);
    } finally {
      setLoadingContacts(false);
    }
  }

  function handleClientChange(clientId: string) {
    setFormData({ ...formData, client_id: clientId });
    loadClientContacts(clientId);
  }

  function toggleContact(contactId: string) {
    const newSet = new Set(selectedContactIds);
    if (newSet.has(contactId)) {
      newSet.delete(contactId);
    } else {
      newSet.add(contactId);
    }
    setSelectedContactIds(newSet);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!formData.title.trim()) {
      notify('Veuillez remplir le titre');
      return;
    }

    if (!isEditMode && !formData.client_id) {
      notify('Veuillez sélectionner un client');
      return;
    }

    setLoading(true);
    try {
      if (isEditMode) {
        // Mode édition: PATCH
        const updatePayload = {
          title: formData.title.trim(),
          description: formData.description.trim() || null,
          estimated_amount: formData.estimated_amount ? parseFloat(formData.estimated_amount) : null,
          service_type: serviceType,
          brief_notes: briefNotes.trim() || null,
        };

        const res = await fetch(`/api/deals/${dealId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatePayload),
        });

        const json = await res.json();

        if (!res.ok) {
          console.error('Error updating deal:', json.error);
          notify(`Erreur lors de la mise à jour: ${json.error || 'Erreur inconnue'}`, 'error');
          return;
        }

        // Fermer l'onglet d'édition
        if (activeTabId) {
          closeTab(activeTabId);
        }

        // Retourner au détail du deal
        openTab({
          type: 'deal',
          path: `/deals/${dealId}`,
          title: json.deal?.title || formData.title,
          entityId: dealId,
        });
      } else {
        // Mode création: POST
        const dealPayload = {
          title: formData.title.trim(),
          client_id: formData.client_id,
          description: formData.description.trim() || undefined,
          estimated_amount: formData.estimated_amount ? parseFloat(formData.estimated_amount) : undefined,
          currency: currency,
          service_type: serviceType,
          brief_notes: briefNotes.trim() || null,
          contacts: Array.from(selectedContactIds),
        };

        const res = await fetch('/api/deals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(dealPayload),
        });

        const json = await res.json();

        if (!res.ok || !json.deal) {
          console.error('Error creating deal:', json.error);
          notify(`Erreur lors de la création du deal: ${json.error || 'Erreur inconnue'}`, 'error');
          return;
        }

        // Fermer l'onglet de création
        if (activeTabId) {
          closeTab(activeTabId);
        }

        // Dates de prestation saisies avant la création (mentalisme)
        if (serviceType === 'mentalisme' && draftDates.length > 0) {
          let failed = 0;
          for (const d of draftDates) {
            const r = await fetch('/api/performance-dates', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...d, deal_id: json.deal.id }),
            });
            if (!r.ok) failed++;
          }
          if (failed > 0) notify(`${failed} date(s) de prestation n’ont pas pu être enregistrées`, 'error');
        }

        // Si on vient de la création de proposition, retourner à NewProposalTab avec le deal sélectionné
        if (returnToProposal) {
          openTab({
            type: 'new-proposal',
            path: `/proposals/new?dealId=${json.deal.id}`,
            title: 'Nouvelle proposition',
            entityId: json.deal.id,
          });
        } else {
          // Ouvrir l'onglet du deal créé
          openTab({
            type: 'deal',
            path: `/deals/${json.deal.id}`,
            title: json.deal.title,
            entityId: json.deal.id,
          });
        }
      }
    } catch (error) {
      console.error('Error saving deal:', error);
      notify(isEditMode ? 'Erreur lors de la mise à jour' : 'Erreur lors de la création');
    } finally {
      setLoading(false);
    }
  }

  function handleCancel() {
    if (activeTabId) {
      closeTab(activeTabId);
    }
  }

  async function handleClientCreated(newClient: Client) {
    // Recharger la liste des clients
    await loadClients();
    // Sélectionner automatiquement le nouveau client et charger ses contacts
    setFormData({ ...formData, client_id: newClient.id });
    loadClientContacts(newClient.id);
  }

  if (loadingDeal) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-8 py-8">
        <h1 className="text-2xl font-bold text-foreground">
          {isEditMode ? 'Modifier le Deal' : 'Nouveau Deal'}
        </h1>

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <ListCard className="flex flex-col gap-4 p-5">
            <div>
              <label htmlFor="title" className={labelClass}>
                Titre <span className="text-destructive">*</span>
              </label>
              <input
                id="title"
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Ex: Refonte site web"
                className={fieldClass}
                required
              />
            </div>

            {!isEditMode && (
              <div>
                <label htmlFor="client_id" className={labelClass}>
                  Client <span className="text-destructive">*</span>
                </label>
                <div className="flex gap-2">
                  <select
                    id="client_id"
                    value={formData.client_id}
                    onChange={(e) => handleClientChange(e.target.value)}
                    className={`${fieldClass} flex-1`}
                    required
                  >
                    <option value="">Sélectionner un client</option>
                    {clients.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.nom} ({client.type})
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowClientModal(true)}
                  >
                    + Nouveau
                  </Button>
                </div>
              </div>
            )}

            {isEditMode && formData.client_id && (
              <div>
                <span className={labelClass}>
                  Client
                </span>
                <div className="rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground">
                  {clients.find(c => c.id === formData.client_id)?.nom || 'Client'}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Le client ne peut pas être modifié</p>
              </div>
            )}

            {/* Section Contacts - visible uniquement si un client est sélectionné */}
            {formData.client_id && (
              <div>
                <span className={labelClass}>
                  Contacts liés au deal ({selectedContactIds.size} sélectionné{selectedContactIds.size > 1 ? 's' : ''})
                </span>
                {loadingContacts ? (
                  <div className="flex items-center justify-center py-4">
                    <div className="h-5 w-5 animate-spin rounded-full border-b-2 border-primary" />
                  </div>
                ) : clientContacts.length > 0 ? (
                  <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-lg border border-border p-1.5">
                    {clientContacts.map((cc) => {
                      const isSelected = selectedContactIds.has(cc.contact_id);
                      const responsibilities = getResponsibilityLabels(cc);

                      return (
                        <label
                          key={cc.contact_id}
                          className={`flex cursor-pointer items-start gap-3 rounded-lg border p-2 transition-colors ${
                            isSelected
                              ? 'border-primary/30 bg-primary/5'
                              : 'border-transparent hover:bg-muted'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleContact(cc.contact_id)}
                            className="mt-1.5 h-4 w-4 rounded border-border accent-primary"
                          />
                          <InitialsAvatar name={formatContactName(cc.contact)} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-foreground">
                                {formatContactName(cc.contact)}
                              </span>
                              {cc.role && (
                                <span className="text-xs text-muted-foreground">({cc.role})</span>
                              )}
                            </div>
                            {cc.contact.email && (
                              <p className="truncate text-xs text-muted-foreground">{cc.contact.email}</p>
                            )}
                            {responsibilities.length > 0 && <RoleTags roles={cc} className="mt-1" />}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-2 text-sm text-muted-foreground">
                    Aucun contact lié à ce client.
                  </p>
                )}
              </div>
            )}

            <ServiceTypePicker value={serviceType} onChange={setServiceType} />

            <div>
              <label htmlFor="estimated_amount" className={labelClass}>
                Montant estimé HT ({getCurrencySymbol(currency)})
              </label>
              <input
                id="estimated_amount"
                type="number"
                step="0.01"
                min="0"
                value={formData.estimated_amount}
                onChange={(e) => setFormData({ ...formData, estimated_amount: e.target.value })}
                placeholder="Ex: 5000"
                className={fieldClass}
              />
            </div>

            <div>
              <label htmlFor="description" className={labelClass}>
                Description
              </label>
              <textarea
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Détails du deal..."
                rows={6}
                className={fieldClass}
              />
            </div>
          </ListCard>

          <ListCard className="flex flex-col gap-4 p-5">
            <div>
              <label htmlFor="brief_notes" className={labelClass}>
                Brief
              </label>
              <textarea
                id="brief_notes"
                value={briefNotes}
                onChange={(e) => setBriefNotes(e.target.value)}
                placeholder="Ce que le client attend, le public, le déroulé, les contraintes…"
                rows={4}
                className={fieldClass}
              />
            </div>

            {serviceType === 'mentalisme' && !isEditMode && (
              <div className="flex flex-col gap-2">
                <span className={labelClass}>Dates de prestation</span>
                {sortPerformanceDates(draftDates).map((d, i) => (
                  <div key={`${d.performance_date}-${d.start_time}-${i}`} className="flex items-center gap-3 rounded-md border border-border px-3 py-2 text-sm">
                    <span className="flex-1 first-letter:uppercase">
                      {formatPerformanceDate({ performance_date: d.performance_date, start_time: d.start_time ?? null })}
                      {d.location ? ` · ${d.location}` : ''}
                      {d.note ? ` · ${d.note}` : ''}
                    </span>
                    <button
                      type="button"
                      className="text-xs text-muted-foreground hover:text-[#d1304a]"
                      onClick={() => setDraftDates(draftDates.filter((x) => x !== d))}
                    >
                      Retirer
                    </button>
                  </div>
                ))}
                {addingDate ? (
                  <div className="rounded-md border border-border p-3">
                    <PerformanceDateEditor
                      submitLabel="Ajouter"
                      onSubmit={(v) => {
                        setDraftDates([...draftDates, v]);
                        setAddingDate(false);
                      }}
                      onCancel={() => setAddingDate(false)}
                    />
                  </div>
                ) : (
                  <Button type="button" size="sm" variant="secondary" className="w-fit" onClick={() => setAddingDate(true)}>
                    + Ajouter une date
                  </Button>
                )}
              </div>
            )}
            {serviceType === 'mentalisme' && isEditMode && (
              <p className="text-xs text-muted-foreground">Les dates de prestation se gèrent sur la fiche du deal.</p>
            )}
          </ListCard>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={handleCancel}
            >
              Annuler
            </Button>
            <Button type="submit" loading={loading}>
              {isEditMode ? 'Enregistrer' : 'Créer le deal'}
            </Button>
          </div>
        </form>

        <ClientFormModal
          isOpen={showClientModal}
          onClose={() => setShowClientModal(false)}
          onSuccess={handleClientCreated}
        />
      </div>
    </div>
  );
}
