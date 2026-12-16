'use client';

import { useState, useEffect } from 'react';
import { appConfirm } from '@/lib/ui/dialogs';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { Button, Badge, Input } from '@/components/ui';
import { InitialsAvatar, ListCard } from '@/components/ui/list-kit';
import type { BriefTemplate } from '@/lib/briefs/types';

export function BriefTemplatesTab() {
  const { openTab } = useTabsStore();
  const [templates, setTemplates] = useState<BriefTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');

  const fetchTemplates = async () => {
    try {
      const res = await fetch('/api/briefs/templates');
      const data = await res.json();
      if (res.ok) {
        setTemplates(data.data || []);
      } else {
        setError(data.error || 'Erreur de chargement');
      }
    } catch {
      setError('Erreur de connexion');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, []);

  const handleCreate = async () => {
    setIsCreating(true);
    try {
      const res = await fetch('/api/briefs/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Nouveau template',
        }),
      });

      const data = await res.json();
      if (res.ok && data.data?.id) {
        // Open the template editor tab
        openTab({
          type: 'edit-brief-template',
          path: `/briefs/templates/${data.data.id}`,
          title: 'Nouveau template',
          entityId: data.data.id,
        }, true);
      } else {
        setError(data.error || `Erreur de creation (status: ${res.status})`);
      }
    } catch (err) {
      console.error('Error creating template:', err);
      setError('Erreur de connexion');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDuplicate = async (templateId: string) => {
    setDuplicatingId(templateId);
    setError('');

    try {
      const res = await fetch(`/api/briefs/templates/${templateId}/duplicate`, {
        method: 'POST',
      });

      const data = await res.json();
      if (res.ok) {
        setTemplates((prev) => {
          const idx = prev.findIndex((t) => t.id === templateId);
          const newTemplates = [...prev];
          newTemplates.splice(idx + 1, 0, data.data);
          return newTemplates;
        });
      } else {
        setError(data.error || 'Erreur de duplication');
      }
    } catch {
      setError('Erreur de connexion');
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleDelete = async (templateId: string) => {
    if (!(await appConfirm('Supprimer ce template ? Cette action est irreversible.'))) {
      return;
    }

    setDeletingId(templateId);
    setError('');

    try {
      const res = await fetch(`/api/briefs/templates/${templateId}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        setTemplates((prev) => prev.filter((t) => t.id !== templateId));
      } else {
        const data = await res.json();
        setError(data.error || 'Erreur de suppression');
      }
    } catch {
      setError('Erreur de connexion');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSetDefault = async (templateId: string) => {
    try {
      const res = await fetch(`/api/briefs/templates/${templateId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_default: true }),
      });

      if (res.ok) {
        setTemplates((prev) =>
          prev.map((t) => ({
            ...t,
            is_default: t.id === templateId,
          }))
        );
      } else {
        const data = await res.json();
        setError(data.error || 'Erreur de mise a jour');
      }
    } catch {
      setError('Erreur de connexion');
    }
  };

  const startEditing = (template: BriefTemplate) => {
    setEditingId(template.id);
    setEditName(template.name);
    setEditDescription(template.description || '');
  };

  const handleSaveEdit = async () => {
    if (!editingId || !editName.trim()) return;

    try {
      const res = await fetch(`/api/briefs/templates/${editingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDescription.trim() || null,
        }),
      });

      if (res.ok) {
        setTemplates((prev) =>
          prev.map((t) =>
            t.id === editingId
              ? { ...t, name: editName.trim(), description: editDescription.trim() || null }
              : t
          )
        );
        setEditingId(null);
      } else {
        const data = await res.json();
        setError(data.error || 'Erreur de mise a jour');
      }
    } catch {
      setError('Erreur de connexion');
    }
  };

  const openTemplateEditor = (template: BriefTemplate) => {
    openTab({
      type: 'edit-brief-template',
      path: `/briefs/templates/${template.id}`,
      title: template.name,
      entityId: template.id,
    }, true);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <button
              onClick={() => openTab({
                type: 'documents',
                path: '/documents?tab=briefs',
                title: 'Documents',
              }, true)}
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Retour aux briefs"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
            </button>
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="text-2xl font-bold text-foreground">Templates de briefs</h1>
              <p className="text-sm text-muted-foreground">
                Gerez vos templates pour creer des briefs rapidement.
              </p>
            </div>
          </div>
          <Button onClick={handleCreate} loading={isCreating}>
            Nouveau template
          </Button>
        </div>

        {error && (
          <div className="flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <span>{error}</span>
            <button
              onClick={() => setError('')}
              className="text-destructive/70 hover:text-destructive"
            >
              x
            </button>
          </div>
        )}

        {/* Templates List */}
        {templates.length > 0 ? (
          <section className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#0067d6]" />
            <h2 className="text-[15px] font-semibold text-foreground">Templates</h2>
            <span className="text-[13px] text-muted-foreground">{templates.length}</span>
          </div>
          <ListCard className="divide-y divide-border">
            {templates.map((template) => (
              <div
                key={template.id}
                className="px-5 py-4 transition-colors hover:bg-muted/50"
              >
                {editingId === template.id ? (
                  // Edit mode
                  <div className="flex flex-col gap-3">
                    <Input
                      label="Nom"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      autoFocus
                    />
                    <Input
                      label="Description (optionnel)"
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={handleSaveEdit}>
                        Enregistrer
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setEditingId(null)}
                      >
                        Annuler
                      </Button>
                    </div>
                  </div>
                ) : (
                  // View mode
                  <div className="flex items-center justify-between">
                    <div
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3"
                      onClick={() => openTemplateEditor(template)}
                    >
                      <InitialsAvatar name={template.name} />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium text-foreground">
                            {template.name}
                          </span>
                          {template.is_default && (
                            <Badge variant="blue">Par defaut</Badge>
                          )}
                        </div>
                        {template.description && (
                          <p className="truncate text-xs text-muted-foreground">
                            {template.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="ml-4 flex flex-shrink-0 items-center gap-1">
                      {!template.is_default && (
                        <button
                          onClick={() => handleSetDefault(template.id)}
                          className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-[#fdab3d]/10 hover:text-[#fdab3d]"
                          title="Definir par defaut"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                          </svg>
                        </button>
                      )}
                      <button
                        onClick={() => openTemplateEditor(template)}
                        className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                        title="Editer les questions"
                      >
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </button>
                      <button
                        onClick={() => startEditing(template)}
                        className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="Modifier le nom"
                      >
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleDuplicate(template.id)}
                        disabled={duplicatingId === template.id}
                        className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50"
                        title="Dupliquer"
                      >
                        {duplicatingId === template.id ? (
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                        ) : (
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        )}
                      </button>
                      <button
                        onClick={() => handleDelete(template.id)}
                        disabled={deletingId === template.id}
                        className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                        title="Supprimer"
                      >
                        {deletingId === template.id ? (
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-destructive border-t-transparent" />
                        ) : (
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </ListCard>
          </section>
        ) : (
          // Empty state
          <ListCard className="flex flex-col items-center p-8 text-center">
            <svg
              className="mb-4 h-12 w-12 text-muted-foreground/50"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1}
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            <p className="mb-2 text-foreground">Aucun template de brief pour le moment</p>
            <p className="mb-6 text-sm text-muted-foreground">
              Creez votre premier template pour commencer a utiliser les briefs.
            </p>
            <Button onClick={handleCreate} loading={isCreating}>
              Creer un template
            </Button>
          </ListCard>
        )}
      </div>
    </div>
  );
}
