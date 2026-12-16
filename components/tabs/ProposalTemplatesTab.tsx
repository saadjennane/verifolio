'use client';

import { useState, useEffect } from 'react';
import { appConfirm } from '@/lib/ui/dialogs';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { Button, Badge } from '@/components/ui';
import { InitialsAvatar, ListCard } from '@/components/ui/list-kit';
import { toast } from 'sonner';

interface ProposalTemplate {
  id: string;
  name: string;
  description: string | null;
  is_default: boolean;
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export function ProposalTemplatesTab() {
  const { openTab } = useTabsStore();
  const [templates, setTemplates] = useState<ProposalTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchTemplates = async () => {
    try {
      const res = await fetch('/api/proposals/templates');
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

  const handleCreateFromBlank = () => {
    // Open new proposal wizard - the user can then save as template
    openTab({
      type: 'new-proposal',
      path: '/proposals/new',
      title: 'Nouvelle Proposition',
    }, true);
    toast.info('Creez votre proposition puis cliquez "Template" pour l\'enregistrer comme template');
  };

  const handleDuplicate = async (templateId: string) => {
    setDuplicatingId(templateId);
    setError('');

    try {
      const res = await fetch(`/api/proposals/templates/${templateId}/duplicate`, {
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
        toast.success('Template duplique');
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
    const template = templates.find(t => t.id === templateId);
    if (template?.is_system) {
      toast.error('Impossible de supprimer un template systeme');
      return;
    }

    if (!(await appConfirm('Supprimer ce template ? Cette action est irreversible.'))) {
      return;
    }

    setDeletingId(templateId);
    setError('');

    try {
      const res = await fetch(`/api/proposals/templates/${templateId}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        setTemplates((prev) => prev.filter((t) => t.id !== templateId));
        toast.success('Template supprime');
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
      const res = await fetch(`/api/proposals/templates/${templateId}`, {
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
        toast.success('Template defini par defaut');
      } else {
        const data = await res.json();
        setError(data.error || 'Erreur de mise a jour');
      }
    } catch {
      setError('Erreur de connexion');
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">Chargement…</div>
    );
  }

  const iconButton = 'inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50';

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <button
            onClick={() => openTab({
              type: 'documents',
              path: '/documents?tab=proposals',
              title: 'Documents',
            }, true)}
            className="w-fit text-sm text-muted-foreground hover:text-foreground"
            title="Retour aux propositions"
          >
            ← Retour
          </button>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1.5">
              <h1 className="text-2xl font-bold text-foreground">Templates de propositions</h1>
              <p className="text-sm text-muted-foreground">
                Creez une proposition vide puis enregistrez-la comme template.
              </p>
            </div>
            <Button onClick={handleCreateFromBlank}>
              Nouvelle proposition
            </Button>
          </div>
        </div>

        {error && (
          <div className="flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <span>{error}</span>
            <button
              onClick={() => setError('')}
              className="text-destructive/70 hover:text-destructive"
            >
              ×
            </button>
          </div>
        )}

        {/* Info box */}
        <div className="flex gap-3 rounded-xl border border-[#0067d6]/30 bg-[#0067d6]/10 p-4">
          <span aria-hidden="true" className="h-5 w-1 flex-none rounded-full bg-[#0067d6]" />
          <div className="text-sm text-foreground">
            <p className="mb-1 font-medium">Comment creer un template ?</p>
            <ol className="list-inside list-decimal space-y-1 text-muted-foreground">
              <li>Cliquez &quot;Nouvelle proposition&quot; pour creer une proposition vide</li>
              <li>Editez le contenu de votre proposition</li>
              <li>Cliquez le bouton &quot;Template&quot; dans l&apos;editeur pour l&apos;enregistrer comme template</li>
            </ol>
          </div>
        </div>

        {/* Templates List */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#8e4bd0]" />
            <h2 className="text-[15px] font-semibold text-foreground">Templates</h2>
            <span className="text-[13px] text-muted-foreground">{templates.length}</span>
          </div>
          {templates.length > 0 ? (
            <ListCard className="divide-y divide-border">
              {templates.map((template) => (
                <div
                  key={template.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-muted/50"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <InitialsAvatar name={template.name} />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium text-foreground" title={template.name}>
                          {template.name}
                        </span>
                        {template.is_default && (
                          <Badge variant="blue">Par defaut</Badge>
                        )}
                        {template.is_system && (
                          <Badge variant="gray">Systeme</Badge>
                        )}
                      </div>
                      {template.description && (
                        <span className="truncate text-xs text-muted-foreground">
                          {template.description}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-shrink-0 items-center gap-1">
                    {!template.is_default && !template.is_system && (
                      <button
                        onClick={() => handleSetDefault(template.id)}
                        className={iconButton}
                        title="Definir par defaut"
                      >
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                        </svg>
                      </button>
                    )}
                    <button
                      onClick={() => handleDuplicate(template.id)}
                      disabled={duplicatingId === template.id}
                      className={iconButton}
                      title="Dupliquer"
                    >
                      {duplicatingId === template.id ? (
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
                      ) : (
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                      )}
                    </button>
                    {!template.is_system && (
                      <button
                        onClick={() => handleDelete(template.id)}
                        disabled={deletingId === template.id}
                        className={`${iconButton} hover:bg-destructive/10 hover:text-destructive`}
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
                    )}
                  </div>
                </div>
              ))}
            </ListCard>
          ) : (
            <ListCard className="flex flex-col items-center gap-2 p-8 text-center">
              <h3 className="text-[15px] font-semibold text-foreground">Aucun template</h3>
              <p className="text-sm text-muted-foreground">
                Creez votre premier template de proposition.
              </p>
              <Button className="mt-2" onClick={handleCreateFromBlank}>
                Creer une proposition
              </Button>
            </ListCard>
          )}
        </section>
      </div>
    </div>
  );
}

export default ProposalTemplatesTab;
