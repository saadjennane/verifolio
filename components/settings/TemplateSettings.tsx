'use client';

import { useState, useEffect } from 'react';
import { TemplatePreview } from './TemplatePreview';
import { DocTypeSelector } from './DocTypeSelector';
import { FROZEN_TEMPLATE_CONFIG } from '@/lib/pdf/frozenTemplate';
import type { TemplateContextData } from '@/lib/render/clientRenderContext';

interface TemplateSettingsProps {
  onEditModeChange?: (isEditing: boolean) => void;
}

/**
 * Document template settings.
 * The template is frozen ("Référence"): this screen only previews it with the
 * company's data. Logo, legal mentions (ICE, RC…) and bank details come from
 * the company settings and custom fields.
 */
export function TemplateSettings({ onEditModeChange }: TemplateSettingsProps) {
  const [selectedDocType, setSelectedDocType] = useState<'invoice' | 'quote' | null>(null);
  const [templateContext, setTemplateContext] = useState<TemplateContextData | null>(null);

  useEffect(() => {
    onEditModeChange?.(selectedDocType !== null);
  }, [selectedDocType, onEditModeChange]);

  useEffect(() => {
    if (!selectedDocType) return;
    let cancelled = false;
    fetch(`/api/settings/template-context?docType=${selectedDocType}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!cancelled && data) setTemplateContext(data);
      })
      .catch(error => console.error('Error loading template context:', error));
    return () => {
      cancelled = true;
    };
  }, [selectedDocType]);

  if (!selectedDocType) {
    return <DocTypeSelector onSelect={setSelectedDocType} />;
  }

  return (
    <div className="h-[calc(100vh-120px)] flex flex-col">
      <div className="flex items-center gap-3 mb-2">
        <button
          onClick={() => {
            setSelectedDocType(null);
            setTemplateContext(null);
          }}
          className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
          title="Retour"
        >
          <svg className="w-5 h-5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
        </button>
        <h2 className="text-lg font-medium text-gray-900">
          Modèle de {selectedDocType === 'invoice' ? 'facture' : 'devis'}
        </h2>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Modèle unique « Référence », utilisé pour l&apos;aperçu, le PDF, le lien client et les e-mails.
        Le logo, l&apos;ICE, le RC et les détails bancaires se règlent dans les paramètres de la société.
      </p>

      <div className="flex-1 min-h-0">
        <TemplatePreview config={FROZEN_TEMPLATE_CONFIG} templateContext={templateContext} />
      </div>
    </div>
  );
}
