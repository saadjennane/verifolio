'use client';

import { cn } from '@/lib/utils';
import { TabsBar } from './TabsBar';
import { TabContent } from './TabContent';

export function TabsContainer({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col flex-1 min-w-0 bg-background', className)}>
      <TabsBar />
      <div className="flex-1 overflow-hidden">
        <TabContent />
      </div>
    </div>
  );
}
