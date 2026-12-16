'use client';

import { useState, useEffect, useRef } from 'react';
import { appConfirm } from '@/lib/ui/dialogs';
import { Button, PhoneInput } from '@/components/ui';
import { ListCard } from '@/components/ui/list-kit';
import type { Company } from '@/lib/types/settings';
import { useSettingsCompletionStore } from '@/lib/stores/settings-completion-store';
import { DEFAULT_CURRENCY, DEFAULT_TAX_RATE } from '@/lib/constants/locale';
import { useQueryClient } from '@tanstack/react-query';
import { companyKeys } from '@/lib/hooks/useCompanyData';

// Logo constraints
const MAX_SIZE_KB = 500;
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'];
const ALLOWED_EXTENSIONS = '.png, .jpg, .jpeg, .svg, .webp';

export function CompanySettings() {
  const [company, setCompany] = useState<Partial<Company>>({
    display_name: '',
    logo_url: '',
    address: '',
    email: '',
    phone: '',
    default_currency: DEFAULT_CURRENCY,
    default_tax_rate: DEFAULT_TAX_RATE,
    invoice_number_pattern: 'FA-{SEQ:3}-{YY}',
    quote_number_pattern: 'DEV-{SEQ:3}-{YY}',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const invalidateCache = useSettingsCompletionStore((state) => state.invalidateCache);
  const queryClient = useQueryClient();

  useEffect(() => {
    fetchCompany();
  }, []);

  async function fetchCompany() {
    try {
      const res = await fetch('/api/settings/company', { credentials: 'include' });
      const json = await res.json();
      if (json.data) {
        setCompany(json.data);
      }
    } catch (error) {
      console.error('Erreur chargement company:', error);
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!company.display_name?.trim()) {
      setMessage({ type: 'error', text: 'Le nom de l\'entreprise est requis' });
      return;
    }

    setSaving(true);
    setMessage(null);

    try {
      const res = await fetch('/api/settings/company', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(company),
      });

      const json = await res.json();

      if (res.ok) {
        setCompany(json.data);
        setMessage({ type: 'success', text: 'Paramètres enregistrés' });
        // Lists and invoice pages read the delay from the cached company
        queryClient.invalidateQueries({ queryKey: companyKeys.all });
        // Refresh completion widget
        invalidateCache();
      } else {
        setMessage({ type: 'error', text: json.error || 'Erreur lors de la sauvegarde' });
      }
    } catch (error) {
      setMessage({ type: 'error', text: 'Erreur de connexion' });
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Client-side validation
    if (!ALLOWED_TYPES.includes(file.type)) {
      setMessage({ type: 'error', text: 'Format non supporté. Utilisez PNG, JPG, SVG ou WebP.' });
      return;
    }

    if (file.size > MAX_SIZE_KB * 1024) {
      setMessage({ type: 'error', text: `Fichier trop volumineux. Maximum: ${MAX_SIZE_KB} Ko` });
      return;
    }

    setUploadingLogo(true);
    setMessage(null);

    try {
      const formData = new FormData();
      formData.append('logo', file);

      const res = await fetch('/api/settings/logo', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      const json = await res.json();

      if (res.ok) {
        setCompany(prev => ({ ...prev, logo_url: json.data.logo_url }));
        setMessage({ type: 'success', text: 'Logo uploadé' });
      } else {
        setMessage({ type: 'error', text: json.error || 'Erreur lors de l\'upload' });
      }
    } catch (error) {
      setMessage({ type: 'error', text: 'Erreur de connexion' });
    } finally {
      setUploadingLogo(false);
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  async function handleLogoDelete() {
    if (!(await appConfirm('Supprimer le logo ?'))) return;

    setUploadingLogo(true);
    setMessage(null);

    try {
      const res = await fetch('/api/settings/logo', {
        method: 'DELETE',
        credentials: 'include',
      });

      if (res.ok) {
        setCompany(prev => ({ ...prev, logo_url: '' }));
        setMessage({ type: 'success', text: 'Logo supprimé' });
      } else {
        const json = await res.json();
        setMessage({ type: 'error', text: json.error || 'Erreur lors de la suppression' });
      }
    } catch (error) {
      setMessage({ type: 'error', text: 'Erreur de connexion' });
    } finally {
      setUploadingLogo(false);
    }
  }

  function handleChange(field: keyof Company, value: string | number) {
    setCompany(prev => ({ ...prev, [field]: value }));
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Message */}
      {message && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            message.type === 'success'
              ? 'border-[#00c875]/40 bg-[#00c875]/10 text-foreground'
              : 'border-destructive/30 bg-destructive/10 text-destructive'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Informations générales */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#0067d6]" />
          <h2 className="text-[15px] font-semibold text-foreground">Informations générales</h2>
        </div>
        <ListCard className="p-5">

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Nom de l'entreprise *
            </label>
            <input
              type="text"
              value={company.display_name || ''}
              onChange={e => handleChange('display_name', e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="Mon entreprise"
            />
          </div>

          {/* Logo Upload */}
          <div className="md:col-span-2">
            <label className="mb-2 block text-xs font-medium text-muted-foreground">
              Logo
            </label>

            <div className="flex items-start gap-4">
              {/* Logo Preview */}
              <div className="w-24 h-24 border border-border rounded-lg flex items-center justify-center bg-muted/50 overflow-hidden">
                {company.logo_url ? (
                  <img
                    src={company.logo_url}
                    alt="Logo"
                    className="max-w-full max-h-full object-contain"
                    onError={e => (e.currentTarget.src = '')}
                  />
                ) : (
                  <svg className="w-8 h-8 text-muted-foreground/50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                )}
              </div>

              {/* Upload Controls */}
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ALLOWED_EXTENSIONS}
                    onChange={handleLogoUpload}
                    className="hidden"
                    id="logo-upload"
                  />
                  <label
                    htmlFor="logo-upload"
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg cursor-pointer transition-colors ${
                      uploadingLogo
                        ? 'bg-muted text-muted-foreground cursor-not-allowed'
                        : 'border border-border bg-card text-foreground hover:bg-muted'
                    }`}
                  >
                    {uploadingLogo ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary" />
                        Upload...
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                        </svg>
                        Choisir un fichier
                      </>
                    )}
                  </label>

                  {company.logo_url && (
                    <button
                      type="button"
                      onClick={handleLogoDelete}
                      disabled={uploadingLogo}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-sm text-destructive hover:bg-destructive/10 rounded-lg transition-colors disabled:opacity-50"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      Supprimer
                    </button>
                  )}
                </div>

                <p className="text-xs text-muted-foreground">
                  PNG, JPG, SVG ou WebP. Max {MAX_SIZE_KB} Ko.
                </p>
              </div>
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Adresse
            </label>
            <textarea
              value={company.address || ''}
              onChange={e => handleChange('address', e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="123 rue de la Paix&#10;75001 Paris"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Email
            </label>
            <input
              type="email"
              value={company.email || ''}
              onChange={e => handleChange('email', e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="contact@exemple.com"
            />
          </div>

          <div>
            <PhoneInput
              label="Téléphone"
              value={company.phone || ''}
              onChange={value => handleChange('phone', value)}
              defaultCountry="MA"
            />
          </div>
        </div>
        </ListCard>
      </section>

      {/* Paramètres par défaut */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#00a9a5]" />
          <h2 className="text-[15px] font-semibold text-foreground">Paramètres par défaut</h2>
        </div>
        <ListCard className="p-5">

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Devise
            </label>
            <div className="w-full rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-foreground">
              MAD (DH) — Maroc
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Devise de pilotage figée. Un document peut être émis dans une autre devise pour un client étranger.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Taux de TVA par défaut
            </label>
            <div className="w-full rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-foreground">
              {DEFAULT_TAX_RATE} %
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Taux figé. Il reste ajustable ligne par ligne (0, 7, 10, 14, 20 %).
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Retard de paiement
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={365}
                value={company.overdue_after_days ?? 60}
                onChange={e => handleChange('overdue_after_days', e.target.value === '' ? 60 : Number(e.target.value))}
                className="w-24 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <span className="text-sm text-muted-foreground">jours après l&apos;émission</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Une facture envoyée sans échéance passe « En retard » après ce délai. L&apos;échéance, si elle est renseignée, prime.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Format de date
            </label>
            <select
              value={company.date_format || 'dd/mm/yyyy'}
              onChange={e => handleChange('date_format', e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="dd/mm/yyyy">JJ/MM/AAAA (31/12/2025)</option>
              <option value="dd/mm/yy">JJ/MM/AA (31/12/25)</option>
              <option value="mm/dd/yyyy">MM/JJ/AAAA (12/31/2025)</option>
              <option value="mm/dd/yy">MM/JJ/AA (12/31/25)</option>
            </select>
          </div>
        </div>
        </ListCard>
      </section>

      {/* Numérotation */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#8e4bd0]" />
          <h2 className="text-[15px] font-semibold text-foreground">Numérotation des documents</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Tokens: {'{SEQ:3}'} = numéro (3 chiffres), {'{YY}'} ou {'{YYYY}'} = année, {'{MM}'} = mois, {'{DD}'} = jour
        </p>
        <ListCard className="p-5">

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Format factures
            </label>
            <input
              type="text"
              value={company.invoice_number_pattern || 'FA-{SEQ:3}-{YY}'}
              onChange={e => handleChange('invoice_number_pattern', e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm font-mono text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="FA-{SEQ:3}-{YY}"
            />
            <p className="text-xs text-muted-foreground mt-1">Ex: FA-001-25</p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Format devis
            </label>
            <input
              type="text"
              value={company.quote_number_pattern || 'DEV-{SEQ:3}-{YY}'}
              onChange={e => handleChange('quote_number_pattern', e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm font-mono text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="DEV-{SEQ:3}-{YY}"
            />
            <p className="text-xs text-muted-foreground mt-1">Ex: DEV-001-25</p>
          </div>
        </div>
        </ListCard>
      </section>

      {/* Save Button */}
      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? 'Enregistrement...' : 'Enregistrer'}
        </Button>
      </div>
    </div>
  );
}
