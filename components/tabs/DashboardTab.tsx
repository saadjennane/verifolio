'use client';

import { DailyReportCard } from '@/components/dashboard/DailyReportCard';
import { CreateButton } from '@/components/dashboard/CreateButton';
import { RecentItemsCard } from '@/components/dashboard/RecentItemsCard';

export function DashboardTab() {
  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Bonjour</h1>
            <p className="text-sm text-muted-foreground">Voici votre rapport du jour</p>
          </div>
          <CreateButton />
        </div>

        {/* Rapport du jour */}
        <DailyReportCard />

        {/* Éléments récents */}
        <RecentItemsCard />
      </div>
    </div>
  );
}
