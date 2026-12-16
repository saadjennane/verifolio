'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { Button, Input, Select, PhoneInput, Textarea } from '@/components/ui';
import { ClientLogoPicker } from '@/components/clients';
import { ListCard } from '@/components/ui/list-kit';
import type { Client, ClientType, ClientLogoSource } from '@/lib/supabase/types';
import type { CustomField } from '@/lib/types/settings';

const labelClass = 'mb-1.5 block text-sm font-medium text-foreground';

interface CompanyFormTabProps {
  companyId?: string;
}

export function CompanyFormTab({ companyId }: CompanyFormTabProps) {
  const { openTab, closeTab, tabs, activeTabId } = useTabsStore();
  const isEditing = !!companyId;

  const [company, setCompany] = useState<Client | null>(null);
  const [type, setType] = useState<ClientType>('entreprise');
  const [nom, setNom] = useState('');
  const [email, setEmail] = useState('');
  const [telephone, setTelephone] = useState('');
  const [adresse, setAdresse] = useState('');
  const [notes, setNotes] = useState('');

  // Role flags
  const [isClient, setIsClient] = useState(true);
  const [isSupplier, setIsSupplier] = useState(false);

  // Logo
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoSource, setLogoSource] = useState<ClientLogoSource | null>(null);

  // Custom fields
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');

  // Validate email format (requires TLD like .com, .fr, etc.)
  const validateEmail = (emailValue: string): boolean => {
    if (!emailValue) return true; // Email is optional
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    return emailRegex.test(emailValue);
  };

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (value && !validateEmail(value)) {
      setEmailError('Format email invalide (ex: email@exemple.com)');
    } else {
      setEmailError('');
    }
  };

  useEffect(() => {
    async function loadData() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      // Load custom fields for clients (scope: client covers both)
      if (user) {
        const { data: fields } = await supabase
          .from('custom_fields')
          .select('*')
          .eq('user_id', user.id)
          .eq('scope', 'client')
          .eq('is_active', true)
          .order('created_at');

        if (fields) {
          console.log('Loaded custom fields:', fields);
          setCustomFields(fields);
        }
      }

      // If editing, load company data and field values
      if (companyId) {
        const [companyRes, valuesRes] = await Promise.all([
          supabase.from('clients').select('*').eq('id', companyId).single(),
          supabase
            .from('custom_field_values')
            .select('field_id, value_text')
            .eq('entity_type', 'client')
            .eq('entity_id', companyId),
        ]);

        if (companyRes.error || !companyRes.data) {
          setError('Entreprise non trouvée');
          setLoading(false);
          return;
        }

        const data = companyRes.data;
        setCompany(data);
        setType(data.type);
        setNom(data.nom);
        setEmail(data.email || '');
        setTelephone(data.telephone || '');
        setAdresse(data.adresse || '');
        setNotes(data.notes || '');
        setIsClient(data.is_client ?? true);
        setIsSupplier(data.is_supplier ?? false);
        setLogoUrl(data.logo_url || null);
        setLogoSource(data.logo_source || null);

        // Map field values
        if (valuesRes.data) {
          const values: Record<string, string> = {};
          for (const v of valuesRes.data) {
            values[v.field_id] = v.value_text || '';
          }
          setFieldValues(values);
        }
      }

      setLoading(false);
    }

    loadData();
  }, [companyId]);

  const handleFieldValueChange = (fieldId: string, value: string) => {
    setFieldValues((prev) => ({ ...prev, [fieldId]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Validation: au moins un rôle doit être sélectionné
    if (!isClient && !isSupplier) {
      setError('Veuillez sélectionner au moins un rôle (Client ou Fournisseur)');
      return;
    }

    // Validate email before submit
    if (email && !validateEmail(email)) {
      setEmailError('Format email invalide (ex: email@exemple.com)');
      return;
    }

    setSaving(true);

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const companyData = {
      type,
      nom,
      email: email || null,
      telephone: telephone || null,
      adresse: adresse || null,
      notes: notes || null,
      is_client: isClient,
      is_supplier: isSupplier,
    };

    let savedCompanyId = companyId;

    if (isEditing && company) {
      const { error } = await supabase
        .from('clients')
        .update(companyData)
        .eq('id', company.id);

      if (error) {
        setError('Erreur lors de la mise à jour');
        setSaving(false);
        return;
      }
      savedCompanyId = company.id;
    } else {
      const { data, error } = await supabase
        .from('clients')
        .insert({
          ...companyData,
          user_id: user?.id || null,
        })
        .select()
        .single();

      if (error || !data) {
        setError('Erreur lors de la création');
        setSaving(false);
        return;
      }
      savedCompanyId = data.id;
    }

    // Save custom field values
    console.log('Saving custom fields:', {
      fieldsCount: customFields.length,
      fields: customFields.map(f => ({ id: f.id, label: f.label })),
      fieldValues,
      savedCompanyId,
      userId: user?.id
    });

    for (const field of customFields) {
      const value = fieldValues[field.id] || '';
      console.log('Processing field:', { fieldId: field.id, label: field.label, value, hasValue: !!value });
      // Save if there's a value (for both new and edit)
      if (value) {
        const payload = {
          user_id: user?.id,
          field_id: field.id,
          entity_type: 'client' as const,
          entity_id: savedCompanyId,
          value_text: value,
        };
        console.log('Upserting field value:', payload);
        const { error: fieldError, data: fieldData } = await supabase
          .from('custom_field_values')
          .upsert(payload, { onConflict: 'user_id,field_id,entity_type,entity_id' })
          .select();
        console.log('Upsert result:', { fieldData, fieldError });
        if (fieldError) {
          console.error('Error saving custom field:', field.label, 'message:', fieldError.message, 'code:', fieldError.code, 'details:', fieldError.details, 'hint:', fieldError.hint);
        }
      } else if (isEditing) {
        // If editing and value is empty, delete the existing value
        await supabase
          .from('custom_field_values')
          .delete()
          .eq('field_id', field.id)
          .eq('entity_type', 'client')
          .eq('entity_id', savedCompanyId);
      }
    }

    // Fermer l'onglet actuel
    const currentTab = tabs.find((t) => t.id === activeTabId);
    if (currentTab) {
      closeTab(currentTab.id);
    }

    // Si modification, retourner à la fiche de l'entité
    // Si création, retourner à la liste des entreprises
    if (isEditing && savedCompanyId) {
      openTab({
        type: 'client',
        path: `/clients/${savedCompanyId}`,
        title: nom,
        entityId: savedCompanyId,
      }, true);
    } else {
      openTab({ type: 'companies', path: '/companies', title: 'Entreprises' }, true);
    }
  };

  const handleCancel = () => {
    // Si modification, retourner à la fiche de l'entité
    // Si création, retourner à la liste des entreprises
    if (isEditing && companyId) {
      openTab({
        type: 'client',
        path: `/clients/${companyId}`,
        title: nom || 'Client',
        entityId: companyId,
      }, true);
    } else {
      openTab({ type: 'companies', path: '/companies', title: 'Entreprises' }, true);
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={handleCancel}
            className="w-fit text-sm text-muted-foreground hover:text-foreground"
          >
            ← Retour aux entreprises
          </button>
          <h1 className="text-2xl font-bold text-foreground">
            {isEditing ? 'Modifier' : 'Nouveau'}
          </h1>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <ListCard className="flex flex-col gap-4 p-5">
            {/* Logo (only for editing existing company) */}
            {isEditing && companyId && (
              <div>
                <span className={labelClass}>
                  Logo
                </span>
                <ClientLogoPicker
                  clientId={companyId}
                  currentLogoUrl={logoUrl}
                  clientName={nom || 'Entreprise'}
                  onLogoChange={(newUrl, newSource) => {
                    setLogoUrl(newUrl);
                    setLogoSource(newSource);
                  }}
                  disabled={saving}
                />
              </div>
            )}

            {/* Role checkboxes */}
            <div>
              <span className={labelClass}>
                Rôle de l&apos;entreprise
              </span>
              <div className="flex flex-wrap gap-6">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isClient}
                    onChange={(e) => setIsClient(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span className="text-sm text-foreground">Client</span>
                  <span className="text-xs text-muted-foreground">(peut recevoir des devis/factures)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isSupplier}
                    onChange={(e) => setIsSupplier(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span className="text-sm text-foreground">Fournisseur</span>
                  <span className="text-xs text-muted-foreground">(peut vous facturer)</span>
                </label>
              </div>
            </div>

            <Select
              label="Type"
              value={type}
              onChange={(e) => setType(e.target.value as ClientType)}
              options={[
                { value: 'entreprise', label: 'Entreprise' },
                { value: 'particulier', label: 'Particulier' },
              ]}
            />

            <Input
              label="Nom"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              placeholder={
                type === 'entreprise' ? "Nom de l'entreprise" : 'Nom complet'
              }
              required
            />

            <Input
              type="email"
              label="Email"
              value={email}
              onChange={(e) => handleEmailChange(e.target.value)}
              placeholder="email@exemple.com"
              error={emailError}
            />

            <PhoneInput
              label="Téléphone"
              value={telephone}
              onChange={setTelephone}
              defaultCountry="MA"
            />

            <Textarea
              label="Adresse"
              value={adresse}
              onChange={(e) => setAdresse(e.target.value)}
              placeholder="Adresse complète"
              rows={2}
            />

            <Textarea
              label="Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes internes"
              rows={3}
            />
          </ListCard>

          {/* Custom fields */}
          {customFields.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-[15px] font-semibold text-foreground">Champs personnalisés</h2>
              <ListCard className="flex flex-col gap-4 p-5">
                {customFields.map((field) => (
                  <Input
                    key={field.id}
                    label={field.label}
                    value={fieldValues[field.id] || ''}
                    onChange={(e) => handleFieldValueChange(field.id, e.target.value)}
                    placeholder={field.label}
                  />
                ))}
              </ListCard>
            </section>
          )}

          {error && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={handleCancel}>
              Annuler
            </Button>
            <Button type="submit" loading={saving}>
              {isEditing ? 'Enregistrer' : 'Créer'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
