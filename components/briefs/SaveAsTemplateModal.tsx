'use client';

import { useState } from 'react';
import { Button, Input, Checkbox } from '@/components/ui';

interface SaveAsTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  briefId: string;
  briefTitle: string;
  questionCount: number;
  onCreated: (templateId: string, templateName: string) => void;
}

export function SaveAsTemplateModal({
  isOpen,
  onClose,
  briefId,
  briefTitle,
  questionCount,
  onCreated,
}: SaveAsTemplateModalProps) {
  const [name, setName] = useState(`${briefTitle} - Template`);
  const [description, setDescription] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!name.trim()) {
      setError('Le nom du template est requis');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const res = await fetch('/api/briefs/templates/from-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          briefId,
          name: name.trim(),
          description: description.trim() || undefined,
          isDefault,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Erreur lors de la creation');
        return;
      }

      onCreated(data.data.id, data.data.name);
      onClose();
    } catch (err) {
      console.error('Error creating template:', err);
      setError('Erreur de connexion');
    } finally {
      setSaving(false);
    }
  }

  function handleClose() {
    if (!saving) {
      setName(`${briefTitle} - Template`);
      setDescription('');
      setIsDefault(false);
      setError('');
      onClose();
    }
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-card rounded-xl border border-border shadow-xl max-w-md w-full mx-4">
        {/* Header */}
        <div className="px-5 py-4 border-b border-border">
          <h2 className="text-[15px] font-semibold text-foreground">
            Enregistrer comme template
          </h2>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit}>
          <div className="p-5 space-y-4">
            {error && (
              <div className="px-4 py-3 bg-destructive/10 border border-destructive/30 rounded-xl text-destructive text-sm">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="template-name"
                className="block text-xs font-medium text-muted-foreground mb-1"
              >
                Nom du template *
              </label>
              <Input
                id="template-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mon template"
                disabled={saving}
              />
            </div>

            <div>
              <label
                htmlFor="template-description"
                className="block text-xs font-medium text-muted-foreground mb-1"
              >
                Description (optionnel)
              </label>
              <textarea
                id="template-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Description du template..."
                disabled={saving}
                rows={3}
                className="w-full px-3 py-2 border border-border bg-card rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:bg-muted disabled:text-muted-foreground"
              />
            </div>

            <Checkbox
              label="Definir comme template par defaut"
              checked={isDefault}
              onChange={(checked) => setIsDefault(checked)}
              disabled={saving}
            />

            <p className="text-sm text-muted-foreground">
              Ce template contiendra {questionCount} question{questionCount > 1 ? 's' : ''}.
            </p>
          </div>

          {/* Footer */}
          <div className="px-5 py-4 border-t border-border flex gap-3 justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={handleClose}
              disabled={saving}
            >
              Annuler
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary-foreground" />
                  Enregistrement...
                </span>
              ) : (
                'Enregistrer'
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
