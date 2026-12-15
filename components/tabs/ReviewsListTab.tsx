'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useTabsStore } from '@/lib/stores/tabs-store';
import RequestsTab from '@/app/(dashboard)/reviews/RequestsTab';
import ReviewsTab from '@/app/(dashboard)/reviews/ReviewsTab';

type Section = 'requests' | 'reviews';

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'requests', label: 'Demandes' },
  { id: 'reviews', label: 'Avis reçus' },
];

export function ReviewsListTab() {
  const { openTab } = useTabsStore();
  const [activeTab, setActiveTab] = useState<Section>('requests');

  function handleNewRequest() {
    openTab({
      type: 'new-review-request',
      path: '/reviews/requests/new',
      title: 'Nouvelle demande d\'avis',
    });
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Avis clients</h1>
            <p className="text-sm text-muted-foreground">
              Demandes d&apos;avis envoyées et témoignages reçus
            </p>
          </div>
          <Button onClick={handleNewRequest}>+ Nouvelle demande</Button>
        </div>

        <div role="tablist" aria-label="Sections" className="inline-flex w-fit rounded-lg border border-border bg-muted p-0.5">
          {SECTIONS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`h-8 rounded-md px-3 text-[13px] font-medium transition-colors ${
                activeTab === tab.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'requests' ? <RequestsTab /> : <ReviewsTab />}
      </div>
    </div>
  );
}
