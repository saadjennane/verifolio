'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { Button } from '@/components/ui';
import { ListCard } from '@/components/ui/list-kit';

const fieldClass =
  'w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';
const labelClass = 'mb-1 block text-xs font-medium text-muted-foreground';

interface EmailSettingsData {
  email_sender_name: string;
  email_reply_to: string;
  display_name: string;
  email: string;
}

export function EmailSettings() {
  const [settings, setSettings] = useState<EmailSettingsData>({
    email_sender_name: '',
    email_reply_to: '',
    display_name: '',
    email: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchSettings();
  }, []);

  async function fetchSettings() {
    try {
      console.log('[EmailSettings] Fetching company settings...');
      const res = await fetch('/api/settings/company', { credentials: 'include' });
      console.log('[EmailSettings] Response status:', res.status);
      if (!res.ok) {
        setError(`Erreur API: ${res.status}`);
        return;
      }
      const json = await res.json();
      console.log('[EmailSettings] Response data:', json);
      if (json.data) {
        setSettings({
          email_sender_name: json.data.email_sender_name || '',
          email_reply_to: json.data.email_reply_to || '',
          display_name: json.data.display_name || '',
          email: json.data.email || '',
        });
      } else if (json.error) {
        setError(json.error);
      }
      // Si data est null, on garde les valeurs par défaut (pas d'erreur)
    } catch (err) {
      console.error('Erreur chargement settings:', err);
      setError('Erreur de connexion au serveur');
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setMessage(null);

    try {
      const res = await fetch('/api/settings/company', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email_sender_name: settings.email_sender_name || null,
          email_reply_to: settings.email_reply_to || null,
        }),
      });

      const json = await res.json();

      if (res.ok) {
        setMessage({ type: 'success', text: 'Paramètres enregistrés' });
      } else {
        setMessage({ type: 'error', text: json.error || 'Erreur lors de la sauvegarde' });
      }
    } catch (error) {
      setMessage({ type: 'error', text: 'Erreur de connexion' });
    } finally {
      setSaving(false);
    }
  }

  // Compute preview values
  const senderName = settings.email_sender_name || settings.display_name || 'Votre entreprise';
  const replyTo = settings.email_reply_to || settings.email || 'votre@email.com';

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3">
        <div className="flex gap-3">
          <svg className="w-5 h-5 text-destructive flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div>
            <p className="text-sm font-medium text-destructive">Erreur de chargement</p>
            <p className="text-sm text-destructive mt-1">{error}</p>
            <p className="text-xs text-muted-foreground mt-2">
              Vérifiez que la migration 081_email_settings.sql a été exécutée sur Supabase.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const sectionTitle = (label: string, bar: string) => (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
    </div>
  );

  const subjectFormats: { label: string; format: ReactNode }[] = [
    { label: 'Proposition', format: <>[Verifolio] Proposition – {'{client}'}</> },
    { label: 'Devis', format: <>[Verifolio] Devis – {'{client}'}</> },
    { label: 'Facture', format: <>[Verifolio] Facture {'{numero}'} – {'{client}'}</> },
    { label: 'Brief', format: <>[Verifolio] Brief projet – {'{client}'}</> },
    { label: 'Témoignage', format: <>[Verifolio] Votre témoignage – {'{votre_nom}'}</> },
  ];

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

      {/* Info banner */}
      <div className="rounded-xl border border-[#0067d6]/30 bg-[#0067d6]/10 px-4 py-3">
        <div className="flex gap-3">
          <svg className="w-5 h-5 text-[#0067d6] flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div className="text-sm text-foreground">
            <p className="font-medium mb-1">Comment fonctionnent les emails ?</p>
            <p className="text-muted-foreground">
              Les emails partent de <strong className="text-foreground">votre adresse Gmail</strong> une fois Google connecté
              (Réglages → Intégrations). Ils apparaissent dans vos messages envoyés et les réponses
              arrivent directement dans votre boîte.
            </p>
          </div>
        </div>
      </div>

      {/* Sender Settings */}
      <section className="flex flex-col gap-3">
        {sectionTitle('Expéditeur', 'bg-[#0067d6]')}
        <ListCard className="flex flex-col gap-4 p-5">
          <div>
            <label className={labelClass}>
              Nom d'expéditeur
            </label>
            <input
              type="text"
              value={settings.email_sender_name}
              onChange={e => setSettings(prev => ({ ...prev, email_sender_name: e.target.value }))}
              className={fieldClass}
              placeholder={settings.display_name || 'Votre entreprise'}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Le nom qui apparaît dans la boîte de réception de vos clients. Par défaut : le nom de votre entreprise.
            </p>
          </div>

          <div>
            <label className={labelClass}>
              Email de réponse (Reply-To)
            </label>
            <input
              type="email"
              value={settings.email_reply_to}
              onChange={e => setSettings(prev => ({ ...prev, email_reply_to: e.target.value }))}
              className={fieldClass}
              placeholder={settings.email || 'contact@exemple.com'}
            />
            <p className="text-xs text-muted-foreground mt-1">
              L'adresse qui reçoit les réponses de vos clients. Par défaut : l'email de votre entreprise.
            </p>
          </div>
        </ListCard>
      </section>

      {/* Preview */}
      <section className="flex flex-col gap-3">
        {sectionTitle('Aperçu', 'bg-[#00a9a5]')}
        <ListCard className="p-5">
          <div className="divide-y divide-border rounded-lg border border-border bg-muted/40 font-mono text-sm">
            <div className="flex px-4 py-2">
              <span className="text-muted-foreground w-28 flex-none">De :</span>
              <span className="text-foreground">{senderName} &lt;votre adresse Gmail&gt;</span>
            </div>
            <div className="flex px-4 py-2">
              <span className="text-muted-foreground w-28 flex-none">Répondre à :</span>
              <span className="text-foreground">{replyTo}</span>
            </div>
            <div className="flex px-4 py-2">
              <span className="text-muted-foreground w-28 flex-none">Objet :</span>
              <span className="text-foreground">[Verifolio] Proposition – Client Exemple</span>
            </div>
          </div>

          <p className="text-xs text-muted-foreground mt-3">
            Vos clients verront "<strong className="text-foreground">{senderName}</strong>" avec votre adresse Gmail comme expéditeur et pourront répondre directement à <strong className="text-foreground">{replyTo}</strong>.
          </p>
        </ListCard>
      </section>

      {/* Subject Formats */}
      <section className="flex flex-col gap-3">
        {sectionTitle('Format des sujets', 'bg-[#8e4bd0]')}
        <p className="text-sm text-muted-foreground">
          Les sujets des emails suivent un format standard pour une meilleure organisation.
        </p>
        <ListCard className="divide-y divide-border">
          {subjectFormats.map((row) => (
            <div key={row.label} className="flex items-center gap-3 px-5 py-3 text-sm">
              <span className="w-28 flex-none text-muted-foreground">{row.label}</span>
              <code className="rounded-md bg-muted px-2 py-1 text-foreground">{row.format}</code>
            </div>
          ))}
        </ListCard>
      </section>

      {/* Signature */}
      <section className="flex flex-col gap-3">
        {sectionTitle('Signature des emails', 'bg-[#676879]')}
        <p className="text-sm text-muted-foreground">
          Tous les emails envoyés incluent cette signature en bas du message.
        </p>
        <ListCard className="border-l-4 border-l-muted-foreground/40 p-5">
          <p className="text-sm text-foreground font-medium">{senderName}</p>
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
