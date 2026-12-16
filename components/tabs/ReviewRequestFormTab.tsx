'use client';

import { ReviewRequestForm } from '@/components/forms/ReviewRequestForm';
import { ListCard } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';

interface ReviewRequestFormTabProps {
  requestId?: string;
}

export function ReviewRequestFormTab({ requestId }: ReviewRequestFormTabProps) {
  const { closeTab, openTab, activeTabId } = useTabsStore();

  const handleSuccess = () => {
    // Fermer l'onglet de création/édition
    if (activeTabId) {
      closeTab(activeTabId);
    }

    // Ouvrir l'onglet de la liste des reviews
    openTab({
      type: 'reviews',
      path: '/reviews',
      title: 'Avis clients',
    });
  };

  const handleCancel = () => {
    if (activeTabId) {
      closeTab(activeTabId);
    }
  };

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-foreground">
            Nouvelle demande d&apos;avis
          </h1>
          <p className="text-sm text-muted-foreground">
            Demandez un avis ou témoignage à un client après une mission réussie
          </p>
        </div>

        <ListCard className="p-5">
          <ReviewRequestForm
            onSuccess={handleSuccess}
            onCancel={handleCancel}
            embedded
          />
        </ListCard>
      </div>
    </div>
  );
}
