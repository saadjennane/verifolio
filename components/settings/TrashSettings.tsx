'use client';

import { useState, useEffect } from 'react';
import { Button, Badge } from '@/components/ui';
import { ListCard } from '@/components/ui/list-kit';
import type { TrashedItem, TrashEntityType } from '@/lib/trash/types';
import { ENTITY_TYPE_LABELS, calculateDaysRemaining } from '@/lib/trash/types';

const ENTITY_ICONS: Record<TrashEntityType, string> = {
  client: '👤',
  contact: '📇',
  deal: '🤝',
  mission: '📋',
  quote: '📄',
  invoice: '🧾',
  proposal: '📑',
};

const ENTITY_BADGE_VARIANTS: Record<TrashEntityType, 'gray' | 'blue' | 'green' | 'yellow' | 'red'> = {
  client: 'blue',
  contact: 'gray',
  deal: 'green',
  mission: 'yellow',
  quote: 'gray',
  invoice: 'blue',
  proposal: 'gray',
};

export function TrashSettings() {
  const [items, setItems] = useState<TrashedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [emptyingTrash, setEmptyingTrash] = useState(false);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState<TrashedItem | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<TrashedItem | null>(null);
  const [showEmptyTrashConfirm, setShowEmptyTrashConfirm] = useState(false);

  useEffect(() => {
    fetchTrashedItems();
  }, []);

  async function fetchTrashedItems() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/trash');
      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Erreur lors du chargement');
      }

      setItems(json.data || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRestore(item: TrashedItem) {
    setRestoring(item.id);
    try {
      const res = await fetch(`/api/trash/${item.entity_type}/${item.id}/restore`, {
        method: 'POST',
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Erreur lors de la restauration');
      }

      // Remove from list
      setItems(prev => prev.filter(i => i.id !== item.id));
      setShowRestoreConfirm(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRestoring(null);
    }
  }

  async function handlePermanentDelete(item: TrashedItem) {
    setDeleting(item.id);
    try {
      const res = await fetch(`/api/trash/${item.entity_type}/${item.id}/delete`, {
        method: 'DELETE',
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Erreur lors de la suppression');
      }

      // Remove from list
      setItems(prev => prev.filter(i => i.id !== item.id));
      setShowDeleteConfirm(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setDeleting(null);
    }
  }

  async function handleEmptyTrash() {
    setEmptyingTrash(true);
    try {
      const res = await fetch('/api/trash/empty', {
        method: 'DELETE',
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Erreur lors du vidage de la corbeille');
      }

      // Clear all items
      setItems([]);
      setShowEmptyTrashConfirm(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setEmptyingTrash(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header info */}
      <div className="rounded-xl border border-[#fdab3d]/50 bg-[#fdab3d]/10 px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="text-xl">🗑️</span>
            <div>
              <h3 className="font-medium text-foreground">Corbeille</h3>
              <p className="text-sm text-muted-foreground mt-1">
                Les elements supprimes sont conserves pendant 30 jours avant d&apos;etre definitivement supprimes.
                Vous pouvez les restaurer a tout moment pendant cette periode.
              </p>
            </div>
          </div>
          {items.length > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setShowEmptyTrashConfirm(true)}
              disabled={emptyingTrash}
            >
              Vider la corbeille
            </Button>
          )}
        </div>
      </div>

      {/* Error message */}
      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Items list */}
      {items.length > 0 ? (
        <ListCard className="divide-y divide-border">
          {items.map((item) => {
            const daysRemaining = calculateDaysRemaining(item.deleted_at);
            const isUrgent = daysRemaining <= 7;

            return (
              <div
                key={`${item.entity_type}-${item.id}`}
                className="px-5 py-3 flex items-center justify-between hover:bg-muted/40"
              >
                <div className="flex items-center gap-4">
                  {/* Icon */}
                  <span className="text-2xl">{ENTITY_ICONS[item.entity_type]}</span>

                  {/* Info */}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-foreground">{item.title}</span>
                      <Badge variant={ENTITY_BADGE_VARIANTS[item.entity_type]}>
                        {ENTITY_TYPE_LABELS[item.entity_type]}
                      </Badge>
                    </div>
                    <p className={`text-sm mt-0.5 ${isUrgent ? 'text-destructive font-medium' : 'text-muted-foreground'}`}>
                      {daysRemaining > 0
                        ? `${daysRemaining} jour${daysRemaining > 1 ? 's' : ''} restant${daysRemaining > 1 ? 's' : ''}`
                        : 'Suppression imminente'
                      }
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowRestoreConfirm(item)}
                    disabled={restoring === item.id || deleting === item.id}
                  >
                    {restoring === item.id ? 'Restauration...' : 'Restaurer'}
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setShowDeleteConfirm(item)}
                    disabled={restoring === item.id || deleting === item.id}
                  >
                    {deleting === item.id ? 'Suppression...' : 'Supprimer'}
                  </Button>
                </div>
              </div>
            );
          })}
        </ListCard>
      ) : (
        <ListCard className="p-8 text-center">
          <span className="text-4xl mb-4 block">🗑️</span>
          <p className="text-muted-foreground">La corbeille est vide</p>
          <p className="text-sm text-muted-foreground mt-1">
            Les elements que vous supprimez apparaitront ici
          </p>
        </ListCard>
      )}

      {/* Restore confirmation modal */}
      {showRestoreConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card text-card-foreground border border-border rounded-xl p-6 max-w-md mx-4 shadow-xl">
            <h3 className="text-[15px] font-semibold text-foreground mb-2">
              Restaurer cet element ?
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              L&apos;element <strong>{showRestoreConfirm.title}</strong> ({ENTITY_TYPE_LABELS[showRestoreConfirm.entity_type]})
              sera restaure et accessible a nouveau.
            </p>
            <div className="flex gap-3 justify-end">
              <Button
                variant="secondary"
                onClick={() => setShowRestoreConfirm(null)}
                disabled={restoring !== null}
              >
                Annuler
              </Button>
              <Button
                onClick={() => handleRestore(showRestoreConfirm)}
                loading={restoring === showRestoreConfirm.id}
              >
                Restaurer
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card text-card-foreground border border-border rounded-xl p-6 max-w-md mx-4 shadow-xl">
            <h3 className="text-[15px] font-semibold text-foreground mb-2">
              Supprimer definitivement ?
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              L&apos;element <strong>{showDeleteConfirm.title}</strong> ({ENTITY_TYPE_LABELS[showDeleteConfirm.entity_type]})
              sera definitivement supprime. Cette action est irreversible.
            </p>
            <div className="flex gap-3 justify-end">
              <Button
                variant="secondary"
                onClick={() => setShowDeleteConfirm(null)}
                disabled={deleting !== null}
              >
                Annuler
              </Button>
              <Button
                variant="destructive"
                onClick={() => handlePermanentDelete(showDeleteConfirm)}
                loading={deleting === showDeleteConfirm.id}
              >
                Supprimer definitivement
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Empty trash confirmation modal */}
      {showEmptyTrashConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card text-card-foreground border border-border rounded-xl p-6 max-w-md mx-4 shadow-xl">
            <h3 className="text-[15px] font-semibold text-foreground mb-2">
              Vider la corbeille ?
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              <strong>{items.length} element{items.length > 1 ? 's' : ''}</strong> seront definitivement supprimes.
              Cette action est irreversible.
            </p>
            <div className="flex gap-3 justify-end">
              <Button
                variant="secondary"
                onClick={() => setShowEmptyTrashConfirm(false)}
                disabled={emptyingTrash}
              >
                Annuler
              </Button>
              <Button
                variant="destructive"
                onClick={handleEmptyTrash}
                loading={emptyingTrash}
              >
                Vider la corbeille
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
